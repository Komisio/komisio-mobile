import { useI18n } from "@/lib/i18n";
import { SellerGate } from "@/components/seller-gate";
import { SellerItems } from "@/components/seller-items";
import { useSession } from "@/lib/session";
import { hasVerifiedEmail } from "@/lib/identity-gates";
import ChooseStore from "@/components/store-picker-screen";
import { StoreIntroduction } from "@/components/store-introduction";

export default function ItemsTab() {
  const { d } = useI18n();
  const { account, session, store } = useSession();
  if (!store) return <ChooseStore inTab />;
  if (!session || !hasVerifiedEmail(session.user)) return <StoreIntroduction />;
  return (
    <SellerGate
      bottomSafeArea={false}
      title={d.tabs.items}
      missing={<StoreIntroduction />}
    >
      {account &&
        account !== "failed" &&
        session &&
        store &&
        account.tenantId === store.id && (
          <SellerItems
            key={`${session.user.id}:${account.tenantId}:${account.sellerId}`}
            tenant={account.tenantId}
            seller={account.sellerId}
          />
        )}
    </SellerGate>
  );
}
