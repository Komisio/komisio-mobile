const { installAppearance } = require("./scripts/appearance.cjs");

module.exports = ({ config }) => {
  // Expo supplies this file on the build worker. Local development can omit it.
  const android = {
    ...config.android,
    ...(process.env.GOOGLE_SERVICES_JSON
      ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON }
      : {}),
  };
  const theme = installAppearance(process.env.KOMISIO_APPEARANCE, __dirname);
  if (!theme) return { ...config, android };

  const { folder, palette } = theme;
  const icon = folder + "/icon.png";
  return {
    ...config,
    icon,
    ios: { ...config.ios, icon },
    web: { ...config.web, favicon: folder + "/favicon.png" },
    android: {
      ...android,
      adaptiveIcon: {
        ...android.adaptiveIcon,
        backgroundColor: palette.brand,
        foregroundImage: folder + "/foreground.png",
        monochromeImage: folder + "/monochrome.png",
      },
    },
    plugins: config.plugins.map((plugin) => {
      if (!Array.isArray(plugin)) return plugin;
      const [name, options] = plugin;
      if (name === "expo-notifications") return [name, { ...options, color: palette.brand }];
      if (name === "expo-splash-screen")
        return [name, {
          ...options, image: folder + "/splash.png", backgroundColor: palette.background,
        }];
      return plugin;
    }),
  };
};
