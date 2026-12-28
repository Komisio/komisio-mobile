import { searchPosition } from "@/lib/scan-visit";
import {
  distanceLabel,
  fetchScanLocations,
  nearestStores,
  filterNearby,
  type StoreDistance,
} from "@/lib/finds-nearby";
import { markWithdrawn } from "@/lib/scan-index";
import { useEffect, useState } from "react";
import { Linking, Alert, Text, Image, ActivityIndicator } from "react-native";
import { useI18n } from "@/lib/i18n";
import { formattingLocale } from "@/lib/locale";
import { findsCopy } from "@/lib/finds-copy";
import {
  searchStores,
  recentFinds,
  sharedFinds,
  withdrawFind,
  type FindStore,
  type CentralFind,
} from "@/lib/scan-api";
import { title } from "@/lib/scan";
import {
  Card,
  Button,
  Field,
  NavigationRow,
  ItemCard,
  Screen,
  uiStyles as ui,
} from "./ui";

function NearbyStores({ select }: { select: (s: FindStore) => void }) {
  const { locale } = useI18n();
  const t = findsCopy[locale];
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(8);
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<
    | "settings"
    | "unavailable"
    | "error"
    | { rows: StoreDistance[]; approximate: boolean }
  >();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let disposed = false;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      const position = await searchPosition(signal);
      if (disposed) return;
      if (typeof position === "string") {
        setState(position);
        return;
      }
      timeout = setTimeout(() => {
        if (!disposed) {
          controller.abort();
          setState("error");
        }
      }, 15000);
      const stores = await fetchScanLocations(signal);
      if (!signal.aborted)
        setState({
          rows: nearestStores(position, stores),
          approximate: position.accuracy > 100,
        });
    }
    load()
      .catch(() => {
        if (!disposed) setState("error");
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      disposed = true;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [revision]);
  if (!state) return <ActivityIndicator accessibilityLabel={t.nearby} />;
  const list = typeof state === "object" ? filterNearby(state.rows, query) : [];
  return (
    <>
      {typeof state === "string" ? (
        <>
          <Text style={ui.body}>
            {state === "error" ? t.error : t.noLocation}
          </Text>
          {state === "settings" ? (
            <Button
              variant="secondary"
              label={t.settings}
              onPress={() =>
                void Linking.openSettings().catch(() =>
                  Alert.alert(t.noLocation),
                )
              }
            />
          ) : null}
        </>
      ) : (
        <>
          <Text style={ui.note}>
            {state.approximate ? t.imprecise : t.distance}
          </Text>
          <Field
            label={t.hint}
            value={query}
            maxLength={80}
            clearButtonMode="always"
            onChangeText={(value) => {
              setQuery(value);
              setLimit(8);
            }}
          />
        </>
      )}
      <Button
        label={t.refreshPosition}
        variant="text"
        onPress={() => {
          setState(undefined);
          setLimit(8);
          setRevision((n) => n + 1);
        }}
      />
      {typeof state === "object" && !list.length ? (
        <Text style={ui.body}>{t.empty}</Text>
      ) : null}
      {list.slice(0, limit).map((s) => {
        const distance = distanceLabel(s.meters, formattingLocale(locale));
        return (
          <ItemCard
            key={s.id}
            label={[s.name, distance, s.address].join(", ")}
            onPress={() => select(s)}
            compact
          >
            <Text style={ui.rowTitle}>{s.name}</Text>
            <Text style={ui.label}>{distance}</Text>
            <Text style={ui.note}>{s.address}</Text>
          </ItemCard>
        );
      })}
      {list.length > limit ? (
        <Button
          label={t.moreStores}
          variant="secondary"
          onPress={() => setLimit((n) => n + 8)}
        />
      ) : null}
    </>
  );
}

export function DirectoryPicker({
  select,
}: {
  select: (s: FindStore) => void;
}) {
  const { locale } = useI18n();
  const t = findsCopy[locale];
  const [mode, setMode] = useState<"nearby" | "text" | null>(null);
  const open = mode === "text";
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{
    stores: FindStore[];
    more: boolean;
  } | null>();
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchStores(q, page, controller.signal)
        .then((data) => {
          if (!controller.signal.aborted) setResult(data);
        })
        .catch(() => {
          if (!controller.signal.aborted) setResult(null);
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, page, open]);
  function change(n: number) {
    setResult(undefined);
    setPage(n);
  }
  return (
    <Card>
      <Button
        label={t.nearby}
        expanded={mode === "nearby"}
        onPress={() => setMode(mode === "nearby" ? null : "nearby")}
      />
      <Button
        label={t.scan}
        variant="secondary"
        expanded={open}
        onPress={() => {
          setResult(undefined);
          setMode(open ? null : "text");
        }}
      />
      {mode ? (
        <>
          <Text style={ui.note}>{t.disclosure}</Text>
          <Text
            accessibilityRole="link"
            style={ui.note}
            onPress={() =>
              void Linking.openURL(
                "https://www.openstreetmap.org/copyright",
              ).catch(() => Alert.alert(t.error))
            }
          >
            © OpenStreetMap contributors · ODbL ↗
          </Text>
        </>
      ) : null}
      {mode === "nearby" ? <NearbyStores select={select} /> : null}
      {open ? (
        <>
          <Field
            label={t.hint}
            value={q}
            maxLength={80}
            onChangeText={(value) => {
              setQ(value);
              change(1);
            }}
          />
          {result === undefined ? (
            <ActivityIndicator />
          ) : !result ? (
            <Text style={ui.body}>{t.error}</Text>
          ) : result.stores.length ? (
            result.stores.map((s) => (
              <NavigationRow
                key={s.id}
                label={s.name + " · " + s.address}
                onPress={() => select(s)}
              />
            ))
          ) : (
            <Text style={ui.body}>{t.empty}</Text>
          )}
          {page > 1 ? (
            <Button
              label={t.previous}
              variant="text"
              onPress={() => change(page - 1)}
            />
          ) : null}
          {result?.more ? (
            <Button
              label={t.next}
              variant="text"
              onPress={() => change(page + 1)}
            />
          ) : null}
        </>
      ) : null}
    </Card>
  );
}

