import { Image } from "expo-image";
import { router } from "expo-router";
import { StyleSheet, Text } from "react-native";
import { useI18n } from "@/lib/i18n";
import { homeCopy } from "@/lib/home-copy";
import { accountAuthCopy } from "@/lib/account-auth-copy";
import { useSession } from "@/lib/session";
import { appearance, Button, colors, ItemCard, Screen, uiStyles } from "./ui";

export function HomeScreen() {
  const { locale } = useI18n();
  const { store, lastStore, chooseStore, session } = useSession();
  const destinationStore = store ?? lastStore;
  const t = homeCopy(locale);
  return (
    <Screen brand bottomSafeArea={false}>
      <Image
        source={
          appearance?.welcome ?? require("../../assets/photos/home-dress.png")
        }
        accessible={appearance ? false : undefined}
        accessibilityLabel={appearance ? undefined : t.photoAlt}
        style={appearance ? styles.artwork : styles.hero}
        contentFit={appearance ? "contain" : "cover"}
        contentPosition={appearance ? "center" : { top: "30%", left: "50%" }}
      />
      <Text
        accessibilityRole="header"
        style={[uiStyles.title, appearance && styles.headline]}
      >
        {t.title}
      </Text>
      <ItemCard
        label={
          destinationStore ? `${t.store} · ${destinationStore.name}` : t.store
        }
        tone="soft"
        trailing={
          appearance ? (
            <Text accessible={false} aria-hidden style={styles.arrow}>
              →
            </Text>
          ) : undefined
        }
        onPress={() => {
          if (!destinationStore) return router.push("/home/stores");
          if (!store) chooseStore(destinationStore);
          router.navigate("/(tabs)/items");
        }}
      >
        <Text style={uiStyles.heading}>{t.store}</Text>
        <Text style={uiStyles.note}>
          {destinationStore?.name ?? t.storeHint}
        </Text>
      </ItemCard>
      {!session ? (
        <Button
          label={accountAuthCopy(locale).link}
          variant="text"
          onPress={() => router.push("/account-auth")}
        />
      ) : null}
    </Screen>
  );
}
const styles = StyleSheet.create({
  headline: { maxWidth: 306 },
  arrow: {
    fontFamily: "OperatorSemibold",
    color: colors.brand,
    fontSize: 24,
    lineHeight: 34,
    alignSelf: "center",
  },
  artwork: {
    width: "100%",
    aspectRatio: 1.45,
    maxHeight: 300,
    borderRadius: 7,
    backgroundColor: colors.softAccent,
  },
  hero: { width: "100%", aspectRatio: 1.65, borderRadius: 20 },
});
