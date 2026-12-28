import test from "node:test";
import assert from "node:assert/strict";
import { compilePreview } from "./helpers/compile-preview.ts";
import * as scan from "../src/lib/scan.ts";

test("only short-lived session credentials and selected images leave the phone", async () => {
  const requests: { url: string; init: RequestInit }[] = [];
  let answer: unknown = { model: "gpt-5.4-mini" };
  let status = 200;
  const api = compilePreview(
    "lib/scan-api.ts",
    {
      "./scan": scan,
      "./supabase": {
        supabase: {
          auth: {
            getSession: async () => ({
              data: {
                session: { user: { id: "owner" }, access_token: "test-only" },
              },
            }),
          },
        },
      },
    },
    {
      AbortController,
      setTimeout,
      clearTimeout,
      fetch: async (url: string, init: RequestInit) => {
        requests.push({ url, init });
        return Response.json(answer, { status });
      },
    },
  );
  await assert.rejects(api.checkAccess("other"));
  await assert.rejects(api.analyzeImages("owner", "id", ["pic"], () => false));
  assert.equal(requests.length, 0);
  await api.checkAccess("owner");
  assert.deepEqual(JSON.parse(String(requests[0].init.body)), {
    action: "status",
  });
  answer = {
    id: "id",
    model: "gpt-5.4-mini",
    usage: { estimatedUsd: 0.005 },
    item: {
      ...Object.fromEntries(scan.keys.map((k) => [k, null])),
      category: "jacka",
      color: "röd",
    },
  };
  const result = await api.analyzeImages(
    "owner",
    "id",
    ["frame1", "frame2"],
    () => true,
  );
  assert.equal(result.item.price, "");
  assert.equal(result.item.size, "");
  assert.equal(result.item.category, "jacka");
  assert.equal(result.usd, 0.005);
  assert.equal(result.usage, null);
  assert.equal(requests[1].url, "https://app.komisio.com/api/mobile/v1/scan");
  assert.deepEqual(JSON.parse(String(requests[1].init.body)), {
    id: "id",
    images: ["frame1", "frame2"],
  });
  assert.equal(requests[1].init.redirect, "error");
  assert.equal(
    new Headers(requests[1].init.headers).get("authorization"),
    "Bearer test-only",
  );
  await assert.rejects(
    api.analyzeImages("owner", "wrong", ["pic"], () => true),
  );
  const find = {
    storeId: "test-store",
    observedAt: "2026-12-19T23:15:00Z",
    consent: "private-preview-v1",
  };
  await assert.rejects(
    api.analyzeImages("owner", "id", ["pic"], () => true, find),
  );
  answer = {
    ...(answer as object),
    saved: true,
    usage: {
      input: 4000,
      output: 200,
      cached: 1024,
      images: 1,
      listUsd: 0.0039,
      savedUsd: 0.0006912,
      estimatedUsd: 0.0032088,
    },
  };
  const discounted = await api.analyzeImages(
    "owner",
    "id",
    ["pic"],
    () => true,
    find,
  );
  assert.equal(discounted.usage.cached, 1024);
  assert.equal(discounted.usd, 0.0032088);
  assert.equal(discounted.usage.savedUsd, 0.0006912);
  assert.deepEqual(JSON.parse(String(requests.at(-1)?.init.body)).find, find);
  answer = { finds: [], more: false };
  const shares = await api.sharedFinds("owner", "shop", 1);
  assert.equal(shares.rows.length, 0);
  await assert.rejects(api.withdrawFind("owner", "shop", "id"));
  answer = { withdrawn: true };
  await api.withdrawFind("owner", "shop", "id");
  assert.deepEqual(JSON.parse(String(requests.at(-1)?.init.body)), {
    action: "withdraw",
    storeId: "shop",
    id: "id",
  });
  status = 502;
  await assert.rejects(api.analyzeImages("owner", "id", ["pic"], () => true));
  assert.equal(requests.length, 9);
  const position = {
    latitude: 59.386861,
    longitude: 13.480202,
    accuracy: 180,
    mocked: false,
    timestamp: Date.now(),
  };
  status = 200;
  answer = { eligible: false };
  assert.equal(await api.canPublish("owner", "shop"), false);
  status = 422;
  answer = { error: "PUBLIC_SCAN_PAUSED" };
  await assert.rejects(api.verifyVisit("owner", "shop", position), {
    reason: 14,
  });
  answer = { error: "OUTSIDE_STORE_RADIUS" };
  await assert.rejects(api.verifyVisit("owner", "shop", position), {
    reason: 10,
  });
  answer = { error: "VISIT_REQUIRED" };
  await assert.rejects(api.verifyVisit("owner", "shop", position), {
    reason: 8,
  });
  answer = { error: "STORE_UNAVAILABLE" };
  await assert.rejects(api.verifyVisit("owner", "shop", position), {
    reason: 13,
  });
  status = 503;
  await assert.rejects(api.verifyVisit("owner", "shop", position), {
    reason: 2,
  });
  status = 200;
  answer = { nearby: true };
  await api.verifyVisit("owner", "shop", position);
});
