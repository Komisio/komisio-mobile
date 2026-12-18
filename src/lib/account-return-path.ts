// Only local, known destinations may be resumed after authentication.
export function accountReturnPath(value: unknown) {
  if (value === "items") return "/(tabs)/items" as const;
  return "/home" as const;
}
