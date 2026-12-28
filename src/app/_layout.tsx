import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { I18nProvider, useI18n } from "@/lib/i18n";
import { SessionProvider, useSession } from "@/lib/session";
import { appearance, Button, Loading, Message, Screen } from "@/components/ui";
import { detailHeaderOptions } from "@/components/detail-navigation";
import { PushBridge } from "@/components/push-bridge";
import { hasVerifiedEmail } from "@/lib/identity-gates";

function Routes() {
  const { d } = useI18n();
  const { ready, authFailed, retryAuth, store, session, mfaRequired } =
    useSession();
  // No route opens until session and two-step state are known.
  if (authFailed)
    return (
      <Screen title="Komisio">
        <Message tone="error">{d.authFailed}</Message>
        <Button label={d.retry} onPress={retryAuth} />
      </Screen>
    );
  if (!ready) return <Loading />;
  const signedIn = Boolean(session) && !mfaRequired;
  const sellerRoutes =
    Boolean(store) && signedIn && hasVerifiedEmail(session?.user);
  const homeRoute = session && mfaRequired ? "/mfa" : "/home";
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="auth-callback" />
      <Stack.Protected guard={!mfaRequired} redirectTo={homeRoute}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="welcome" />
        <Stack.Screen name="store" />
        <Stack.Screen
          name="account-auth"
          options={({ navigation }) =>
            detailHeaderOptions("/home", d.close, navigation.canGoBack())
          }
        />
        <Stack.Screen
          name="login"
          options={({ navigation }) =>
            detailHeaderOptions("/home", d.close, navigation.canGoBack())
          }
        />
        <Stack.Screen
          name="language"
          options={({ navigation }) =>
            detailHeaderOptions(
              "/(tabs)/profile",
              d.profile.back,
              navigation.canGoBack(),
            )
          }
        />
      </Stack.Protected>
      <Stack.Protected guard={sellerRoutes} redirectTo={homeRoute}>
        <Stack.Screen
          name="catalogue/[tenant]/[item]"
          options={({ navigation }) =>
            detailHeaderOptions(
              "/(tabs)/items",
              d.items.back,
              navigation.canGoBack(),
            )
          }
        />
        <Stack.Screen
          name="my-items/[tenant]/[item]"
          options={({ navigation }) =>
            detailHeaderOptions(
              "/(tabs)/items",
              d.items.back,
              navigation.canGoBack(),
            )
          }
        />
        <Stack.Screen
          name="agreement"
          options={({ navigation }) =>
            detailHeaderOptions(
              "/(tabs)/profile",
              d.agreement.back,
              navigation.canGoBack(),
            )
          }
        />
        <Stack.Screen
          name="bank-account"
          options={({ navigation }) =>
            detailHeaderOptions(
              "/(tabs)/profile",
              d.bank.back,
              navigation.canGoBack(),
            )
          }
        />
      </Stack.Protected>

      <Stack.Protected
        guard={Boolean(store) && !mfaRequired}
        redirectTo={homeRoute}
      >
        <Stack.Screen
          name="store-info"
          options={({ navigation }) =>
            detailHeaderOptions(
              "/(tabs)/items",
              d.items.back,
              navigation.canGoBack(),
            )
          }
        />
      </Stack.Protected>
      <Stack.Protected
        guard={signedIn && hasVerifiedEmail(session?.user)}
        redirectTo={homeRoute}
      >
        <Stack.Screen
          name="store-tools"
          options={({ navigation }) =>
            detailHeaderOptions(
              "/(tabs)/profile",
              d.close,
              navigation.canGoBack(),
            )
          }
        />
      </Stack.Protected>
      <Stack.Protected guard={signedIn} redirectTo={homeRoute}>
        <Stack.Screen name="central-money" />
        <Stack.Screen name="external-item/[request]" />
        <Stack.Screen
          name="account-deletion"
          options={({ navigation }) =>
            detailHeaderOptions(
              "/(tabs)/profile",
              d.close,
              navigation.canGoBack(),
            )
          }
        />
        <Stack.Screen
          name="account-methods"
          options={({ navigation }) =>
            detailHeaderOptions(
              "/(tabs)/profile",
              d.close,
              navigation.canGoBack(),
            )
          }
        />
        <Stack.Screen
          name="notifications"
          options={({ navigation }) =>
            detailHeaderOptions(
              "/(tabs)/profile",
              d.close,
              navigation.canGoBack(),
            )
          }
        />
        <Stack.Screen name="external-onboarding/[offer]" />
        <Stack.Screen name="external-offer/[offer]" />
        <Stack.Screen name="external-items" />
        <Stack.Screen name="photo-sent" />
      </Stack.Protected>
      <Stack.Protected guard={!mfaRequired} redirectTo={homeRoute}>
        <Stack.Screen name="photo-draft" />
        <Stack.Screen name="photo-store" />
        <Stack.Screen name="photo-details" />
        <Stack.Screen name="photo-review" />
      </Stack.Protected>
      <Stack.Protected
        guard={Boolean(session) && mfaRequired}
        redirectTo={homeRoute}
      >
        <Stack.Screen name="mfa" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [loaded, error] = useFonts(appearance?.fonts ?? {});
  if (appearance && !loaded && !error) return null;
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <I18nProvider>
        <SessionProvider>
          <PushBridge />
          <Routes />
        </SessionProvider>
      </I18nProvider>
    </SafeAreaProvider>
  );
}
