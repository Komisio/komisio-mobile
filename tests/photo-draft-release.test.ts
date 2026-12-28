import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
const require = createRequire(import.meta.url);
const cli = join(
  dirname(require.resolve("expo-modules-autolinking/package.json")),
  "bin/expo-modules-autolinking.js",
);

test("store search has camera access without microphone or broad library access", () => {
  const result = spawnSync(
    process.execPath,
    [
      join(dirname(require.resolve("expo/package.json")), "bin/cli"),
      "config",
      "--type",
      "introspect",
      "--json",
    ],
    {
      cwd: fileURLToPath(new URL("..", import.meta.url)),
      encoding: "utf8",
      env: { ...process.env, EXPO_NO_DOTENV: "1", EXPO_NO_TELEMETRY: "1" },
    },
  );
  assert.equal(result.status, 0, result.stderr);
  const config = JSON.parse(result.stdout);
  const mods = config._internal.modResults;
  assert.match(mods.ios.infoPlist.NSCameraUsageDescription, /bild|lager/i);
  assert.equal(mods.ios.infoPlist.NSPhotoLibraryUsageDescription, undefined);
  assert.equal(mods.ios.infoPlist.NSMicrophoneUsageDescription, undefined);
  const permissions = mods.android.manifest.manifest["uses-permission"].map(
    (p: any) => p.$,
  );
  assert.ok(
    permissions.some(
      (p: any) =>
        p["android:name"] === "android.permission.CAMERA" &&
        p["tools:node"] !== "remove",
    ),
  );
  for (const permission of ["RECORD_AUDIO", "READ_MEDIA_IMAGES"]) {
    assert.ok(
      !permissions.some(
        (p: any) =>
          p["android:name"] === "android.permission." + permission &&
          p["tools:node"] !== "remove",
      ),
    );
  }
});

for (const platform of ["apple", "android"]) {
  test(`native ${platform} resolution keeps store modules and admin image search`, () => {
    const result = spawnSync(
      process.execPath,
      [cli, "resolve", "--platform", platform, "--json"],
      {
        cwd: fileURLToPath(new URL("..", import.meta.url)),
        encoding: "utf8",
        env: { ...process.env, NO_COLOR: "1", EAS_BUILD_PROFILE: "production" },
      },
    );
    assert.equal(result.status, 0, result.stderr);
    const modules = JSON.parse(result.stdout).modules.map(
      (m: { packageName: string }) => m.packageName,
    );
    for (const retained of [
      "expo-file-system",
      "expo-notifications",
      "expo-secure-store",
      "expo-image",
      "expo-localization",
      "expo-image-picker",
      "expo-image-manipulator",
    ])
      assert.ok(modules.includes(retained), retained);
  });
}
