import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { compilePreview } from "./helpers/compile-preview.ts";
import * as scan from "../src/lib/scan.ts";

test("private queue, failed capture cleanup, deletion and scoped observations use real SQLite", async () => {
  const sql = new DatabaseSync(":memory:");
  const removed: string[] = [];
  let calls = 0;
  let fail = true;
  let destination: unknown;
  const index = compilePreview("lib/scan-index.ts", {
    expo: {
      requireNativeModule: () => ({
        analyze: async () => {
          calls++;
          if (fail) throw Error();
          return JSON.stringify({
            images: ["image"],
            seconds: 8,
          });
        },
      }),
    },
    "expo-file-system": {
      Paths: { cache: "file:///cache" },
      File: class {
        uri: string;
        name: string;
        exists = true;
        constructor(...args: string[]) {
          this.uri = args.join("/");
          this.name = this.uri.split("/").pop()!;
        }
        delete() {
          removed.push(this.name);
        }
      },
    },
    "expo-crypto": { randomUUID },
    "expo-sqlite": {
      openDatabaseSync: () => ({
        execSync: (s: string) => sql.exec(s),
        runSync: (s: string, ...p: string[]) => sql.prepare(s).run(...p),
        getFirstSync: (s: string, ...p: string[]) => sql.prepare(s).get(...p),
        getAllSync: (s: string, ...p: string[]) => sql.prepare(s).all(...p),
      }),
    },
    "./scan": scan,
    "./scan-api": {
      ScanError: class extends Error {},
      analyzeImages: async (
        owner: string,
        id: string,
        images: string[],
        wanted: () => boolean,
        find?: unknown,
      ) => {
        if (!wanted()) throw Error();
        assert.ok(removed.length >= 2);
        destination = find;
        return {
          item: scan.interpret({}, ["Size XL"]),
          model: "gpt-5.4-mini",
          usd: 0.004,
          usage: {
            images: 2,
            input: 5000,
            output: 200,
            cached: 1024,
            listUsd: 0.0046912,
            savedUsd: 0.0006912,
          },
        };
      },
    },
  });
  const { id } = index.addShop("a", "Test");
  assert.equal(index.localShops("b").length, 0);
  sql
    .prepare(
      "INSERT INTO scans(id,owner,shop,at,uri) VALUES('old','a',?,0,'legacy.mov')",
    )
    .run(id);
  assert.equal(index.analyzeNext("a", id), undefined);
  index.enqueue("a", id, "file:///cache/Camera/abc.mov", 1, 9);
  assert.equal(index.loadScans("b", id).length, 0);
  assert.equal(index.loadScans("a", "other").length, 0);
  assert.equal(index.analyzeNext("b", id), undefined);
  await index.analyzeNext("a", id);
  assert.equal(index.loadScans("a", id)[0].failed, 1);
  assert.deepEqual(removed, ["abc.mov"]);
  fail = false;
  index.enqueue("a", id, "file:///cache/Camera/next.mov", 3, 9);
  await Promise.all([index.analyzeNext("a", id), index.analyzeNext("a", id)]);
  assert.equal(calls, 2);
  assert.equal(index.loadScans("a", id)[0].item.size, "XL");
  assert.equal(index.loadScans("a", id)[0].usage.cached, 1024);
  assert.equal(scan.scanCosts(index.loadScans("a", id)).responses, 1);
  assert.deepEqual(removed, ["abc.mov", "next.mov"]);
  index.enqueue("a", id, "file:///cache/Camera/def.mov", 2, 9);
  const inFlight = index.analyzeNext("a", id);
  index.clear("a", id);
  await inFlight;
  assert.equal(index.loadScans("a", id).length, 0);
  assert.equal(destination, undefined);
  index.enqueue(
    "a",
    "directory:demo",
    "file:///cache/Camera/store.mov",
    1000,
    9,
  );
  await index.analyzeNext("a", "directory:demo");
  assert.deepEqual(JSON.parse(JSON.stringify(destination)), {
    storeId: "demo",
    observedAt: "1970-01-01T00:00:01.000Z",
    consent: "private-preview-v1",
  });
  assert.equal(removed.at(-1), "store.mov");
  const position = {
    latitude: 59.34,
    longitude: 18.05,
    accuracy: 10,
    timestamp: 1000,
    mocked: false,
  };
  assert.throws(() =>
    index.enqueue("a", id, "file:///cache/Camera/private.mov", 1000, 9, true),
  );
  index.enqueue(
    "a",
    "directory:demo",
    "file:///cache/Camera/public.mov",
    1000,
    9,
    true,
  );
  await index.analyzeNext("a", "directory:demo", async () => position);
  assert.deepEqual(JSON.parse(JSON.stringify(destination)), {
    storeId: "demo",
    observedAt: "1970-01-01T00:00:01.000Z",
    consent: "public-preview-v1",
    location: position,
  });
  assert.equal(
    JSON.stringify(sql.prepare("select * from scans").all()).includes(
      "latitude",
    ),
    false,
  );
  sql.close();
});
