import { readFileSync } from "node:fs";
const config = JSON.parse(
  readFileSync(new URL("../eas.json", import.meta.url)),
);
Object.assign(process.env, config.build.production.env, config.build.scan.env, {
  EAS_BUILD_PROFILE: "scan",
  EAS_BUILD_PLATFORM: "ios",
});
await import("./verify-production-build.mjs");
const headers = { apikey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY };
const base = process.env.EXPO_PUBLIC_SUPABASE_URL;
for (const path of ["/auth/v1/settings", "/rest/v1/rpc/public_app_stores"]) {
  const r = await fetch(base + path, {
    headers,
    method: path.includes("rpc") ? "POST" : "GET",
    redirect: "error",
  });
  if (!r.ok) throw Error(path + " " + r.status);
  const value = await r.json();
  if (path.includes("rpc") && !Array.isArray(value))
    throw Error("Invalid store list");
  console.log(
    path,
    r.status,
    Array.isArray(value) ? value.length + " stores" : "OK",
  );
}
const r = await fetch(
  process.env.EXPO_PUBLIC_KOMISIO_WEB_URL + "/api/mobile/v1/seller",
  {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
    redirect: "manual",
  },
);
if (r.status !== 400 || (await r.json()).error !== "INVALID_INPUT")
  throw Error("Unexpected seller API status " + r.status);
console.log("Seller endpoint active, rejected empty payload as expected.");
