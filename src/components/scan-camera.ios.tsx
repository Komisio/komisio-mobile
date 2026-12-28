import { useEffect, useRef, useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import { File } from "expo-file-system";
import { Button, Screen, colors, uiStyles as ui } from "./ui";

export function Capture({
  shop,
  counter,
  active,
  count,
  exit,
  save,
}: {
  shop: string;
  counter: string;
  active: boolean;
  count: number;
  exit: () => void;
  save: (uri: string, at: number, seconds: number) => void;
}) {
  const [permission, request] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const lock = useRef(false);
  const alive = useRef(true);
  const [ready, setReady] = useState(false);
  const [recording, setRecording] = useState(false);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"picture" | "video">("picture");
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!active && lock.current) camera.current?.stopRecording();
  }, [active]);
  if (!permission?.granted)
    return (
      <Screen title="Kamera för skanning">
        <Text style={ui.body}>
          Ge Komisio tillgång till kameran för att filma en vara åt gången utan
          ljud. Upp till tre stillbilder per vara analyseras av OpenAI.
        </Text>
        <Button
          label={
            permission?.canAskAgain ? "Tillåt kamera" : "Öppna inställningar"
          }
          disabled={!permission}
          onPress={() => {
            if (permission?.canAskAgain) void request();
            else void Linking.openSettings();
          }}
        />
        <Button label="Tillbaka" onPress={exit} variant="text" />
      </Screen>
    );
  async function start() {
    if (lock.current || !active || !ready || !camera.current) return;
    lock.current = true;
    const at = Date.now();
    setDuration(0);
    setRecording(true);
    setError("");
    try {
      const clip = await camera.current.recordAsync({
        maxDuration: 10,
        progressUpdateInterval: 0.2,
      });
      if (!clip?.uri) throw Error();
      try {
        if (!alive.current) {
          new File(clip.uri).delete();
          return;
        }
        save(clip.uri, at, Math.min(10, (Date.now() - at) / 1000));
      } catch (e) {
        new File(clip.uri).delete();
        throw e;
      }
      void Haptics.notificationAsync(
        Haptics.NotificationFeedbackType.Success,
      ).catch(() => {});
    } catch {
      setError(
        "Klippet sparades inte. Försök igen och kontrollera ledigt utrymme.",
      );
    } finally {
      lock.current = false;
      setRecording(false);
    }
  }
  return (
    <SafeAreaView style={s.list}>
      <View style={s.top}>
        <Text numberOfLines={1} style={[ui.rowTitle, { flex: 1 }]}>
          {shop}
        </Text>
        <Button
          label="Visa index"
          onPress={exit}
          disabled={recording}
          variant="text"
        />
      </View>
      <View style={s.preview}>
        <CameraView
          ref={camera}
          style={StyleSheet.absoluteFill}
          facing="back"
          mute
          mode={mode}
          videoQuality="1080p"
          onCameraReady={() => {
            setMode("video");
            setReady(true);
          }}
          onMountError={() => {
            setReady(false);
            setError("Kameran kunde inte starta. Öppna skannern igen.");
          }}
          onRecordingProgress={(e) => setDuration(Math.min(e.duration, 10))}
        />
        <View style={s.badge}>
          <Text style={s.white}>
            {recording
              ? "●  " + Math.ceil(10 - duration) + " s kvar"
              : "Paus · spelar inte in"}
          </Text>
        </View>
        <View style={s.hint}>
          <Text style={s.white}>
            {!recording
              ? "Visa hela varan"
              : duration < 3.4
                ? "Håll varan stilla"
                : duration < 6.8
                  ? "Visa märke och storlek"
                  : "Visa pris eller en detalj"}
          </Text>
        </View>
      </View>
      <View style={s.track}>
        <View
          style={{
            width: recording ? `${duration * 10}%` : "0%",
            height: 6,
            backgroundColor: colors.brand,
          }}
        />
      </View>
      <Text style={ui.heading}>{count} skannade</Text>
      <Text style={ui.note}>{counter}</Text>
      {error ? (
        <Text accessibilityRole="alert" style={{ color: colors.danger }}>
          {error}
        </Text>
      ) : null}
      {recording ? (
        <Button
          label="Avsluta tidigare"
          variant="secondary"
          disabled={duration < 0.5}
          onPress={() => camera.current?.stopRecording()}
        />
      ) : (
        <Button
          label={
            ready
              ? count
                ? "Starta nästa"
                : "Starta första"
              : "Startar kameran …"
          }
          disabled={!active || !ready}
          onPress={() => void start()}
        />
      )}
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  list: {
    flex: 1,
    paddingHorizontal: 18,
    paddingVertical: 12,
    gap: 12,
    backgroundColor: colors.background,
  },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    minHeight: 44,
  },
  preview: {
    flex: 1,
    borderRadius: 24,
    overflow: "hidden",
    backgroundColor: colors.brand,
    justifyContent: "space-between",
    padding: 16,
  },
  badge: {
    backgroundColor: "#102b24dc",
    alignSelf: "flex-start",
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 22,
  },
  hint: {
    alignSelf: "center",
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "#102b24dc",
  },
  white: {
    color: "white",
    fontSize: 16,
    fontWeight: "600",
    textAlign: "center",
  },
  track: {
    height: 6,
    borderRadius: 3,
    overflow: "hidden",
    backgroundColor: colors.line,
  },
});
