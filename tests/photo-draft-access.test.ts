import assert from "node:assert/strict";
import test from "node:test";
import { compilePreview } from "./helpers/compile-preview.ts";

test("all historical central submission links return to home", () => {
  const sell = compilePreview("app/(tabs)/home/sell.tsx", {
    "expo-router": { Redirect: "Redirect" },
  });
  const result = sell.default();
  assert.equal(result.type, "Redirect");
  assert.equal(result.props.href, "/home");
  for (const step of ["draft", "store", "details", "review"]) {
    const route = compilePreview(`app/photo-${step}.tsx`, {
      "./(tabs)/home/sell": { __esModule: true, default: sell.default },
    });
    assert.equal(route.default, sell.default);
  }
});
