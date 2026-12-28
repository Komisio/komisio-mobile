const { installAppearance } = require("./scripts/appearance.cjs");

// Native store image search is independent of the public Scan pilot.
function withStoreTools(config) {
  const pilot = process.env.EXPO_PUBLIC_KOMISIO_SCAN === "1";
  const cameraPermission = pilot
    ? "Komisio använder kameran för bildsökning i butiken och för att analysera varor via OpenAI i Scan."
    : "Komisio använder kameran när du söker efter en vara i butikens lager med en bild.";
  return {
    ...config,
    ...(pilot ? { version: "2.0.5" } : {}),
    plugins: [
      ...config.plugins,
      "expo-sqlite",
      [
        "expo-image-picker",
        {
          cameraPermission,
          photosPermission: false,
          microphonePermission: false,
        },
      ],
      [
        "expo-location",
        {
          locationWhenInUsePermission: pilot
            ? "Komisio använder din plats för att visa butiker nära dig och kontrollera att du är nära butiken när du publicerar fynd. Din plats sparas inte i registret."
            : false,
          locationAlwaysAndWhenInUsePermission: false,
          locationAlwaysPermission: false,
          motionUsagePermission: false,
          locationFullAccuracyPermission: false,
          isIosBackgroundLocationEnabled: false,
          isAndroidBackgroundLocationEnabled: false,
          isAndroidForegroundServiceEnabled: false,
        },
      ],
      [
        "expo-camera",
        {
          cameraPermission,
          microphonePermission: false,
          recordAudioAndroid: false,
          barcodeScannerEnabled: false,
        },
      ],
    ],
    android: {
      ...config.android,
      blockedPermissions: [
        "android.permission.ACCESS_COARSE_LOCATION",
        "android.permission.ACCESS_FINE_LOCATION",
        "android.permission.ACCESS_BACKGROUND_LOCATION",
        "android.permission.READ_MEDIA_IMAGES",
        "android.permission.RECORD_AUDIO",
      ],
      ...(process.env.GOOGLE_SERVICES_JSON
        ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON }
        : {}),
    },
  };
}

module.exports = ({ config: base }) => {
  const config = withStoreTools(base);
  const theme = installAppearance(process.env.KOMISIO_APPEARANCE, __dirname);
  if (!theme) return config;

  const { folder, palette } = theme;
  const icon = folder + "/icon.png";
  return {
    ...config,
    icon,
    ios: { ...config.ios, icon },
    web: { ...config.web, favicon: folder + "/favicon.png" },
    android: {
      ...config.android,
      adaptiveIcon: {
        ...config.android.adaptiveIcon,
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
