import test from "node:test";
import assert from "node:assert/strict";
import { compilePreview } from "./helpers/compile-preview.ts";
const first = "10000000-0000-4000-8000-000000000001";

test("Money returns home without a store and the selected store's seller otherwise", () => {
  let store: { id: string } | null = null;
  const { default: MoneyTab } = compilePreview("app/(tabs)/money.tsx", {
    "@/lib/session": {
      useSession: () => ({
        store,
        session: { user: { id: first } },
        account: { tenantId: "shop", sellerId: "shop-seller" },
      }),
    },
    "@/lib/i18n": { useI18n: () => ({ d: { payouts: { title: "Pengar" } } }) },
    "@/components/seller-gate": { SellerGate: "Gate" },
    "@/components/seller-payouts": { SellerPayouts: "ShopPayouts" },
    "expo-router": { Redirect: "Redirect" },
  });
  assert.equal(MoneyTab().props.href, "/home");
  store = { id: "shop" };
  const route = MoneyTab();
  assert.equal(route.type, "Gate");
  assert.equal(route.props.children.type, "ShopPayouts");
  assert.equal(route.props.children.props.seller, "shop-seller");
});
