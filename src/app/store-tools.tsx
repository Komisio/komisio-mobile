import { useCallback, useState } from "react";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useSession } from "@/lib/session";
import { useI18n } from "@/lib/i18n";
import { tool } from "@/lib/store-tools-api";
import { AccessLost, type OpenStore } from "@/lib/store-tools";
import { storeToolsCopy } from "@/lib/store-tools-copy";
import { Button, Loading, Message, Screen } from "@/components/ui";
import { StoreTools } from "@/components/store-tools";

export default function ToolsRoute() {
  const [attempt, retry] = useState(0);
  const { session, mfaRequired } = useSession();
  const { tenant } = useLocalSearchParams<{ tenant?: string }>();
  if (!session || mfaRequired || typeof tenant !== "string") return null;
  return (
    <VerifiedTools
      key={session.user.id + ":" + tenant + ":" + attempt}
      retry={() => retry((n) => n + 1)}
      owner={session.user.id}
      tenant={tenant}
    />
  );
}
function VerifiedTools({
  owner,
  tenant,
  retry,
}: {
  owner: string;
  tenant: string;
  retry: () => void;
}) {
  const { locale } = useI18n();
  const d = storeToolsCopy[locale];
  const [access, set] = useState<OpenStore | "loading" | "error" | "denied">(
    "loading",
  );
  useFocusEffect(
    useCallback(() => {
      const controller = new AbortController();
      set("loading");
      tool(owner, { action: "open", tenantId: tenant }, controller.signal)
        .then((result) => {
          if (!controller.signal.aborted) set(result);
        })
        .catch((e) => {
          if (!controller.signal.aborted)
            set(e instanceof AccessLost ? "denied" : "error");
        });
      return () => {
        controller.abort();
        set("loading");
      };
    }, [owner, tenant]),
  );
  if (access === "loading") return <Loading />;
  if (typeof access === "string")
    return (
      <Screen title={d.tools}>
        <Message tone="error">
          {access === "denied" ? d.denied : d.i.error}
        </Message>
        <Button label={d.retry} onPress={retry} />
      </Screen>
    );
  return (
    <StoreTools owner={owner} store={access} onDenied={() => set("denied")} />
  );
}