function FindCard({
  row,
  withdrawn,
  owner,
  store,
}: {
  row: CentralFind;
  withdrawn?: () => void;
  owner: string;
  store: string;
}) {
  const { locale } = useI18n();
  const t = findsCopy[locale];
  const [photo, setPhoto] = useState<string>();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const tag = formattingLocale(locale);
  async function unpublish() {
    setBusy(true);
    setError(false);
    try {
      await withdrawFind(owner, store, row.id);
      markWithdrawn(owner, store, row.id);
      withdrawn?.();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  async function toggle() {
    if (photo) {
      setPhoto(undefined);
      return;
    }
    setBusy(true);
    setError(false);
    try {
      const [result] = await recentFinds(owner, store, "", row.id);
      if (!result?.photo) throw Error();
      setPhoto(result.photo);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card>
      <Text style={ui.heading}>{title(row.item)}</Text>
      <Text style={ui.body}>
        {[
          row.item.color,
          row.item.size,
          row.item.material,
          row.item.price &&
            new Intl.NumberFormat(tag, {
              style: "currency",
              currency: row.currency,
            }).format(Number(row.item.price)),
        ]
          .filter(Boolean)
          .join(" · ")}
      </Text>
      <Text style={ui.note}>{new Date(row.at).toLocaleString(tag)}</Text>
      {photo ? (
        <Image
          source={{ uri: photo }}
          style={{ width: "100%", height: 305 }}
          resizeMode="contain"
          accessibilityLabel={title(row.item)}
        />
      ) : null}
      {error ? <Text style={ui.note}>{t.error}</Text> : null}
      <Button
        label={photo ? t.hide : t.show}
        variant="text"
        busy={busy}
        onPress={() => void toggle()}
      />
      {withdrawn ? (
        <Button
          variant="secondary"
          disabled={busy}
          label={t.withdraw}
          onPress={() =>
            Alert.alert(t.withdraw, t.confirmWithdrawal, [
              { text: t.cancel, style: "cancel" },
              {
                text: t.withdraw,
                style: "destructive",
                onPress: () => void unpublish(),
              },
            ])
          }
        />
      ) : null}
    </Card>
  );
}

export function RecentFinds({
  owner,
  store,
  back,
}: {
  owner: string;
  store: string;
  back: () => void;
}) {
  const { locale } = useI18n();
  const t = findsCopy[locale];
  const [shared, setShared] = useState(false);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [revision, setRevision] = useState(0);
  const [rows, setRows] = useState<CentralFind[] | null>();
  const [q, setQ] = useState("");
  useEffect(() => {
    let active = true;
    const timeout = setTimeout(() => {
      const pending = shared
        ? sharedFinds(owner, store, page)
        : recentFinds(owner, store, q).then((items) => ({
            rows: items,
            more: false,
          }));
      pending
        .then(({ rows: items, more }) => {
          if (active) {
            setRows(items);
            setMore(more);
          }
        })
        .catch(() => {
          if (active) setRows(null);
        });
    }, 300);
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [q, owner, store, shared, page, revision]);
  return (
    <Screen keyboardInsets>
      <Button label={"‹ " + t.local} variant="text" onPress={back} />
      <Text style={ui.title}>{shared ? t.shared : t.recent}</Text>
      <Button
        variant="secondary"
        label={shared ? t.recent : t.shared}
        onPress={() => {
          setRows(undefined);
          setMore(false);
          setPage(1);
          setShared(!shared);
        }}
      />
      <Text style={ui.note}>{t.disclosure}</Text>
      {!shared ? (
        <Field
          label={t.search}
          value={q}
          onChangeText={(v) => {
            setRows(undefined);
            setQ(v);
          }}
          maxLength={80}
        />
      ) : null}
      {rows === undefined ? (
        <ActivityIndicator />
      ) : rows === null ? (
        <Text style={ui.note}>{t.error}</Text>
      ) : rows.length ? (
        rows.map((r) => (
          <FindCard
            key={r.id}
            row={r}
            owner={owner}
            store={store}
            withdrawn={
              shared
                ? () => {
                    setRows(undefined);
                    setMore(false);
                    setPage(1);
                    setRevision((n) => n + 1);
                  }
                : undefined
            }
          />
        ))
      ) : (
        <Text style={ui.note}>{shared ? t.noShared : "—"}</Text>
      )}
      {shared && page > 1 ? (
        <Button
          label={t.previous}
          variant="text"
          onPress={() => {
            setRows(undefined);
            setMore(false);
            setPage((n) => n - 1);
          }}
        />
      ) : null}
      {shared && more ? (
        <Button
          label={t.next}
          variant="text"
          onPress={() => {
            setRows(undefined);
            setMore(false);
            setPage((n) => n + 1);
          }}
        />
      ) : null}
    </Screen>
  );
}
