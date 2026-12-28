import { strict as assert } from "node:assert";
import { test, type TestContext } from "node:test";
import { createRequire } from "node:module";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  readdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const {
  files,
  roles,
  installAppearance,
} = require("../scripts/appearance.cjs");

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "mobile-theme-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const pack = {
    version: 1,
    target: "mobile",
    files: Object.fromEntries(
      files.map((file: string) => [file, Buffer.from(file).toString("base64")]),
    ),
    palette: Object.fromEntries(roles.map((role: string) => [role, "#123456"])),
  };
  const path = join(root, "pack.json");
  const install = () => {
    writeFileSync(path, JSON.stringify(pack));
    return installAppearance(path, root);
  };
  return { root, pack, install };
}

test("no package keeps built-in assets, even after a custom build", (t) => {
  const { root, install } = fixture(t);
  assert.equal(installAppearance(undefined, root), null);
  assert.deepEqual(readdirSync(root), []);
  const custom = install();
  assert.equal(custom.palette.brand, "#123456");
  assert.equal(
    readFileSync(join(root, custom.folder, "icon.png"), "utf8"),
    "icon.png",
  );
  const entry = readFileSync(join(root, custom.folder, "index.js"), "utf8");
  assert.match(entry, /require\("\.\/OperatorDisplay\.ttf"\)/);
  assert.match(entry, /notices\.json/);
  assert.equal(installAppearance("", root), null);
});

test("reject other targets, invalid colors, invalid data and arbitrary file paths before writing", (t) => {
  const { root, pack, install } = fixture(t);
  pack.target = "other";
  assert.throws(install, /version 1/);
  pack.target = "mobile";
  pack.palette.text = "invalid";
  assert.throws(install, /palette/);
  pack.palette.text = "#123456";
  pack.files["icon.png"] = "***";
  assert.throws(install, /asset/);
  delete pack.files["icon.png"];
  pack.files["../other.js"] = "eA==";
  assert.throws(install, /asset/);
  assert.deepEqual(readdirSync(root), ["pack.json"]);
});

test("reject unpinned and non-HTTPS sources without fetching", (t) => {
  const { root } = fixture(t);
  for (const url of [
    "https://example.test/a",
    "http://example.test/a#" + "a".repeat(64),
  ])
    assert.throws(() => installAppearance(url, root), /pinned/);
});
