import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import * as Crypto from "expo-crypto";
import { PendingDiscard } from "@/components/pending-discard";
import { readCentralRecipient } from "@/lib/external-stores";
import { supabase } from "@/lib/supabase";
import {
  Button,
  uiStyles,
  Field,
  Loading,
  Message,
  Screen,
} from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import { centralPayoutCopy } from "@/lib/central-payout-copy";
import { useSession } from "@/lib/session";
import { createScopedRead } from "@/lib/scoped-read";
import { bankCountryName } from "@/lib/bank-country-names";
import {
  bankEndpoint,
  bankWriter,
  readBank,
  readBankCountry,
} from "@/lib/bank-account-api";
import {
  localBankFields,
  localBankDetails,
  type LocalBankFields,
  type BankCommand,
  type BankDetails,
  type BankVersion,
} from "@/lib/bank-account";

export function BankAccount({
  user,
  tenant,
  seller,
  slug,
  inTab = false,
  embedded = false,
  onReturnToPayout,
}: {
  user: string;
  tenant: string;
  seller: string;
  slug?: string;
  inTab?: boolean;
  embedded?: boolean;
  onReturnToPayout?: () => void;
}) {
  const { d, locale } = useI18n(),
    t = d.bank;
  const { signOut, refreshAssurance } = useSession();
  const read = useMemo(
    () => createScopedRead((signal) => readBank(tenant, seller, signal)),
    [tenant, seller],
  );
  const writer = useMemo(
    () => bankWriter(user, tenant, seller),
    [user, tenant, seller],
  );
  const countryRead = useMemo(
    () =>
      createScopedRead(async (signal) => {
        if (slug) return readBankCountry(slug, signal);
        const central = await readCentralRecipient(supabase, "fulfillment");
        if (!central || central.id !== tenant) throw new Error("STORE_CHANGED");
        return central.country;
      }),
    [slug, tenant],
  );
  const country = useSyncExternalStore(
    countryRead.subscribe,
    countryRead.getState,
    countryRead.getState,
  );
  const bank = useSyncExternalStore(
    read.subscribe,
    read.getState,
    read.getState,
  );
  const change = useSyncExternalStore(
    writer.subscribe,
    writer.getState,
    writer.getState,
  );
  useFocusEffect(
    useCallback(() => {
      if (change.status === "success") onReturnToPayout?.();
    }, [change.status, onReturnToPayout]),
  );
  useFocusEffect(
    useCallback(() => {
      void read.refresh();
      void writer.load();
      void countryRead.refresh();
      return () => {
        read.cancel();
        countryRead.cancel();
      };
    }, [read, writer, countryRead]),
  );
  const refresh = () => {
    void read.refresh();
    void writer.load();
    void countryRead.refresh();
  };
  const content = (
    <>
      {onReturnToPayout ? (
        <Button
          label={d.close}
          variant="text"
          disabled={change.status === "busy"}
          onPress={onReturnToPayout}
        />
      ) : null}
      {!bankEndpoint ? <Message>{t.notConfigured}</Message> : null}
      {change.status === "idle" || change.status === "busy" ? (
        <Loading />
      ) : null}
      {change.status === "pending" || change.status === "cleanup" ? (
        <>
          <Message>
            {change.status === "pending"
              ? t.pending
              : change.code === "success"
                ? t.cleanupSuccess
                : change.code === "rejected"
                  ? t.rejected
                  : t.cleanupConflict}
          </Message>
          {change.command ? (
            <View style={styles.card}>
              <Text style={styles.heading} accessibilityRole="header">
                {t.pendingTitle}
              </Text>
              <BankSummary details={change.command.details} />
            </View>
          ) : null}
          {change.code === "AUTH_REQUIRED" ? (
            <>
              <Message tone="error">{t.auth}</Message>
              <Button label={d.account.logout} onPress={() => void signOut()} />
            </>
          ) : null}
          {change.code === "MFA_REQUIRED" ? (
            <>
              <Message tone="error">{t.mfa}</Message>
              <Button
                label={t.verify}
                onPress={() => void refreshAssurance()}
              />
            </>
          ) : null}
          {change.code === "PASSWORD_UPDATE_REQUIRED" ? (
            <>
              <Message tone="error">{t.recovery}</Message>
              <Button label={d.account.logout} onPress={() => void signOut()} />
            </>
          ) : null}
          <Button
            label={change.status === "cleanup" ? t.finish : t.retrySame}
            disabled={!bankEndpoint && change.status === "pending"}
            onPress={() => void writer.retry()}
          />
          {change.status === "pending" && change.command ? (
            <PendingDiscard
              key={change.command.requestId}
              onDiscard={() => void writer.discard()}
            />
          ) : null}
        </>
      ) : null}
      {change.status === "blocked" ? (
        <>
          <Message tone="error">
            {change.code === "BUSY"
              ? t.busy
              : change.code === "UNSUPPORTED"
                ? t.unsupported
                : t.storage}
          </Message>
          <Button label={d.retry} onPress={() => void writer.load()} />
        </>
      ) : null}
      {change.status === "success" || change.status === "conflict" ? (
        <>
          <Message>{change.status === "success" ? t.saved : t.changed}</Message>
          <Button label={t.refresh} onPress={refresh} />
        </>
      ) : null}
      {change.status === "rejected" || change.status === "discarded" ? (
        <>
          <Message>
            {change.status === "rejected" ? t.rejected : t.discarded}
          </Message>
          <Button label={t.refresh} onPress={refresh} />
        </>
      ) : null}
      {bank.status === "idle" || bank.status === "loading" ? (
        <Loading />
      ) : bank.status === "failed" ? (
        <>
          <Message tone="error">
            {bank.failure === "denied" ? t.denied : t.failed}
          </Message>
          <Button label={d.retry} onPress={() => void read.refresh()} />
          {bank.failure === "denied" && slug ? (
            <Button
              label={d.login.changeStore}
              onPress={() => {
                router.push("/home/stores");
              }}
            />
          ) : null}
        </>
      ) : change.status === "ready" &&
        (country.status === "idle" || country.status === "loading") ? (
        <Loading />
      ) : change.status === "ready" &&
        (country.status !== "ready" || !country.data) ? (
        <>
          {bank.data ? <BankSummary details={bank.data.details} /> : null}
          <Message tone="error">
            {country.status === "failed" ? t.countryFailed : t.countryMissing}
          </Message>
          <Button label={d.retry} onPress={() => void countryRead.refresh()} />
        </>
      ) : change.status === "ready" && country.data ? (
        <BankForm
          key={`${bank.data?.id ?? "new"}:${country.data}`}
          current={bank.data}
          country={country.data}
          enabled={Boolean(bankEndpoint)}
          onSave={(details) => {
            const command: BankCommand = {
              action: "saveBank",
              tenantId: tenant,
              sellerId: seller,
              requestId: Crypto.randomUUID(),
              expected: bank.data?.id ?? null,
              details,
            };
            void writer.submit(command);
          }}
        />
      ) : null}
    </>
  );
  return embedded ? (
    <View style={uiStyles.card}>
      <Text style={uiStyles.heading}>{t.title}</Text>
      {content}
    </View>
  ) : (
    <Screen
      topSafeArea={inTab}
      bottomSafeArea={!inTab}
      title={t.title}
      intro={onReturnToPayout ? centralPayoutCopy[locale].bankFirst : t.intro}
    >
      {content}
    </Screen>
  );
}

