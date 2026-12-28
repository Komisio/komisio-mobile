export type Store = { id: string; name: string };
export type OpenStore = Store & { images: boolean };
export type SearchMode = "hybrid" | "text" | "guide";
export type Match = {
  id: string;
  title: string;
  state: "sold" | "stock" | "ended";
  acceptedOre: number | null;
  soldOre: number | null;
  days: number | null;
  soldDate?: string;
};
type Guide =
  | {
      basis: "median" | "selected";
      ore: number;
      low: number;
      high: number;
      sources: string[];
    }
  | { basis: "insufficient" | "abstain" };
export type Results = {
  mode: "text" | "hybrid" | "fallback";
  currency: string;
  matches: Match[];
  guide?: Guide;
};
export type Category = {
  category: string;
  stock: number;
  sales: number;
  fast: number;
  observed: number;
  forecast: number | null;
};
export type Snapshot = { images: boolean; categories: Category[] };
export type PhotoMatch = {
  id: string;
  title: string;
  preview: string | null;
  price: { ore: number; currency: string } | null;
};
export type IndexPage = {
  indexed: number;
  skipped: number;
  cursor: string | null;
};
export type ToolsCommand =
  | { action: "open"; tenantId: string }
  | { action: "stores" }
  | { action: "snapshot"; tenantId: string }
  | { action: "search"; tenantId: string; mode: SearchMode; query: string }
  | { action: "index"; tenantId: string; after: string | null }
  | { action: "image"; tenantId: string; bytes: Uint8Array };
export type Reply = {
  open: OpenStore;
  stores: { stores: Store[] };
  snapshot: Snapshot;
  search: Results;
  index: IndexPage;
  image: { matches: PhotoMatch[] };
};
export const validQuery = (q: string) =>
  q.trim().length >= 2 &&
  q.trim().length <= 512 &&
  !/(@|https?:\/\/|www\.|(?:\d[ .()+-]*){7})/iu.test(q);
export function outlook(c: Category) {
  const next = c.category ? c.forecast : null;
  return {
    next,
    status:
      next === null
        ? ("thin" as const)
        : next > c.stock
          ? ("more" as const)
          : c.stock > next * 2
            ? ("hold" as const)
            : ("steady" as const),
  };
}
export class AccessLost extends Error {}
export async function executeTool<T extends ToolsCommand>(
  cmd: T,
  owner: string,
  signal: AbortSignal,
  deps: {
    endpoint: string | null;
    session: () => Promise<{ user: string; token: string } | null>;
    send: (
      url: string,
      init: RequestInit,
    ) => Promise<Pick<Response, "status" | "text">>;
  },
): Promise<Reply[T["action"]]> {
  const session = await deps.session();
  if (!session || session.user !== owner) throw new AccessLost();
  if (!deps.endpoint || signal.aborted) throw Error();
  const image = cmd.action === "image";
  if (image && (!cmd.bytes.length || cmd.bytes.length > 3145728)) throw Error();
  if (cmd.action === "search" && !validQuery(cmd.query)) throw Error();
  const url =
    deps.endpoint +
    (image ? "?tenant=" + encodeURIComponent(cmd.tenantId) : "");
  const res = await deps.send(url, {
    method: "POST",
    signal,
    credentials: "omit",
    redirect: "error",
    headers: {
      Authorization: "Bearer " + session.token,
      "Content-Type": image ? "image/jpeg" : "application/json",
    },
    body: image ? new Uint8Array(cmd.bytes).buffer : JSON.stringify(cmd),
  });
  if ([401, 403, 409].includes(res.status)) throw new AccessLost();
  if (res.status !== 200 || signal.aborted) throw Error();
  const text = await res.text();
  if (text.length > 1024 * 1024 || signal.aborted) throw Error();
  const data = JSON.parse(text);
  if (!data || typeof data !== "object") throw Error();
  switch (cmd.action) {
    case "open":
      if (
        data.id !== cmd.tenantId ||
        typeof data.name !== "string" ||
        typeof data.images !== "boolean"
      )
        throw new AccessLost();
      break;
    case "stores":
      if (
        !Array.isArray(data.stores) ||
        !data.stores.every(
          (s: Store) => typeof s?.id === "string" && typeof s.name === "string",
        )
      )
        throw Error();
      break;
    case "snapshot":
      if (!Array.isArray(data.categories) || typeof data.images !== "boolean")
        throw Error();
      break;
    case "search":
      if (
        !Array.isArray(data.matches) ||
        !["hybrid", "text", "fallback"].includes(data.mode) ||
        !/^[A-Z]{3}$/.test(data.currency)
      )
        throw Error();
      break;
    case "image":
      if (!Array.isArray(data.matches) || data.matches.length > 5)
        throw Error();
      break;
    case "index":
      if (
        !Number.isSafeInteger(data.indexed) ||
        !Number.isSafeInteger(data.skipped) ||
        (data.cursor !== null &&
          (typeof data.cursor !== "string" || data.cursor === cmd.after))
      )
        throw Error();
      break;
  }
  return data;
}
export async function runIndex(
  page: (after: string | null) => Promise<IndexPage>,
  progress: (value: IndexPage) => void,
  signal: AbortSignal,
) {
  let cursor: string | null = null,
    indexed = 0,
    skipped = 0;
  const seen = new Set<string>();
  do {
    if (signal.aborted) return;
    const batch: IndexPage = await page(cursor);
    if (signal.aborted) return;
    cursor = batch.cursor;
    if (cursor !== null) {
      if (seen.has(cursor)) throw Error();
      seen.add(cursor);
    }
    indexed += batch.indexed;
    skipped += batch.skipped;
    progress({ indexed, skipped, cursor });
  } while (cursor !== null);
}
