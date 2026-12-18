import assert from "node:assert/strict";
import test from "node:test";
import { compilePreview } from "./helpers/compile-preview.ts";

import { accountReturnPath } from "../src/lib/account-return-path.ts";
import { hasVerifiedEmail } from "../src/lib/identity-gates.ts";

test("all historical central submission links return to home", () => {
  const sell = compilePreview("app/(tabs)/home/sell.tsx", {
    "expo-router": { Redirect: "Redirect" },
  });
  const result = sell.default();
  assert.equal(result.type, "Redirect");
  assert.equal(result.props.href, "/home");
  for (const step of [
    "photo-draft",
    "photo-store",
    "photo-details",
    "photo-review",
    "photo-sent",
    "external-items",
    "external-item/[request]",
    "external-offer/[offer]",
    "external-onboarding/[offer]",
    "central-money",
  ]) {
    const route = compilePreview("app/" + step + ".tsx", {
      [(step.includes("/") ? "../" : "./") + "(tabs)/home/sell"]: {
        __esModule: true,
        default: sell.default,
      },
    });
    assert.equal(route.default, sell.default);
  }
});

test("sign-in resumes only store items; a contact phone never authorizes intake", () => {
  assert.equal(accountReturnPath("photo-details"), "/home");
  assert.equal(accountReturnPath("photo-review"), "/home");
  assert.equal(accountReturnPath("external-items"), "/home");
  assert.equal(accountReturnPath("items"), "/(tabs)/items");
  for (const path of [
    "https://evil.test",
    "//evil.test",
    "/bank-account",
    ["photo-details"],
    null,
  ])
    assert.equal(accountReturnPath(path), "/home");
  const user = {
    email: "seller@example.test",
    email_confirmed_at: "2026-11-17",
  };
  assert.equal(hasVerifiedEmail(user as never), true);
  assert.equal(
    hasVerifiedEmail({ ...user, is_anonymous: true } as never),
    false,
  );
  assert.equal(
    hasVerifiedEmail({
      ...user,
      email_confirmed_at: null,
      phone_confirmed_at: "2026-11-17",
    } as never),
    false,
  );
});
