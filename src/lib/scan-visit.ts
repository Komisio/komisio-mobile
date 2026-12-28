import * as Location from "expo-location";
import { usableFix, type SearchFix } from "./finds-nearby";
import { ScanError, type Visit } from "./scan-api";

// A fresh measurement at entry avoids reusing the fix from the drive here.
// During the visit a recent fix can be reused for several consecutive items.
const visitAccuracy = 1000;
function visitFrom(position: Location.LocationObject | null): Visit {
  if (
    !position ||
    position.mocked ||
    !Number.isFinite(position.timestamp) ||
    Date.now() - position.timestamp > 60000 ||
    position.timestamp > Date.now() + 10000
  )
    throw new ScanError(8);
  const { latitude, longitude, accuracy } = position.coords;
  if (
    accuracy == null ||
    !Number.isFinite(accuracy) ||
    accuracy <= 0 ||
    accuracy > visitAccuracy
  )
    throw new ScanError(12);
  if (!usableFix({ latitude, longitude, accuracy }, position.timestamp))
    throw new ScanError(8);
  return {
    latitude,
    longitude,
    accuracy,
    timestamp: position.timestamp,
    mocked: false,
  };
}
async function readVisit(fresh: boolean): Promise<Visit> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const permission = fresh
      ? await Location.requestForegroundPermissionsAsync()
      : await Location.getForegroundPermissionsAsync();
    if (!permission.granted) throw new ScanError(11);
    if (!fresh) {
      const last = await Location.getLastKnownPositionAsync({
        maxAge: 25000,
        requiredAccuracy: visitAccuracy,
      }).catch(() => null);
      if (last) {
        try {
          return visitFrom(last);
        } catch {
          /* request an updated measurement below */
        }
      }
    }
    const current = await Promise.race([
      Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      }).catch(() => null),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), 12000);
      }),
    ]);
    if (current) return visitFrom(current);
    return visitFrom(
      await Location.getLastKnownPositionAsync({
        maxAge: 25000,
        requiredAccuracy: visitAccuracy,
      }),
    );
  } catch (error) {
    throw error instanceof ScanError ? error : new ScanError(8);
  } finally {
    clearTimeout(timer);
  }
}
export function locate() {
  return readVisit(false);
}
export function beginVisit() {
  return readVisit(true);
}

// Nearby search can tolerate approximate positions. It is never proof of a visit.
export async function searchPosition(
  signal: AbortSignal,
): Promise<SearchFix | "settings" | "unavailable"> {
  try {
    if (!(await Location.hasServicesEnabledAsync())) return "unavailable";
    if (signal.aborted) return "unavailable";
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted)
      return permission.canAskAgain ? "unavailable" : "settings";
    if (signal.aborted) return "unavailable";
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const fix = await Promise.race([
        (async () => {
          const last = await Location.getLastKnownPositionAsync({
            maxAge: 20000,
            requiredAccuracy: 50,
          });
          if (last || signal.aborted) return last;
          return Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.High,
          });
        })(),
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), 12000);
        }),
      ]);
      if (!fix || signal.aborted || fix.coords.accuracy == null)
        return "unavailable";
      const { latitude, longitude, accuracy } = fix.coords;
      const point = { latitude, longitude, accuracy };
      return usableFix(point, fix.timestamp) ? point : "unavailable";
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return "unavailable";
  }
}
