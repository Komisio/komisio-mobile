import * as picker from "expo-image-picker";
import { File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

export class CameraDenied extends Error {}
function clearTemp(uri: string) {
  try {
    const file = new File(uri);
    if (
      file.uri.startsWith(Paths.cache.uri.replace(/\/$/, "") + "/") &&
      file.exists
    )
      file.delete();
  } catch {
    /* Only app-owned cache files are eligible for cleanup. */
  }
}
export async function pickQueryImage(camera: boolean, signal: AbortSignal) {
  if (camera && !(await picker.requestCameraPermissionsAsync()).granted)
    throw new CameraDenied();
  if (signal.aborted) return null;
  const launch = camera
    ? picker.launchCameraAsync
    : picker.launchImageLibraryAsync;
  const choice = await launch({
    mediaTypes: ["images"],
    quality: 1,
    exif: false,
    allowsMultipleSelection: false,
  });
  if (choice.canceled) return null;
  const { uri, width, height } = choice.assets[0];
  try {
    if (signal.aborted) return null;
    const context = ImageManipulator.manipulate(uri);
    try {
      if (Math.max(width, height) > 1080)
        context.resize(width >= height ? { width: 1080 } : { height: 1080 });
      const decoded = await context.renderAsync();
      try {
        const jpg = await decoded.saveAsync({
          format: SaveFormat.JPEG,
          compress: 0.82,
        });
        try {
          return await new File(jpg.uri).bytes();
        } finally {
          clearTemp(jpg.uri);
        }
      } finally {
        decoded.release();
      }
    } finally {
      context.release();
    }
  } finally {
    clearTemp(uri);
  }
}