function BankSummary({ details }: { details: BankDetails }) {
  const { d, locale } = useI18n(),
    t = d.bank;
  return (
    <>
      <Text style={styles.text}>
        {t.holder}: {details.holder}
      </Text>
      <Text style={styles.text}>
        {t.country}: {bankCountryName(details.country, locale)}
      </Text>
      <Text style={styles.text}>
        {details.kind === "iban" ? t.iban : t.local}: {details.account}
      </Text>
      {details.routing ? (
        <Text style={styles.text}>
          {t.routing}: {details.routing}
        </Text>
      ) : null}
    </>
  );
}

function BankForm({
  current,
  country,
  enabled,
  onSave,
}: {
  current: BankVersion | null;
  country: string;
  enabled: boolean;
  onSave: (details: BankDetails) => void;
}) {
  const { d, locale } = useI18n(),
    t = d.bank;
  const [details, setDetails] = useState(() =>
    localBankFields(current, country),
  );
  const replacing =
    current &&
    (current.details.kind !== "local" || current.details.country !== country);
  const [invalid, setInvalid] = useState<"fields" | "iban" | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  function update(patch: Partial<LocalBankFields>) {
    setDetails({ ...details, ...patch });
    setInvalid(null);
  }
  return (
    <>
      {!current ? <Message>{t.missing}</Message> : null}
      {replacing ? (
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>
            {t.currentAccount}
          </Text>
          <BankSummary details={current.details} />
          <Message>{t.replaceLocal}</Message>
        </View>
      ) : null}
      <Text style={styles.text}>
        {t.country}: {bankCountryName(country, locale)}
      </Text>
      <Field
        label={t.holder}
        autoCorrect={false}
        value={details.holder}
        onChangeText={(holder) => update({ holder })}
        maxLength={160}
        editable={enabled}
        autoComplete="off"
      />
      <Field
        label={t.routing}
        value={details.routing}
        onChangeText={(routing) => update({ routing })}
        maxLength={100}
        editable={enabled}
        autoCorrect={false}
        autoComplete="off"
      />
      <Field
        label={t.localAccount}
        value={details.account}
        onChangeText={(account) => update({ account })}
        maxLength={100}
        editable={enabled}
        autoCorrect={false}
        autoCapitalize="characters"
        autoComplete="off"
      />
      {invalid !== "iban" ? <Message>{t.ibanViaStore}</Message> : null}
      {invalid ? (
        <Message tone="error">
          {invalid === "iban" ? t.ibanViaStore : t.invalid}
        </Message>
      ) : null}
      {saveFailed ? <Message tone="error">{t.storage}</Message> : null}
      <Button
        label={t.save}
        disabled={!enabled}
        onPress={() => {
          let normalized: BankDetails;
          try {
            normalized = localBankDetails(details, country);
          } catch (error) {
            setInvalid(
              error instanceof Error && error.message === "IBAN_VIA_STORE"
                ? "iban"
                : "fields",
            );
            return;
          }
          try {
            setSaveFailed(false);
            onSave(normalized);
          } catch {
            setSaveFailed(true);
          }
        }}
      />
    </>
  );
}
const styles = StyleSheet.create({
  card: uiStyles.card,
  heading: uiStyles.heading,
  text: uiStyles.body,
});
