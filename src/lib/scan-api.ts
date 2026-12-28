import { supabase } from "./supabase";
import { parseScanUsage, keys, clean, type Observation } from "./scan";

export class ScanError extends Error {
  constructor(public readonly reason: number) {
    super("Scan failed");
  }
}
export const failureText: Record<number, string> = {
  1: "Kunde inte plocka ut bilder ur klippet. Prova att filma igen.",
  2: "Kunde inte nå Komisio. Kontrollera uppkopplingen och försök igen.",
  3: "Logga in med testkontot som har tillgång till OpenAI i Komisio Scan.",
  4: "OpenAI-analysen misslyckades. Kontrollera AI-kontot eller försök igen senare.",
  5: "Scan är upptaget. Försök igen om en stund.",
  6: "Det här klippet är borta från telefonen. Filma varan igen.",
  7: "Kunde inte bekräfta resultatet.",
  8: "Kunde inte få en aktuell position. Försök igen, gärna nära ett fönster.",
  10: "Telefonen visar att du är mer än 1 km från butiken. Kontrollera vald butik och försök igen.",
  11: "Tillåt platsåtkomst för Komisio i Inställningar för att publicera fynd.",
  12: "Positionen är för osäker. Slå på Exakt plats för Komisio i Inställningar eller försök igen utomhus.",
  14: "Publicering av nya fynd är pausad. Du kan fortfarande söka bland tidigare fynd.",
  13: "Butiken är inte tillgänglig för publicering. Sök fram den igen.",
  9: "Ingen lämplig offentlig bild. Filma hela varan utan personer eller privata uppgifter.",
};
const endpoint = "https://app.komisio.com/api/mobile/v1/scan";
async function call(
  owner: string,
  payload: unknown,
  stillWanted: () => boolean,
  maxResponse = 8192,
) {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session || data.session.user.id !== owner)
    throw new ScanError(3);
  if (!stillWanted()) throw new ScanError(6);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 55000);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      redirect: "error",
      credentials: "omit",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + data.session.access_token,
      },
      body: JSON.stringify(payload),
    });
    if (response.status === 401 || response.status === 403)
      throw new ScanError(3);
    if (response.status === 422) {
      const code = (await response.json().catch(() => null))?.error;
      if (code === "PUBLIC_SCAN_PAUSED") throw new ScanError(14);
      throw new ScanError(
        code === "OUTSIDE_STORE_RADIUS"
          ? 10
          : code === "STORE_UNAVAILABLE"
            ? 13
            : 8,
      );
    }
    if (response.status === 503) throw new ScanError(2);
    if (response.status === 409) throw new ScanError(9);
    if (response.status === 429) throw new ScanError(5);
    if (!response.ok) throw new ScanError(4);
    const raw = await response.text();
    if (raw.length > maxResponse) throw new ScanError(7);
    return JSON.parse(raw);
  } catch (e) {
    if (e instanceof ScanError) throw e;
    throw new ScanError(2);
  } finally {
    clearTimeout(timer);
  }
}
export async function checkAccess(owner: string) {
  const data = await call(owner, { action: "status" }, () => true);
  if (data?.model !== "gpt-5.4-mini") throw new ScanError(4);
}
export type Visit = {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: number;
  mocked: false;
};
type Find = { storeId: string; observedAt: string } & (
  | { consent: "private-preview-v1" }
  | { consent: "public-preview-v1"; location: Visit }
);
export async function canPublish(owner: string, storeId: string) {
  const response = await call(
    owner,
    { action: "eligibility", storeId },
    () => true,
  );
  return response?.eligible === true;
}
export async function verifyVisit(
  owner: string,
  storeId: string,
  location: Visit,
) {
  const response = await call(
    owner,
    {
      action: "visit",
      find: {
        storeId,
        observedAt: new Date().toISOString(),
        location,
        consent: "public-preview-v1",
      },
    },
    () => true,
  );
  if (response?.nearby !== true) throw new ScanError(8);
}
export async function analyzeImages(
  owner: string,
  id: string,
  images: string[],
  stillWanted: () => boolean,
  find?: Find,
) {
  const result = await call(
    owner,
    { id, images, ...(find ? { find } : {}) },
    stillWanted,
  );
  if (
    find?.consent === "public-preview-v1" &&
    !/^[0-9a-f-]{36}$/.test(result?.publicId ?? "")
  )
    throw new ScanError(7);
  if (find && result?.saved !== true) throw new ScanError(7);
  if (
    result?.id !== id ||
    result.model !== "gpt-5.4-mini" ||
    !result.item ||
    !keys.every(
      (k) => result.item[k] === null || typeof result.item[k] === "string",
    ) ||
    !Number.isFinite(result.usage?.estimatedUsd) ||
    result.usage.estimatedUsd < 0
  )
    throw new ScanError(7);
  const item = Object.fromEntries(
    keys.map((k) => [k, clean(result.item[k])]),
  ) as Observation;
  return {
    item,
    model: result.model as string,
    usd: result.usage.estimatedUsd as number,
    usage: parseScanUsage(
      result.usage,
      result.usage.estimatedUsd,
      images.length,
    ),
    publicId:
      find?.consent === "public-preview-v1"
        ? (result.publicId as string)
        : null,
  };
}

