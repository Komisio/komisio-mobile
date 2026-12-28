const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const roles = [
  "brand",
  "onBrand",
  "onBrandMuted",
  "brandDecoration",
  "accent",
  "softAccent",
  "text",
  "muted",
  "line",
  "control",
  "surface",
  "background",
  "danger",
  "dangerSurface",
  "warning",
  "warningSurface",
  "neutralSurface",
  "info",
  "infoSurface",
];
const faces = [
  "OperatorRegular",
  "OperatorSemibold",
  "OperatorBold",
  "OperatorDisplay",
];
const files = [
  ...faces.map((face) => face + ".ttf"),
  "body-OFL.txt",
  "display-OFL.txt",
  "wordmark.svg",
  "mark.svg",
  "welcome.webp",
  "icon.png",
  "foreground.png",
  "monochrome.png",
  "splash.png",
  "favicon.png",
];
const limit = 8 * 1024 * 1024;
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");

// Keep the Expo config synchronous. Fetch pinned files in a short-lived build
// process only when the verified copy is missing on this machine.
if (require.main === module) {
  (async () => {
    const response = await fetch(process.argv[2], {
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok || !response.body)
      throw new Error("Cannot fetch appearance");
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > limit) throw new Error("Oversized appearance");
      process.stdout.write(chunk);
    }
  })().catch(() => {
    console.error("Could not read the mobile appearance");
    process.exitCode = 1;
  });
}

function read(source, root) {
  if (path.isAbsolute(source)) return fs.readFileSync(source);
  const url = new URL(source);
  const digest = url.hash.slice(1);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    !/^[a-f0-9]{64}$/.test(digest)
  )
    throw new Error(
      "Expected an absolute local path or SHA-256 pinned HTTPS URL",
    );
  url.hash = "";
  const cache = path.join(root, ".expo", "appearance", digest);
  if (fs.existsSync(cache)) {
    const bytes = fs.readFileSync(cache);
    if (hash(bytes) === digest) return bytes;
  }
  const bytes = execFileSync(process.execPath, [__filename, url.href], {
    windowsHide: true,
    maxBuffer: limit,
    timeout: 25000,
  });
  if (hash(bytes) !== digest)
    throw new Error("Mobile appearance digest mismatch");
  fs.mkdirSync(path.dirname(cache), { recursive: true });
  fs.writeFileSync(cache, bytes);
  return bytes;
}

function installAppearance(source, root) {
  if (!source) return null;
  const bytes = read(source, root);
  if (bytes.length > limit) throw new Error("Oversized appearance");
  const pack = JSON.parse(bytes.toString("utf8"));
  if (
    pack?.version !== 1 ||
    pack.target !== "mobile" ||
    !pack.files ||
    Object.keys(pack.files).length !== files.length ||
    !pack.palette ||
    Object.keys(pack.palette).length !== roles.length ||
    roles.some(
      (key) =>
        typeof pack.palette[key] !== "string" ||
        !/^#[0-9a-f]{6}$/i.test(pack.palette[key]),
    )
  )
    throw new Error(
      "Expected a version 1 mobile appearance and complete palette",
    );
  const assets = files.map((name) => {
    const data = pack.files[name];
    if (
      !data ||
      typeof data !== "string" ||
      Buffer.from(data, "base64").toString("base64") !== data
    )
      throw new Error("Invalid mobile appearance asset: " + name);
    return [name, Buffer.from(data, "base64")];
  });

  const folder = "./assets/operator-theme/" + hash(bytes);
  const dir = path.join(root, folder);
  fs.mkdirSync(dir, { recursive: true });
  function write(name, data) {
    const file = path.join(dir, name);
    if (
      !fs.existsSync(file) ||
      !fs.readFileSync(file).equals(Buffer.from(data))
    )
      fs.writeFileSync(file, data);
  }
  for (const [name, data] of assets) write(name, data);
  // Only literal, allowlisted requires enter Metro. Keep the font notices
  // with the fonts even in offline bundles.
  write("palette.json", JSON.stringify(pack.palette));
  write(
    "notices.json",
    JSON.stringify(
      assets
        .filter(([name]) => name.endsWith(".txt"))
        .map(([, data]) => data.toString("utf8")),
    ),
  );
  write(
    "index.js",
    `exports.appearance = {
    palette: require("./palette.json"),
    notices: require("./notices.json"),
    wordmark: require("./wordmark.svg"),
    mark: require("./mark.svg"),
    welcome: require("./welcome.webp"),
    fonts: { ${faces.map((face) => face + ': require("./' + face + '.ttf")').join(", ")} }
  };\n`,
  );
  return { folder, palette: pack.palette };
}

module.exports = { installAppearance, roles, files };
