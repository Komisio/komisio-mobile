import { StoreToolsEntry } from "./store-tools-entry";
import { ScanEntry } from "./scan-entry";
import { useState } from "react";
import { Image, type ImageSource } from "expo-image";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useI18n } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { pushCopy } from "@/lib/push-copy";
import {
  centralIdentityEmail,
  hasVerifiedEmail,
  profileSessionMethod,
} from "@/lib/identity-gates";
import { accountAuthCopy } from "@/lib/account-auth-copy";
import { accountDeletionCopy } from "@/lib/account-deletion-copy";
import { storeSellerCopy } from "@/lib/store-seller-copy";
import { LoginOptions } from "./login-options";
import { PrivacyLink } from "./privacy-link";
import {
  Button,
  Card,
  ItemCard,
  Message,
  NavigationRow,
  Screen,
  colors,
  uiStyles,
} from "./ui";

export function ProfileScreen() {
  const { d, locale } = useI18n();
  const { session, store, signOut, signInMethods } = useSession();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const storeAccount = Boolean(store && hasVerifiedEmail(session?.user));
  const identity = centralIdentityEmail(session?.user);
  const provider = session
    ? profileSessionMethod(session.user, signInMethods)
    : null;
  const signInLabel =
    provider === "email"
      ? d.profile.signedInEmail
      : provider
        ? d.profile.signedInVia.replace("{provider}", provider)
        : d.profile.signedIn;
  const logout = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await signOut();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen title={d.tabs.profile} bottomSafeArea={false}>
      {!session ? (
        <LoginOptions />
      ) : (
        <Card>
          <View style={styles.account}>
            <View style={styles.identity}>
              <SettingIcon source={require("../../assets/icons/profile.svg")} />
              <View style={styles.identityText}>
                <Text style={styles.signInLabel}>
                  {identity
                    ? signInLabel
                    : accountAuthCopy(locale).needsIdentity}
                </Text>
              </View>
            </View>
            <View style={styles.logout}>
              <Button
                label={d.account.logout}
                variant="text"
                busy={busy}
                onPress={() => void logout()}
              />
            </View>
          </View>
          {failed ? (
            <Message tone="error">{d.profile.logoutFailed}</Message>
          ) : null}
        </Card>
      )}
      {session && hasVerifiedEmail(session.user) ? (
        <StoreToolsEntry key={session.user.id} owner={session.user.id} />
      ) : null}
      <Card>
        {store ? (
          <>
            <Text style={styles.caption}>
              {storeSellerCopy[locale].selectedStore}
            </Text>
            <Text accessibilityRole="header" style={uiStyles.heading}>
              {store.name}
            </Text>
            <NavigationRow
              label={storeSellerCopy[locale].handInInfo}
              onPress={() => router.push("/store-info")}
            />
          </>
        ) : null}
        <Button
          variant="text"
          label={store ? storeSellerCopy[locale].chooseAnother : d.store.title}
          onPress={() => router.push("/home/stores")}
        />
      </Card>
      {session ? (
        <>
          <NavigationRow
            label={accountAuthCopy(locale).methods}
            onPress={() => router.push("/account-methods")}
          />
          <NavigationRow
            label={pushCopy[locale].title}
            onPress={() => router.push("/notifications")}
          />
        </>
      ) : null}
      <View style={styles.group}>
        <SettingRow
          label={d.language}
          value={d.languageName}
          icon={require("../../assets/icons/language.svg")}
          onPress={() => router.push("/language")}
        />
      </View>
      {storeAccount ? (
        <View style={styles.group}>
          <NavigationRow
            label={d.bank.title}
            onPress={() => router.push("/bank-account")}
          />
          <NavigationRow
            label={d.agreement.title}
            onPress={() => router.push("/agreement")}
          />
        </View>
      ) : null}
      {session && !busy ? (
        <ScanEntry
          key={session.user.id}
          owner={session.user.id}
          selected={store}
        />
      ) : null}
      <PrivacyLink />
      {session ? (
        <NavigationRow
          label={accountDeletionCopy(locale).title}
          onPress={() => router.push("/account-deletion")}
        />
      ) : null}
    </Screen>
  );
}

function SettingIcon({ source }: { source: ImageSource }) {
  return (
    <View
      style={styles.iconCircle}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Image
        source={source}
        style={styles.icon}
        accessible={false}
        tintColor={colors.brand}
      />
    </View>
  );
}

function SettingRow({
  label,
  value,
  icon,
  onPress,
}: {
  label: string;
  value: string;
  icon: ImageSource;
  onPress: () => void;
}) {
  return (
    <ItemCard compact label={`${label}: ${value}`} onPress={onPress}>
      <View style={styles.row}>
        <SettingIcon source={icon} />
        <View style={styles.value}>
          <Text style={styles.caption}>{label}</Text>
          <Text style={uiStyles.rowTitle}>{value}</Text>
        </View>
        <View
          style={styles.arrowCircle}
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Image
            source={require("../../assets/icons/arrow-right.svg")}
            style={styles.arrow}
            accessible={false}
          />
        </View>
      </View>
    </ItemCard>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  account: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
  },
  identity: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flexGrow: 1,
    flexBasis: 220,
  },
  identityText: { flex: 1, minWidth: 0, gap: 2 },
  logout: { marginLeft: "auto", maxWidth: "100%" },
  signInLabel: { fontSize: 15, lineHeight: 22, color: colors.text },
  caption: { fontSize: 13, lineHeight: 18, color: colors.muted },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  value: { flex: 1, minWidth: 0, gap: 2 },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.softAccent,
    alignItems: "center",
    justifyContent: "center",
  },
  icon: { width: 22, height: 22 },
  arrowCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.softAccent,
    alignItems: "center",
    justifyContent: "center",
  },
  arrow: { width: 16, height: 16 },
});