export type FindStore = {
  id: string;
  name: string;
  address: string;
  country: string;
};
export async function searchStores(
  q: string,
  page: number,
  signal: AbortSignal,
) {
  const r = await fetch(
    "https://app.komisio.com/api/v1/stores?scan=1&page=" +
      page +
      "&q=" +
      encodeURIComponent(q.trim()),
    { signal, credentials: "omit", redirect: "error" },
  );
  if (!r.ok) throw new ScanError(2);
  const data = await r.json();
  if (!Array.isArray(data?.stores) || data.stores.length > 24)
    throw new ScanError(2);
  const stores: FindStore[] = data.stores.filter(
    (
      s: FindStore & {
        scan_enabled: boolean;
        currency: string;
        content_language: string;
      },
    ) =>
      s?.scan_enabled === true &&
      s.currency === "SEK" &&
      s.content_language === "sv-SE" &&
      /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(s.id) &&
      [s.name, s.address, s.country].every((v) => typeof v === "string"),
  );
  return { stores, more: data.next === page + 1 };
}
export type CentralFind = {
  id: string;
  at: string;
  item: Observation;
  currency: string;
  photo?: string;
};
export async function recentFinds(
  owner: string,
  storeId: string,
  q: string,
  id?: string,
): Promise<CentralFind[]> {
  const result = await call(
    owner,
    { action: "finds", storeId, q, id },
    () => true,
    196608,
  );
  return parseFinds(result, id);
}
export async function withdrawFind(owner: string, storeId: string, id: string) {
  const result = await call(
    owner,
    { action: "withdraw", storeId, id },
    () => true,
  );
  if (result?.withdrawn !== true) throw new ScanError(7);
}
export async function sharedFinds(
  owner: string,
  storeId: string,
  page: number,
) {
  const result = await call(
    owner,
    { action: "shared", storeId, page },
    () => true,
    196608,
  );
  return { rows: parseFinds(result), more: result?.more === true };
}
function parseFinds(result: { finds: unknown }, id?: string): CentralFind[] {
  if (!Array.isArray(result?.finds)) throw new ScanError(7);
  return result.finds.map((row: Record<string, unknown>) => {
    if (
      typeof row.id !== "string" ||
      (id && row.id !== id) ||
      typeof row.observed_at !== "string" ||
      !Number.isFinite(Date.parse(row.observed_at)) ||
      typeof row.currency !== "string" ||
      !row.item
    )
      throw new ScanError(7);
    const item = Object.fromEntries(
      keys.map((k) => [k, clean((row.item as Record<string, unknown>)[k])]),
    ) as Observation;
    return {
      id: row.id,
      item,
      at: row.observed_at,
      currency: row.currency,
      photo:
        typeof row.preview === "string" &&
        /^[A-Za-z0-9+/]+=*$/.test(row.preview)
          ? "data:image/webp;base64," + row.preview
          : undefined,
    };
  });
}
