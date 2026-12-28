import { StyleSheet } from "react-native";

import { appearance } from "./appearance";

export { appearance };
export const defaultColors = {
  brand: "#143e34",
  onBrand: "#ffffff",
  onBrandMuted: "#dbe8dc",
  brandDecoration: "#285044",
  accent: "#dcf0a4",
  softAccent: "#eaf1e7",
  text: "#203d35",
  muted: "#5b6d62",
  line: "#e3e9e2",
  control: "#788e7d",
  surface: "#ffffff",
  background: "#f7f8f5",
  danger: "#8f2828",
  dangerSurface: "#fff0ed",
  warning: "#745018",
  warningSurface: "#fbf1dc",
  neutralSurface: "#eef0ed",
  info: "#36576d",
  infoSurface: "#edf2f7",
};

export const colors = appearance?.palette ?? defaultColors;

// Font files are separate static faces on Android and iOS. Avoid synthesizing
// a second weight on top of a named face.
const semibold = appearance
  ? { fontFamily: "OperatorSemibold" }
  : { fontWeight: "600" as const };
const regular = appearance ? { fontFamily: "OperatorRegular" } : {};

export const uiStyles = StyleSheet.create({
  content: {
    width: "100%",
    maxWidth: 680,
    alignSelf: "center",
    padding: appearance ? 20 : 16,
    gap: 16,
  },
  title: {
    ...(appearance
      ? {
          fontFamily: "OperatorDisplay",
          fontSize: 34,
          lineHeight: 40,
          letterSpacing: -1,
        }
      : { fontSize: 26, lineHeight: 34, fontWeight: "700" as const }),
    color: colors.text,
  },
  heading: {
    fontSize: 21,
    lineHeight: 28,
    ...(appearance
      ? { fontFamily: "OperatorDisplay", letterSpacing: -0.4 }
      : semibold),
    color: colors.text,
  },
  body: { ...regular, fontSize: 16, lineHeight: 24, color: colors.text },
  note: { ...regular, fontSize: 14, lineHeight: 21, color: colors.muted },
  label: {
    fontSize: 14,
    lineHeight: 21,
    ...semibold,
    color: colors.text,
  },
  rowTitle: {
    fontSize: 17,
    lineHeight: 25,
    ...semibold,
    color: colors.text,
  },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  amount: {
    fontSize: 22,
    lineHeight: 30,
    ...semibold,
    fontVariant: ["tabular-nums"],
    color: colors.brand,
  },
  itemName: {
    fontSize: 17,
    lineHeight: 23,
    ...semibold,
    color: colors.text,
  },
  itemPrice: {
    fontSize: 18,
    lineHeight: 24,
    ...semibold,
    fontVariant: ["tabular-nums"],
    color: colors.brand,
  },
  surface: {
    backgroundColor: colors.surface,
    borderRadius: appearance ? 7 : 20,
    borderCurve: "continuous",
    borderWidth: 1,
    borderColor: colors.line,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: appearance ? 7 : 20,
    borderCurve: "continuous",
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    gap: 12,
  },
});
