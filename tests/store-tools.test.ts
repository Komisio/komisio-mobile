import test from "node:test";
import assert from "node:assert/strict";
import {
  AccessLost,
  executeTool,
  validQuery,
  runIndex,
  outlook,
} from "../src/lib/store-tools.ts";
import { storeToolsCopy } from "../src/lib/store-tools-copy.ts";
import { locales } from "../src/lib/locale.ts";
const owner = "user";
const endpoint = "https://example.test/api/mobile/v1/store-tools";
const signal = new AbortController().signal;
const session = async () => ({ user: owner, token: "fixture" });
const search = {
  action: "search",
  tenantId: "tenant",
  query: "test jacket",
  mode: "guide",
} as const;
test("search only sends the chosen store and mode in a bearer request", async () => {
  let calls = 0;
  const result = await executeTool(search, owner, signal, {
    endpoint,
    session,
    send: async (url, init) => {
      calls++;
      assert.equal(url, endpoint);
      assert.equal(init.redirect, "error");
      assert.equal(init.credentials, "omit");
      assert.equal(
        new Headers(init.headers).get("authorization"),
        "Bearer fixture",
      );
      assert.deepEqual(JSON.parse(String(init.body)), search);
      return Response.json({
        matches: [],
        mode: "fallback",
        currency: "SEK",
        guide: { basis: "insufficient" },
      });
    },
  });
  assert.equal(calls, 1);
  assert.equal(result.guide?.basis, "insufficient");
});
test("identity changes and invalid queries never send an API request", async () => {
  let calls = 0;
  const deps = {
    endpoint,
    session,
    send: async () => {
      calls++;
      return new Response();
    },
  };
  await assert.rejects(
    executeTool(search, "different", signal, deps),
    AccessLost,
  );
  for (const query of [
    "x",
    "a@b.test",
    "https://example.test",
    "123 45 67",
    "www.example.test",
  ]) {
    assert.equal(validQuery(query), false);
    await assert.rejects(
      executeTool({ ...search, query }, owner, signal, deps),
    );
  }
  assert.ok(validQuery("blue jacket size 40"));
  assert.equal(calls, 0);
});
test("denied, late and unexpected responses cannot populate a new session", async () => {
  const load = (send: () => Promise<Response>, s = signal) =>
    executeTool({ action: "stores" }, owner, s, { endpoint, session, send });
  await assert.rejects(
    load(async () => new Response(null, { status: 403 })),
    AccessLost,
  );
  await assert.rejects(load(async () => Response.json({ stores: [null] })));
  const c = new AbortController();
  await assert.rejects(
    load(async () => {
      c.abort();
      return Response.json({ stores: [] });
    }, c.signal),
  );
});
test("opening a different tenant than requested fails closed", async () => {
  const deps = {
    endpoint,
    session,
    send: async () => Response.json({ id: "B", name: "Sample", images: true }),
  };
  await assert.rejects(
    executeTool({ action: "open", tenantId: "A" }, owner, signal, deps),
    AccessLost,
  );
  const store = await executeTool(
    { action: "open", tenantId: "B" },
    owner,
    signal,
    deps,
  );
  assert.equal(store.images, true);
});
test("images use bounded binary requests and do not send file paths", async () => {
  const bytes = new Uint8Array([255, 216, 255]);
  const cmd = { action: "image", tenantId: "A", bytes } as const;
  let calls = 0;
  const deps = {
    endpoint,
    session,
    send: async (url: string, init: RequestInit) => {
      calls++;
      assert.equal(url, endpoint + "?tenant=A");
      assert.equal(new Headers(init.headers).get("content-type"), "image/jpeg");
      assert.deepEqual(new Uint8Array(init.body as ArrayBuffer), bytes);
      return Response.json({ matches: [] });
    },
  };
  await executeTool(cmd, owner, signal, deps);
  await assert.rejects(
    executeTool(
      { ...cmd, bytes: new Uint8Array(3145729) },
      owner,
      signal,
      deps,
    ),
  );
  assert.equal(calls, 1);
});
test("image index follows pages, adds skipped counts, supports stopping and rejects looping cursors", async () => {
  const page = async (after: string | null) =>
    after
      ? { indexed: 1, skipped: 0, cursor: null }
      : { indexed: 5, skipped: 1, cursor: "next" };
  const progress: unknown[] = [];
  await runIndex(page, (r) => progress.push(r), signal);
  assert.deepEqual(progress.at(-1), { indexed: 6, skipped: 1, cursor: null });
  const c = new AbortController();
  await runIndex(page, () => c.abort(), c.signal);
  await assert.rejects(
    runIndex(
      () => page(null),
      () => {},
      signal,
    ),
  );
});
test("assortment matches the web thresholds and withholds sparse forecasts", () => {
  const row = {
    category: "hats",
    observed: 20,
    fast: 10,
    stock: 4,
    sales: 12,
    forecast: 4,
  };
  assert.equal(outlook(row).status, "steady");
  assert.equal(outlook({ ...row, forecast: 5 }).status, "more");
  assert.equal(outlook({ ...row, forecast: 1 }).status, "hold");
  assert.equal(outlook({ ...row, forecast: null }).status, "thin");
  assert.equal(outlook({ ...row, category: "" }).next, null);
});
test("store tools are available in all app languages", () => {
  for (const lang of locales) {
    const copy = storeToolsCopy[lang];
    for (const key of ["i", "q"] as const)
      assert.deepEqual(
        Object.keys(copy[key]).sort(),
        Object.keys(storeToolsCopy.sv[key]).sort(),
      );
    assert.ok(copy.tools && copy.visual && copy.q.priceNote && copy.i.method);
  }
});
