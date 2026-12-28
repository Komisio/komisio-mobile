import test from "node:test";
import assert from "node:assert/strict";
import {
  parseScanUsage,
  scanCosts,
  interpret,
  matches,
  summarize,
  type Scan,
} from "../src/lib/scan.ts";

test("separates historical and incomplete pricing while summing precise amounts", () => {
  const info = {
    images: 3,
    input: 4000,
    output: 200,
    cached: 1024,
    listUsd: 0.0039,
    savedUsd: 0.0006912,
  };
  const usd = 0.0032088;
  const usage = parseScanUsage(info, usd, 3);
  assert.ok(usage);
  assert.equal(parseScanUsage({ ...info, cached: 5000 }, usd), null);
  assert.equal(parseScanUsage(info, usd, 2), null);
  assert.equal(parseScanUsage(info, usd + 1), null);
  const costs = scanCosts([
    { item: {}, usd, usage },
    { item: {}, usd: 0.005 },
    { item: null, usd },
    { item: {}, usd: 0.0039, usage: { ...info, cached: null, savedUsd: 0 } },
  ] as Scan[]);
  assert.equal(costs.responses, 2);
  assert.equal(costs.unknown, 1);
  assert.equal(costs.legacy, 1);
  assert.equal(costs.images, 6);
  assert.equal(costs.cached, 1024);
  assert.equal(costs.input, 8000);
  assert.equal(costs.output, 400);
  assert.ok(Math.abs(costs.usd - 0.0071088) < 1e-10);
  assert.equal(scanCosts([]).usd, 0);
});

test("absent or ambiguous labels stay missing", () => {
  const a = interpret(
    { size: "M", brand: "Gant", price: "120", material: "ull" },
    [],
  );
  for (const k of ["size", "brand", "price", "material"] as const)
    assert.equal(a[k], "");
  assert.equal(interpret({}, ["249 kr", "599 kr"]).price, "");
  assert.equal(interpret({}, ["38"]).size, "");
  assert.equal(interpret({}, ["Article 10009", "100% bomull"]).price, "");
});
test("Swedish labels, multi-word searches and partial metadata", () => {
  const a = interpret(
    { color: "Mörkblå", category: "skjorta", pattern: "rutig" },
    ["FJÄLLRÄVEN", "Size M", "299 kr", "299 kr"],
  );
  assert.equal(a.brand, "Fjällräven");
  assert.equal(a.price, "299");
  assert.equal(a.size, "M");
  assert.ok(matches(a, "blå rutig skjorta M"));
  assert.ok(matches(a, "fjallraven"));
  assert.ok(!matches(a, "L"));
  assert.equal(interpret({}, ["Storlek 38"]).size, "38");
  assert.equal(interpret({}, ["199:-"]).price, "199");
});
test("duplicates count separately and pending/failed clips do not inflate coverage", () => {
  const row: Scan = {
    id: "1",
    shop: "s",
    at: 1,
    uri: null,
    seconds: 10,
    ms: 2000,
    engine: "Vision",
    failed: 0,
    item: interpret({}, ["M"]),
  };
  const summary = summarize([
    row,
    { ...row, id: "2" },
    { ...row, id: "3", item: null },
    { ...row, id: "4", failed: 1, item: null },
  ]);
  assert.equal(summary.indexed, 2);
  assert.equal(summary.pending, 1);
  assert.equal(summary.failed, 1);
  assert.equal(summary.analysis, 2);
  assert.equal(summary.counts.find((x) => x.name === "Storlek")?.count, 2);
});
