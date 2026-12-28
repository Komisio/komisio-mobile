import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Image } from "expo-image";
import { useI18n } from "@/lib/i18n";
import { formattingLocale } from "@/lib/locale";
import { storeToolsCopy, type ToolsCopy } from "@/lib/store-tools-copy";
import { tool } from "@/lib/store-tools-api";
import { CameraDenied, pickQueryImage } from "@/lib/store-tool-photo";
import {
  AccessLost,
  validQuery,
  outlook,
  runIndex,
  type IndexPage,
  type Results,
  type SearchMode,
  type OpenStore,
  type PhotoMatch,
  type Snapshot,
} from "@/lib/store-tools";
import {
  Button,
  Card,
  Field,
  FilterChip,
  Message,
  Screen,
  uiStyles as ui,
  colors,
} from "./ui";

type Props = { owner: string; store: OpenStore; onDenied: () => void };
type PanelProps = Props & { d: ToolsCopy };
type Tab = "find" | "visual" | "stock";
export function StoreTools(props: Props) {
  const { locale } = useI18n();
  const d = storeToolsCopy[locale];
  const [tab, select] = useState<Tab>("find");
  return (
    <Screen title={props.store.name} keyboardInsets>
      <View style={styles.tabs}>
        {(["find", "visual", "stock"] as const)
          .filter((key) => key !== "visual" || props.store.images)
          .map((key) => (
            <FilterChip
              key={key}
              label={key === "stock" ? d.i.title : d[key]}
              selected={tab === key}
              onPress={() => {
                Keyboard.dismiss();
                select(key);
              }}
            />
          ))}
      </View>
      {tab === "find" ? (
        <Find {...props} d={d} />
      ) : tab === "visual" ? (
        <Pictures {...props} d={d} />
      ) : (
        <Forecast {...props} d={d} />
      )}
    </Screen>
  );
}

