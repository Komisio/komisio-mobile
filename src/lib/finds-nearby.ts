import type { FindStore } from "./scan-api";

type Point = { latitude: number; longitude: number };
export type SearchFix = Point & { accuracy: number };
type MappedStore = FindStore & Point;
export type StoreDistance = FindStore & { meters: number };

const validPoint = ({ latitude, longitude }: Point) =>
  Number.isFinite(latitude) &&
  Math.abs(latitude) <= 90 &&
  Number.isFinite(longitude) &&
  Math.abs(longitude) <= 180;

export function usableFix(fix: SearchFix, timestamp: number, now = Date.now()) {
  return (
    validPoint(fix) &&
    Number.isFinite(fix.accuracy) &&
    fix.accuracy > 0 &&
    fix.accuracy <= 5000 &&
    timestamp <= now + 10000 &&
    now - timestamp <= 60000
  );
}

function metersBetween(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.latitude - a.latitude) * rad) / 2) ** 2 +
    Math.cos(a.latitude * rad) *
      Math.cos(b.latitude * rad) *
      Math.sin(((b.longitude - a.longitude) * rad) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function nearestStores(
  origin: Point,
  stores: MappedStore[],
): StoreDistance[] {
  if (!validPoint(origin)) throw Error("LOCATION");
  return stores
    .filter(validPoint)
    .map(({ id, name, address, country, ...point }) => ({
      id,
      name,
      address,
      country,
      meters: metersBetween(origin, point),
    }))
    .sort(
      (a, b) =>
        a.meters - b.meters ||
        a.name.localeCompare(b.name) ||
        a.id.localeCompare(b.id),
    );
}

export function distanceLabel(meters: number, locale: string) {
  if (meters < 50) return "< 50 m";
  if (meters < 995) return Math.round(meters / 10) * 10 + " m";
  return (
    (meters / 1000).toLocaleString(locale, {
      maximumFractionDigits: meters < 10000 ? 1 : 0,
    }) + " km"
  );
}

// The request depends only on the market and a public store cursor. Ranking
// happens on the device. Never include a user token or the location fix here.
export async function fetchScanLocations(
  signal: AbortSignal,
): Promise<MappedStore[]> {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw Error("CONFIG");
  const stores: MappedStore[] = [];
  let after: string | null = null;
  const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
  do {
    const response = await fetch(
      url + "/rest/v1/rpc/directory_scan_locations",
      {
        method: "POST",
        headers: { apikey: key, "Content-Type": "application/json" },
        body: JSON.stringify({ p_country: "SE", p_after: after }),
        credentials: "omit",
        redirect: "error",
        signal,
      },
    );
    if (!response.ok) throw Error("DIRECTORY");
    const page: unknown = await response.json();
    if (!Array.isArray(page) || page.length > 500) throw Error("DIRECTORY");
    for (const row of page) {
      if (
        !row ||
        typeof row.id !== "string" ||
        !uuid.test(row.id) ||
        (after && row.id <= after)
      )
        throw Error("CURSOR");
      after = row.id;
      if (
        row.country !== "SE" ||
        row.currency !== "SEK" ||
        row.content_language !== "sv-SE" ||
        !validPoint(row) ||
        typeof row.name !== "string" ||
        !row.name.trim() ||
        typeof row.address !== "string" ||
        !row.address.trim()
      )
        continue;
      const { id, name, address, country, latitude, longitude } = row;
      stores.push({ id, name, address, country, latitude, longitude });
    }
    if (page.length < 500) return stores;
  } while (!signal.aborted);
  throw Error("CANCELLED");
}

export function filterNearby(stores: StoreDistance[], query: string) {
  const fold = (v: string) =>
    v.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const terms = fold(query.trim()).split(/\s+/);
  return stores.filter((s) => {
    const full = fold(s.name + " " + s.address);
    return terms.every((t) => full.includes(t));
  });
}
