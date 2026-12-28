const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");
const { installAppearance } = require("./scripts/appearance.cjs");

const config = getDefaultConfig(__dirname);
const theme = installAppearance(process.env.KOMISIO_APPEARANCE, __dirname);
if (theme) {
  // A default build always resolves the checked-in module, even when a
  // previous build left generated files on disk.
  const resolve = config.resolver.resolveRequest;
  const origin = path.join(__dirname, "src", "components", "theme.ts");
  config.resolver.resolveRequest = (context, name, platform) => {
    if (name === "./appearance" && context.originModulePath === origin) {
      return {
        type: "sourceFile",
        filePath: path.join(__dirname, theme.folder, "index.js"),
      };
    }
    return (resolve ?? context.resolveRequest)(context, name, platform);
  };
}
module.exports = config;