// A new store, tab, or session unmounts the panel and cancels outstanding work.
function useJob(onDenied: () => void) {
  const current = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState<"camera" | "failed" | null>(null);
  useEffect(
    () => () => {
      current.current?.abort();
      current.current = null;
    },
    [],
  );
  function cancel() {
    current.current?.abort();
    current.current = null;
    setBusy("");
    setError(null);
  }
  async function run(
    name: string,
    work: (signal: AbortSignal) => Promise<void>,
  ) {
    if (current.current) return;
    const c = new AbortController();
    current.current = c;
    setBusy(name);
    setError(null);
    try {
      await work(c.signal);
    } catch (e) {
      if (!c.signal.aborted) {
        if (e instanceof AccessLost) onDenied();
        else setError(e instanceof CameraDenied ? "camera" : "failed");
      }
    } finally {
      if (current.current === c) {
        setBusy("");
        current.current = null;
      }
    }
  }
  return { busy, error, run, cancel };
}
function Find({ owner, store, d, onDenied }: PanelProps) {
  const [query, edit] = useState("");
  const [result, show] = useState<Results | null>(null);
  const job = useJob(onDenied);
  const valid = validQuery(query);
  function search(mode: SearchMode) {
    if (!valid || job.busy) return;
    Keyboard.dismiss();
    show(null);
    void job.run(mode, async (signal) => {
      const data = await tool(
        owner,
        { tenantId: store.id, action: "search", query: query.trim(), mode },
        signal,
      );
      if (!signal.aborted) show(data);
    });
  }
  const q = d.q;
  return (
    <>
      <Card>
        <Text accessibilityRole="header" style={ui.heading}>
          {q.title}
        </Text>
        <Field
          label={q.query}
          value={query}
          maxLength={512}
          returnKeyType="search"
          autoCorrect={false}
          onSubmitEditing={() => search("hybrid")}
          onChangeText={(value) => {
            job.cancel();
            edit(value);
            show(null);
          }}
        />
        {query && !valid ? <Text style={ui.note}>{d.invalid}</Text> : null}
        <Text style={ui.note}>{q.hint}</Text>
        <Button
          label={q.search}
          disabled={!valid || !!job.busy}
          busy={job.busy === "hybrid"}
          onPress={() => search("hybrid")}
        />
        <View style={styles.tabs}>
          <View style={styles.action}>
            <Button
              label={q.text}
              variant="text"
              disabled={!valid || !!job.busy}
              busy={job.busy === "text"}
              onPress={() => search("text")}
            />
          </View>
          <View style={styles.action}>
            <Button
              label={q.guide}
              variant="secondary"
              disabled={!valid || !!job.busy}
              busy={job.busy === "guide"}
              onPress={() => search("guide")}
            />
          </View>
        </View>
        <Text style={ui.note}>
          {q.priceNote} {q.period}
        </Text>
        {job.error ? <Message tone="error">{q.error}</Message> : null}
      </Card>
      {result ? <Evidence data={result} d={d} /> : null}
    </>
  );
}
function Evidence({ data, d }: { data: Results; d: ToolsCopy }) {
  const { locale } = useI18n();
  const lang = formattingLocale(locale);
  const money = new Intl.NumberFormat(lang, {
    style: "currency",
    currency: data.currency,
  });
  const price = (n: number) => money.format(n / 100);
  const q = d.q,
    g = data.guide;
  return (
    <>
      {g && "ore" in g ? (
        <View style={styles.banner}>
          <Text style={styles.light}>
            {g.basis === "selected" ? q.selected : q.typical}
          </Text>
          <Text selectable style={styles.price}>
            {price(g.ore)}
          </Text>
          <Text style={styles.light}>
            {price(g.low)} – {price(g.high)} · {q.evidence} ({g.sources.length})
          </Text>
        </View>
      ) : g ? (
        <Message>
          {g.basis === "abstain" ? q.abstain : q.insufficientSales}
        </Message>
      ) : null}
      <Text accessibilityLiveRegion="polite" style={ui.label}>
        {q[data.mode]} · {data.matches.length}
      </Text>
      {!data.matches.length ? <Message>{q.empty}</Message> : null}
      {data.matches.map((m) => (
        <Card key={m.id}>
          <Text selectable style={ui.rowTitle}>
            {m.title}
          </Text>
          <Text selectable style={ui.note}>
            I-{m.id.slice(0, 8).toUpperCase()}
          </Text>
          <Text style={ui.label}>
            {q[m.state]}
            {m.soldDate
              ? " · " +
                new Date(m.soldDate + "T12:00:00Z").toLocaleDateString(lang, {
                  timeZone: "UTC",
                })
              : ""}
          </Text>
          <View style={styles.tabs}>
            {m.acceptedOre !== null ? (
              <Metric label={q.accepted} value={price(m.acceptedOre)} />
            ) : null}
            {m.soldOre !== null ? (
              <Metric label={q.final} value={price(m.soldOre)} />
            ) : null}
            {m.days !== null ? <Metric label={q.days} value={m.days} /> : null}
          </View>
          {g && "sources" in g && g.sources.includes(m.id) ? (
            <Text style={styles.badge}>{q.evidence}</Text>
          ) : null}
        </Card>
      ))}
    </>
  );
}
function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <View style={styles.metric}>
      <Text style={ui.note}>{label}</Text>
      <Text selectable style={ui.rowTitle}>
        {value}
      </Text>
    </View>
  );
}

