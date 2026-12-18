import { Text, View } from "react-native";
import { router } from "expo-router";
import { useI18n } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { storeSellerCopy } from "@/lib/store-seller-copy";
import { InfoIcon } from "./brand";
import { StoreInformation } from "./store-information";
import { Button, ItemCard, uiStyles } from "./ui";

export function ItemListContextPicker({
  showAddress = false,
}: { showAddress?: boolean } = {}) {
  const { d, locale } = useI18n();
  const { store } = useSession();
  return (
    <View style={{ gap: 4 }}>
      {store ? (
        <ItemCard
          compact
          label={`${storeSellerCopy[locale].handInInfo} · ${store.name}`}
          onPress={() => router.push("/store-info")}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <InfoIcon />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={uiStyles.rowTitle}>
                {storeSellerCopy[locale].handInInfo}
              </Text>
              {showAddress ? (
                <StoreInformation store={store} addressOnly />
              ) : null}
            </View>
          </View>
        </ItemCard>
      ) : null}
      <Button
        label={store ? storeSellerCopy[locale].chooseAnother : d.store.title}
        variant="text"
        onPress={() => router.push("/home/stores")}
      />
    </View>
  );
}
