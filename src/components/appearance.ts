import type { defaultColors } from "./theme";

// Metro substitutes a module with static requires only for configured builds.
type Appearance = {
  palette: typeof defaultColors;
  fonts: Record<string, number>;
  wordmark: number;
  mark: number;
  welcome: number;
};

export const appearance: Appearance | undefined = undefined;