function Pictures({ owner, store, d, onDenied }: PanelProps) {
  const { locale } = useI18n();
  const [matches, setMatches] = useState<PhotoMatch[] | null>(null);
  const [progress, setProgress] = useState<IndexPage | null>(null);
  const job = useJob(onDenied);
  const disabled = !!job.busy;
  const i = d.i;
  function search(camera: boolean) {
    void job.run(camera ? "camera" : "library", async (signal) => {
      const bytes = await pickQueryImage(camera, signal);
      if (!bytes || signal.aborted) return;
      setMatches(null);
      const data = await tool(
        owner,
        { action: "image", tenantId: store.id, bytes },
        signal,
      );
      if (!signal.aborted) setMatches(data.matches);
    });
  }
  function index() {
    setProgress(null);
    void job.run("index", (signal) =>
      runIndex(
        (after) =>
          tool(owner, { action: "index", tenantId: store.id, after }, signal),
        setProgress,
        signal,
      ),
    );
  }
  return (
    <>
      <Card>
        <Text accessibilityRole="header" style={ui.heading}>
          {i.images}
        </Text>
        <Text style={ui.note}>{i.hint}</Text>
        <Button
          label={d.camera}
          disabled={disabled}
          busy={job.busy === "camera"}
          onPress={() => search(true)}
        />
        <Button
          label={d.library}
          variant="secondary"
          disabled={disabled}
          busy={job.busy === "library"}
          onPress={() => search(false)}
        />
        {job.error ? (
          <Message tone="error">
            {job.error === "camera" ? d.permission : i.error}
          </Message>
        ) : null}
      </Card>
      {matches?.length ? (
        <>
          <Text style={ui.note}>{i.review}</Text>
          {matches.map((m) => (
            <Card key={m.id}>
              {m.preview ? (
                <Image
                  cachePolicy="none"
                  style={styles.image}
                  contentFit="contain"
                  source={{ uri: "data:image/jpeg;base64," + m.preview }}
                />
              ) : null}
              <Text style={ui.rowTitle} selectable>
                {m.title || d.unknown}
              </Text>
              <Text selectable style={ui.label}>
                I-{m.id.slice(0, 8).toUpperCase()}
                {m.price
                  ? " · " +
                    new Intl.NumberFormat(formattingLocale(locale), {
                      style: "currency",
                      currency: m.price.currency,
                    }).format(m.price.ore / 100)
                  : ""}
              </Text>
            </Card>
          ))}
        </>
      ) : matches ? (
        <Message>{i.none}</Message>
      ) : null}
      <Card>
        {job.busy === "index" ? (
          <Button label={i.stop} variant="secondary" onPress={job.cancel} />
        ) : (
          <Button
            label={i.index}
            variant="secondary"
            disabled={disabled}
            onPress={index}
          />
        )}
        {progress ? (
          <Text accessibilityLiveRegion="polite" style={ui.note}>
            {i.indexed} · {progress.indexed} {i.skipped} · {progress.skipped}
          </Text>
        ) : null}
      </Card>
    </>
  );
}
function Forecast({ owner, store, d, onDenied }: PanelProps) {
  const { locale } = useI18n();
  const [data, setData] = useState<Snapshot | null>(null);
  const [attempt, retry] = useState(0);
  const [error, fail] = useState(false);
  const denied = useRef(onDenied);
  useEffect(() => {
    denied.current = onDenied;
  }, [onDenied]);
  useEffect(() => {
    const c = new AbortController();
    tool(owner, { action: "snapshot", tenantId: store.id }, c.signal)
      .then((result) => {
        if (!c.signal.aborted) setData(result);
      })
      .catch((e) => {
        if (c.signal.aborted) return;
        if (e instanceof AccessLost) denied.current();
        else fail(true);
      });
    return () => c.abort();
  }, [attempt, owner, store.id]);
  const i = d.i;
  if (error)
    return (
      <Card>
        <Message tone="error">{i.error}</Message>
        <Button
          label={d.retry}
          onPress={() => {
            fail(false);
            retry((n) => n + 1);
          }}
        />
      </Card>
    );
  if (!data)
    return (
      <ActivityIndicator accessibilityLabel={i.title} color={colors.brand} />
    );
  const percent = new Intl.NumberFormat(formattingLocale(locale), {
    style: "percent",
  });
  return (
    <>
      <Text style={ui.heading} accessibilityRole="header">
        {i.outlook}
      </Text>
      <Text style={ui.note}>{i.method}</Text>
      {!data.categories.length ? <Message>{d.empty}</Message> : null}
      {data.categories.map((row) => {
        const { next, status } = outlook(row);
        return (
          <Card key={row.category}>
            <Text selectable style={ui.rowTitle}>
              {row.category || d.unknown}
            </Text>
            <Text style={styles.badge}>{i[status]}</Text>
            <View style={styles.tabs}>
              <Metric label={i.stock} value={row.stock} />
              <Metric label={i.sales} value={row.sales} />
              <Metric
                label={i.sold}
                value={
                  row.observed
                    ? percent.format(row.fast / row.observed) +
                      " (" +
                      row.fast +
                      "/" +
                      row.observed +
                      ")"
                    : "—"
                }
              />
              <Metric label={i.pace} value={next ?? "—"} />
            </View>
          </Card>
        );
      })}
    </>
  );
}
const styles = StyleSheet.create({
  tabs: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
  },
  action: { flexGrow: 1, flexBasis: 120 },
  metric: { flexGrow: 1, flexBasis: "45%", gap: 2 },
  banner: {
    backgroundColor: colors.brand,
    borderRadius: 18,
    padding: 20,
    gap: 8,
  },
  light: { fontSize: 15, color: colors.onBrand },
  price: {
    fontVariant: ["tabular-nums"],
    fontSize: 32,
    fontWeight: "700",
    color: colors.accent,
  },
  image: {
    height: 185,
    width: "100%",
    backgroundColor: colors.background,
    borderRadius: 12,
  },
  badge: {
    color: colors.brand,
    backgroundColor: colors.softAccent,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignSelf: "flex-start",
    fontWeight: "600",
  },
});
