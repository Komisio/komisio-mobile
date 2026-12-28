import { requireNativeModule } from "expo";
import { File, Paths } from "expo-file-system";
import { randomUUID } from "expo-crypto";
import { openDatabaseSync, type SQLiteDatabase } from "expo-sqlite";
import type { Visit } from "./scan-api";
import { parseScanUsage, type Scan } from "./scan";
import { analyzeImages, ScanError } from "./scan-api";
type Output = { seconds: number; images: string[] };
type RecordRow = Omit<Scan, "item" | "usage"> & {
  item: string | null;
  usage: string | null;
};
function readUsage(row: RecordRow) {
  if (!row.usage || row.usd == null) return null;
  try {
    return parseScanUsage(JSON.parse(row.usage), row.usd);
  } catch {
    return null;
  }
}
let connection: SQLiteDatabase | undefined;
function db() {
  if (!connection) {
    const c = openDatabaseSync("scan-v1.db");
    c.execSync(
      "PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS scans(id TEXT PRIMARY KEY,owner TEXT,shop TEXT,at INTEGER,uri TEXT,seconds REAL,ms REAL DEFAULT 0,engine TEXT DEFAULT '',failed INTEGER DEFAULT 0,item TEXT); CREATE INDEX IF NOT EXISTS scope ON scans(owner,shop,at); CREATE TABLE IF NOT EXISTS shops(id TEXT PRIMARY KEY, owner TEXT, name TEXT);",
    );
    const columns = c.getAllSync<{ name: string }>("PRAGMA table_info(scans)");
    if (!columns.some((col) => col.name === "publicId"))
      c.execSync("ALTER TABLE scans ADD COLUMN publicId TEXT");
    if (!columns.some((col) => col.name === "publish"))
      c.execSync("ALTER TABLE scans ADD COLUMN publish INTEGER DEFAULT 0");
    if (!columns.some((col) => col.name === "usd"))
      c.execSync("ALTER TABLE scans ADD COLUMN usd REAL");
    if (!columns.some((col) => col.name === "usage"))
      c.execSync("ALTER TABLE scans ADD COLUMN usage TEXT");
    // Retry interrupted file deletion without reopening or resending media.
    c.execSync(
      "CREATE TABLE IF NOT EXISTS clip_cleanup(name TEXT PRIMARY KEY)",
    );
    for (const row of c.getAllSync<{ name: string }>(
      "SELECT name FROM clip_cleanup",
    ))
      remove(row.name, c);
    // Never replay an interrupted upload. Remove abandoned pilot clips on restart.
    for (const row of c.getAllSync<{ id: string; uri: string }>(
      "SELECT id,uri FROM scans WHERE uri IS NOT NULL AND (engine='sending' OR failed>0 OR at<? OR publish=1)",
      Date.now() - 86400000,
    )) {
      remove(row.uri, c);
      c.runSync("UPDATE scans SET failed=7,uri=NULL WHERE id=?", row.id);
    }
    connection = c;
  }
  return connection;
}
export function localShops(owner: string) {
  return db().getAllSync<{ id: string; name: string }>(
    "SELECT id,name FROM shops WHERE owner=? ORDER BY rowid DESC",
    owner,
  );
}
export function addShop(owner: string, name: string) {
  const id = "local-" + randomUUID();
  db().runSync("INSERT INTO shops VALUES(?,?,?)", id, owner, name.trim());
  return { id, name: name.trim() };
}
export function loadScans(owner: string, shop: string): Scan[] {
  return db()
    .getAllSync<RecordRow>(
      "SELECT * FROM scans WHERE owner=? AND shop=? AND (item IS NOT NULL OR engine IN ('openai-queue','sending')) ORDER BY at DESC",
      owner,
      shop,
    )
    .map((r) => ({
      ...r,
      usage: readUsage(r),
      item: r.item ? JSON.parse(r.item) : null,
    }));
}
function clip(name: string) {
  if (!/^[a-z0-9-]+\.mov$/i.test(name)) throw Error("Invalid clip");
  return new File(Paths.cache, "Camera", name);
}
function remove(name: string, c: SQLiteDatabase = db()) {
  try {
    const file = clip(name);
    if (file.exists) file.delete();
    c.runSync("DELETE FROM clip_cleanup WHERE name=?", name);
  } catch {
    c.runSync("INSERT OR IGNORE INTO clip_cleanup VALUES(?)", name);
  }
}
export function enqueue(
  owner: string,
  shop: string,
  uri: string,
  at: number,
  seconds: number,
  publish = false,
) {
  if (publish && !shop.startsWith("directory:"))
    throw Error("A directory store is required");
  const name = new File(uri).name;
  if (clip(name).uri !== uri && decodeURI(clip(name).uri) !== decodeURI(uri))
    throw Error("Unexpected cache location");
  db().runSync(
    "INSERT INTO scans(id,owner,shop,at,uri,seconds,engine,publish) VALUES (?,?,?,?,?,?,'openai-queue',?)",
    randomUUID(),
    owner,
    shop,
    at,
    name,
    seconds,
    publish ? 1 : 0,
  );
}
export function markWithdrawn(owner: string, storeId: string, id: string) {
  db().runSync(
    "UPDATE scans SET publicId=NULL WHERE owner=? AND shop=? AND id=?",
    owner,
    "directory:" + storeId,
    id,
  );
}
export function clear(owner: string, shop: string) {
  const rows = db().getAllSync<{ uri: string | null }>(
    "SELECT uri FROM scans WHERE owner=? AND shop=?",
    owner,
    shop,
  );
  db().runSync("DELETE FROM scans WHERE owner=? AND shop=?", owner, shop);
  for (const row of rows) if (row.uri) remove(row.uri);
}
const running = new Map<string, Promise<void>>();
export function analyzeNext(
  owner: string,
  shop: string,
  locate?: () => Promise<Visit>,
): Promise<void> | undefined {
  const row = db().getFirstSync<QueuedClip>(
    "SELECT id,uri,at,shop,publish FROM scans WHERE owner=? AND shop=? AND failed=0 AND engine IN ('openai-queue','sending') AND uri IS NOT NULL ORDER BY at LIMIT 1",
    owner,
    shop,
  );
  if (!row) return;
  const previous = running.get(row.id);
  if (previous) return previous;
  const task = processClip(owner, row, locate).finally(() =>
    running.delete(row.id),
  );
  running.set(row.id, task);
  return task;
}
type QueuedClip = {
  id: string;
  uri: string;
  at: number;
  shop: string;
  publish: number;
};
async function processClip(
  owner: string,
  row: QueuedClip,
  locate?: () => Promise<Visit>,
) {
  const start = Date.now();
  let released = false;
  try {
    const file = clip(row.uri);
    if (!file.exists) throw new ScanError(6);
    const api = requireNativeModule<{
      analyze: (uri: string) => Promise<string>;
    }>("KomisioScan");
    const result: Output = JSON.parse(await api.analyze(file.uri));
    if (
      !Array.isArray(result.images) ||
      !result.images.length ||
      result.images.length > 3
    )
      throw new ScanError(1);
    remove(row.uri);
    released = true;
    // Only the explicit directory workspace can create this namespaced shop id.
    if (row.publish && (!locate || !row.shop.startsWith("directory:")))
      throw new ScanError(8);
    const find = row.shop.startsWith("directory:")
      ? {
          storeId: row.shop.slice(10),
          observedAt: new Date(row.at).toISOString(),
          ...(row.publish
            ? {
                consent: "public-preview-v1" as const,
                location: await locate!(),
              }
            : { consent: "private-preview-v1" as const }),
        }
      : undefined;
    const response = await analyzeImages(
      owner,
      row.id,
      result.images,
      () =>
        db().runSync(
          "UPDATE scans SET engine='sending' WHERE id=? AND owner=? AND engine='openai-queue' AND failed=0",
          row.id,
          owner,
        ).changes === 1,
      find,
    );
    db().runSync(
      "UPDATE scans SET item=?,engine=?,ms=?,seconds=?,usd=?,usage=?,publicId=?,uri=NULL WHERE id=? AND owner=?",
      JSON.stringify(response.item),
      response.model,
      Date.now() - start,
      result.seconds,
      response.usd,
      response.usage ? JSON.stringify(response.usage) : null,
      response.publicId ?? null,
      row.id,
      owner,
    );
  } catch (error) {
    db().runSync(
      "UPDATE scans SET failed=?,uri=NULL WHERE id=?",
      error instanceof ScanError ? error.reason : 1,
      row.id,
    );
  } finally {
    if (!released) remove(row.uri);
  }
}
