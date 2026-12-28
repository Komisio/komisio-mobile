import { useCallback, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import { Text } from "react-native";
import { tool } from "@/lib/store-tools-api";
import type { Store } from "@/lib/store-tools";
import { useI18n } from "@/lib/i18n";
import { storeToolsCopy } from "@/lib/store-tools-copy";
import { Card, NavigationRow, uiStyles } from "./ui";

export function StoreToolsEntry({ owner }: { owner: string }) {
  const { locale } = useI18n();
  const [stores, setStores] = useState<Store[]>([]);
  useFocusEffect(
    useCallback(() => {
      if (process.env.EXPO_OS === "web") return;
      const controller = new AbortController();
      tool(owner, { action: "stores" }, controller.signal)
        .then((result) => {
          if (!controller.signal.aborted) setStores(result.stores);
        })
        .catch(() => {
          if (!controller.signal.aborted) setStores([]);
        });
      return () => {
        controller.abort();
        setStores([]);
      };
    }, [owner]),
  );
  if (!stores.length) return null;
  return (
    <Card>
      <Text style={uiStyles.heading} accessibilityRole="header">
        {storeToolsCopy[locale].tools}
      </Text>
      {stores.map((store) => (
        <NavigationRow
          key={store.id}
          label={store.name}
          onPress={() =>
            router.push({
              pathname: "/store-tools",
              params: { tenant: store.id },
            })
          }
        />
      ))}
    </Card>
  );
}
