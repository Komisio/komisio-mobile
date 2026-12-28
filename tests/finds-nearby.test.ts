import test from "node:test";
import assert from "node:assert/strict";
import { compilePreview } from "./helpers/compile-preview.ts";
import * as nearby from "../src/lib/finds-nearby.ts";

const shop = {
  country: "SE",
  name: "Garderoberts Kiloshop",
  id: "a",
  address: "Stenhagsgatan 5, Våxnäs, Karlstad",
  latitude: 59.383409,
  longitude: 13.468635,
};
test("nearby search ranks a visit, preserves shared entrances and filters without accents", () => {
  const found = nearby.nearestStores(
    { latitude: 59.383423, longitude: 13.468566 },
    [
      {
        ...shop,
        id: "b",
        name: "PMU",
        latitude: 59.390998,
        longitude: 13.472457,
      },
      { ...shop, id: "c", name: "Second Hand" },
      { ...shop, id: "d", latitude: NaN },
      shop,
    ],
  );
  assert.deepEqual(
    found.map((r) => r.id),
    ["a", "c", "b"],
  );
  assert(found[0].meters < 6);
  assert(!("latitude" in found[0]));
  assert.equal(nearby.filterNearby(found, "vaxnas GARDE")[0].id, "a");
  assert.equal(nearby.filterNearby(found, "absent").length, 0);
  assert.equal(nearby.distanceLabel(3, "sv-SE"), "< 50 m");
  assert.equal(nearby.distanceLabel(106, "sv-SE"), "110 m");
  assert.equal(nearby.distanceLabel(1781, "sv-SE"), "1,8 km");
});
test("stale or invalid fixes are rejected, approximate search is distinct from verification", () => {
  const fix = { ...shop, accuracy: 450 };
  assert(nearby.usableFix(fix, 100000, 100001));
  assert(!nearby.usableFix(fix, 100000, 162000));
  assert(!nearby.usableFix({ ...fix, accuracy: 0 }, 100000, 100001));
  assert(!nearby.usableFix({ ...fix, latitude: 200 }, 100000, 100001));
});
function directory(fetch: typeof globalThis.fetch) {
  return compilePreview(
    "lib/finds-nearby.ts",
    {},
    {
      fetch,
      process: {
        env: {
          EXPO_PUBLIC_SUPABASE_URL: "https://test.example",
          EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "public",
        },
      },
    },
  );
}
const page = Array.from({ length: 500 }, (_, i) => ({
  ...shop,
  id: "00112233-0000-4444-8888-" + String(i).padStart(12, "0"),
  currency: "SEK",
  content_language: "sv-SE",
}));
test("market cursor paging sends no location, cookies or account", async () => {
  let calls = 0;
  const api = directory(async (url, init) => {
    assert.equal(
      url,
      "https://test.example/rest/v1/rpc/directory_scan_locations",
    );
    assert.equal(init?.credentials, "omit");
    assert.equal(Object.keys(init?.headers ?? {}).length, 2);
    assert.deepEqual(JSON.parse(String(init?.body)), {
      p_country: "SE",
      p_after: calls === 0 ? null : page[499].id,
    });
    calls++;
    return Response.json(
      calls === 1
        ? page
        : [
            { ...page[0], id: "00112233-0000-4444-8888-000000000500" },
            {
              ...page[0],
              id: "00112233-0000-4444-8888-000000000501",
              latitude: null,
            },
          ],
    );
  });
  const list = await api.fetchScanLocations(new AbortController().signal);
  assert.equal(list.length, 501);
  assert.equal(calls, 2);
});
test("a broken directory cannot silently rank partial results", async () => {
  const fetch = () =>
    directory(async () => Response.json(page)).fetchScanLocations(
      new AbortController().signal,
    );
  await assert.rejects(fetch(), /CURSOR/);
  await assert.rejects(
    directory(
      async () => new Response(null, { status: 503 }),
    ).fetchScanLocations(new AbortController().signal),
    /DIRECTORY/,
  );
});
test("permission denied, disabled services and a fresh fix", async () => {
  let granted = false,
    enabled = true,
    calls = 0;
  const api = compilePreview(
    "lib/scan-visit.ts",
    {
      "./finds-nearby": nearby,
      "./scan-api": {},
      "expo-location": {
        hasServicesEnabledAsync: async () => enabled,
        requestForegroundPermissionsAsync: async () => ({
          granted,
          canAskAgain: false,
        }),
        getLastKnownPositionAsync: async () => null,
        Accuracy: { High: 4 },
        getCurrentPositionAsync: async () => {
          calls++;
          return { coords: { ...shop, accuracy: 16 }, timestamp: Date.now() };
        },
      },
    },
    { setTimeout, clearTimeout },
  );
  const signal = new AbortController().signal;
  assert.equal(await api.searchPosition(signal), "settings");
  enabled = false;
  granted = true;
  assert.equal(await api.searchPosition(signal), "unavailable");
  assert.equal(calls, 0);
  enabled = true;
  assert.equal((await api.searchPosition(signal)).latitude, shop.latitude);
  assert.equal(calls, 1);
});

test("public scan asks for a fresh fix, accepts indoor uncertainty and rejects unusable fixes", async () => {
  class ScanError extends Error {
    reason: number;
    constructor(reason: number) {
      super(String(reason));
      this.reason = reason;
    }
  }
  let allowed = true,
    calls = 0,
    cached = 0,
    accuracy = 220,
    age = 0,
    mock = false;
  const point = () => ({
    coords: { ...shop, accuracy },
    timestamp: Date.now() - age,
    mocked: mock,
  });
  const api = compilePreview(
    "lib/scan-visit.ts",
    {
      "./finds-nearby": nearby,
      "./scan-api": { ScanError },
      "expo-location": {
        requestForegroundPermissionsAsync: async () => ({ granted: allowed }),
        getForegroundPermissionsAsync: async () => ({ granted: allowed }),
        getLastKnownPositionAsync: async () => {
          cached++;
          return point();
        },
        Accuracy: { High: 4 },
        getCurrentPositionAsync: async () => {
          calls++;
          return point();
        },
      },
    },
    { setTimeout, clearTimeout },
  );
  assert.equal((await api.beginVisit()).accuracy, 220);
  assert.equal(cached, 0);
  assert.equal((await api.locate()).accuracy, 220);
  assert.equal(calls, 1);
  accuracy = 1000;
  assert.equal((await api.beginVisit()).accuracy, 1000);
  accuracy = 1001;
  await assert.rejects(api.beginVisit(), { reason: 12 });
  accuracy = 20;
  age = 61000;
  await assert.rejects(api.beginVisit(), { reason: 8 });
  age = 0;
  mock = true;
  await assert.rejects(api.beginVisit(), { reason: 8 });
  allowed = false;
  await assert.rejects(api.beginVisit(), { reason: 11 });
});
