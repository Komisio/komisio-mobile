import { beginVisit, locate } from "@/lib/scan-visit";
import { DirectoryPicker, RecentFinds } from "./finds.ios";
import { findsCopy } from "@/lib/finds-copy";
import { useI18n } from "@/lib/i18n";
import {
  recentFinds,
  checkAccess,
  canPublish,
  verifyVisit,
  ScanError,
  failureText,
} from "@/lib/scan-api";
import { useEffect, useState } from "react";
import {
  Alert,
  Share,
  AppState,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  Button,
  Card,
  Field,
  NavigationRow,
  Screen,
  colors,
  uiStyles as ui,
} from "./ui";
import { Capture } from "./scan-camera.ios";
import {
  addShop,
  analyzeNext,
  clear,
  enqueue,
  loadScans,
  localShops,
} from "@/lib/scan-index";
import {
  scanCosts,
  scanRate,
  matches,
  summarize,
  title,
  type Scan,
} from "@/lib/scan";

type Shop = { id: string; name: string; directoryId?: string };
type Props = { owner: string; selected: Shop | null };
export function ScanEntry({ owner, selected }: Props) {
  const [open, setOpen] = useState(false);
  if (process.env.EXPO_PUBLIC_KOMISIO_SCAN !== "1") return null;
  return (
    <>
      <NavigationRow
        label="Komisio Scan · TestFlight"
        onPress={() => setOpen(true)}
      />
      {open ? (
        <Modal
          visible
          presentationStyle="fullScreen"
          animationType="slide"
          onRequestClose={() => setOpen(false)}
        >
          <Pilot
            owner={owner}
            selected={selected}
            close={() => setOpen(false)}
          />
        </Modal>
      ) : null}
    </>
  );
}

function Pilot({ owner, selected, close }: Props & { close: () => void }) {
  const [shop, setShop] = useState<Shop | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState(false);
  const [shops, setShops] = useState<Shop[] | null>(() => {
    try {
      return localShops(owner);
    } catch {
      return null;
    }
  });
  if (shop)
    return <Workspace owner={owner} shop={shop} back={() => setShop(null)} />;
  function create() {
    try {
      const next = addShop(owner, name.trim() || "Min garderob");
      setShops([next, ...(shops ?? [])]);
      setShop(next);
      setName("");
    } catch {
      setError(true);
    }
  }
  return (
    <Screen keyboardInsets>
      <Button label="Stäng" variant="text" onPress={close} />
      <Text style={ui.title}>Komisio Scan</Text>
      <Text style={ui.body}>
        Sök efter en butik, hitta butiker nära dig eller öppna en privat
        samling. Butikens lager påverkas inte.
      </Text>
      <DirectoryPicker
        select={(s) =>
          setShop({ id: "directory:" + s.id, directoryId: s.id, name: s.name })
        }
      />
      {selected ? (
        <Card>
          <Text style={ui.label}>Vald i Komisio</Text>
          <NavigationRow
            label={selected.name}
            onPress={() => setShop(selected)}
          />
        </Card>
      ) : null}
      {shops?.map((s) => (
        <NavigationRow label={s.name} key={s.id} onPress={() => setShop(s)} />
      ))}
      <Card>
        <Field
          label="Ny privat samling"
          placeholder="Min garderob"
          value={name}
          onChangeText={setName}
          maxLength={70}
        />
        <Button
          label={name.trim() ? "Skapa privat samling" : "Skapa Min garderob"}
          onPress={create}
        />
      </Card>
      {error || !shops ? (
        <Text style={ui.body}>
          Kunde inte öppna dina privata samlingar. Kontrollera ledigt utrymme.
        </Text>
      ) : null}
      <Text style={ui.note}>
        Filma bara med tillstånd och undvik personer. Nya skanningar använder
        OpenAI via Komisio. Din privata samling sparas bara på den här
        telefonen. Gamla skanningar skickas aldrig. Komisio sparar daglig
        förbrukningsstatistik per konto utan varuuppgifter.
      </Text>
    </Screen>
  );
}
const numberSv = (value: number, digits = 0) =>
  value.toLocaleString("sv-SE", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
const ore = (usd: number) => numberSv(usd * scanRate * 100, 2) + " öre";
function CostCard({ rows }: { rows: Scan[] }) {
  const t = scanCosts(rows);
  const per = t.responses ? t.usd / t.responses : 0;
  const lines = [
    ["Per 1 000 varor", numberSv(per * scanRate * 1000, 2) + " kr"],
    ["Ordinarie pris", ore(t.listUsd)],
    [
      "Cachebesparing",
      t.unknown === t.responses ? "Uppgift saknas" : ore(t.savedUsd),
    ],
    ["Efter cacheavdrag", ore(t.usd)],
    ["Analyserade bilder", numberSv(t.images)],
    ["Indata i tokens", numberSv(t.input)],
    [
      "Varav cachade",
      t.unknown === t.responses ? "Uppgift saknas" : numberSv(t.cached),
    ],
    ["Utdata i tokens", numberSv(t.output)],
  ];
  return (
    <Card>
      <Text style={ui.heading}>AI-kostnad</Text>
      {t.responses > 0 ? (
        <>
          <Text style={ui.heading}>{ore(per)} per vara</Text>
          <Text style={ui.note}>
            GPT-5.4 mini · {t.responses} svar med förbrukningsdata
          </Text>
          {lines.map(([label, value]) => (
            <View key={label} style={s.costLine}>
              <Text style={ui.body}>{label}</Text>
              <Text style={[ui.label, { fontVariant: ["tabular-nums"] }]}>
                {value}
              </Text>
            </View>
          ))}
          {t.unknown > 0 ? (
            <Text style={ui.note}>
              För {t.unknown} svar saknas cacheuppgift. De räknas till ordinarie
              pris.
            </Text>
          ) : null}
        </>
      ) : null}
      {t.legacy > 0 ? (
        <Text style={ui.body}>
          Separat uppskattning för {t.legacy} svar utan detaljerad statistik ·{" "}
          {ore(t.legacyUsd / t.legacy)} per vara.
        </Text>
      ) : null}
      {t.legacy + t.responses > 0 ? (
        <>
          <Text style={ui.label}>
            Hela samlingen · {ore(t.usd + t.legacyUsd)} (
            {numberSv(t.usd + t.legacyUsd, 5)} USD)
          </Text>
          <Text style={ui.note}>
            Uppskattat för lyckade svar med prisuppgift. Fast kalkylkurs{" "}
            {numberSv(scanRate, 2)} kr/USD. Misslyckade anrop ingår inte.
          </Text>
        </>
      ) : (
        <Text style={ui.note}>Inga svar med prisuppgift ännu.</Text>
      )}
    </Card>
  );
}

function Workspace({
  owner,
  shop,
  back,
}: {
  owner: string;
  shop: Shop;
  back: () => void;
}) {
  const { locale } = useI18n();
  const copy = findsCopy[locale];
  const [central, setCentral] = useState(false);
  const [rows, setRows] = useState<Scan[]>([]);
  const [rev, update] = useState(0);
  const [page, setPage] = useState<"search" | "stats" | "camera">("search");
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [eligible, setEligible] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!shop.directoryId) return;
    const interval = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(interval);
  }, [shop.directoryId]);
  const [publish, setPublish] = useState(false);
  useEffect(() => {
    let active = true;
    if (shop.directoryId)
      canPublish(owner, shop.directoryId)
        .then((value) => {
          if (active) setEligible(value);
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [owner, shop.directoryId]);
  async function enter(publicSession = false) {
    setChecking(true);
    setNotice("");
    try {
      await checkAccess(owner);
      if (shop.directoryId && !publicSession)
        await recentFinds(owner, shop.directoryId, "");
      if (publicSession) {
        if (!shop.directoryId || !eligible) throw new ScanError(13);
        const location = await beginVisit();
        await verifyVisit(owner, shop.directoryId, location);
      }
      setPublish(publicSession);
      setAccepted(!publicSession);
      setPage("camera");
    } catch (error) {
      setNotice(failureText[error instanceof ScanError ? error.reason : 2]);
    } finally {
      setChecking(false);
    }
  }
  function openCamera() {
    setPublish(false);
    if (accepted) {
      setPage("camera");
      return;
    }
    Alert.alert(
      "Analysera med OpenAI?",
      (shop.directoryId ? shop.name + "\n" + copy.disclosure + "\n\n" : "") +
        "För varje ny vara skickas upp till tre stillbilder via Komisio till OpenAI. Videon raderas när stillbilderna har tagits fram. OpenAI kan spara innehåll för säkerhetskontroller i upp till 30 dagar. Komisio sparar daglig förbrukningsstatistik per konto utan plaggdata. Filma inga personer eller privata uppgifter.",
      [
        { text: "Avbryt", style: "cancel" },
        { text: "Godkänn och fortsätt", onPress: () => void enter() },
      ],
    );
  }
  const [query, setQuery] = useState("");
  const [error, setError] = useState(false);
  const [active, setActive] = useState(AppState.currentState === "active");
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) =>
      setActive(state === "active"),
    );
    return () => listener.remove();
  }, []);
  useEffect(() => {
    let live = true;
    if (active)
      queueMicrotask(() => {
        if (!live) return;
        try {
          setRows(loadScans(owner, shop.id));
          setError(false);
          analyzeNext(owner, shop.id, locate)?.then(
            () => {
              if (live) update((n) => n + 1);
            },
            () => {
              if (live) setError(true);
            },
          );
        } catch {
          setError(true);
        }
      });
    return () => {
      live = false;
    };
  }, [rev, owner, shop.id, active]);
  const summary = summarize(rows);
  const failure = rows.find((r) => r.failed || r.item)?.failed;

  const counter =
    summary.indexed +
    " indexerade  ·  " +
    summary.pending +
    " i kö" +
    (summary.failed ? "  ·  " + summary.failed + " misslyckade" : "");
  const found = rows.filter((r) => r.item && matches(r.item, query));
  if (central && shop.directoryId)
    return (
      <RecentFinds
        owner={owner}
        store={shop.directoryId}
        back={() => {
          setCentral(false);
          update((n) => n + 1);
        }}
      />
    );
  if (page === "camera")
    return (
      <Capture
        shop={publish ? copy.publishing + " · " + shop.name : shop.name}
        count={rows.length}
        counter={failure ? counter + " · Se fel i indexet" : counter}
        active={active}
        exit={() => {
          setPublish(false);
          setPage("search");
        }}
        save={(uri, at, seconds) => {
          enqueue(owner, shop.id, uri, at, seconds, publish);
          update((n) => n + 1);
        }}
      />
    );
  const top = (
    <View style={s.top}>
      <Pressable accessibilityRole="button" onPress={back} hitSlop={10}>
        <Text style={ui.rowTitle}>‹ Butiker</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        hitSlop={10}
        onPress={() => setPage(page === "stats" ? "search" : "stats")}
      >
        <Text style={ui.rowTitle}>
          {page === "stats" ? "Sök" : "Statistik"}
        </Text>
      </Pressable>
    </View>
  );
  const status = (
    <>
      <Text style={ui.title} numberOfLines={1}>
        {shop.name}
      </Text>
      {shop.directoryId ? (
        <>
          <Text style={ui.note}>{copy.central}</Text>
          <Button
            label={copy.recent}
            variant="secondary"
            onPress={() => setCentral(true)}
          />
        </>
      ) : null}
      <Text style={ui.note}>{counter}</Text>
      {notice ? <Text style={{ color: colors.danger }}>{notice}</Text> : null}
      {failure ? (
        <Text style={{ color: colors.danger }}>
          {failureText[failure]} {copy.removed}
        </Text>
      ) : null}
      {error ? (
        <Text style={ui.body}>
          Kunde inte läsa indexet. Kontrollera ledigt utrymme och öppna igen.
        </Text>
      ) : null}
    </>
  );
  if (page === "stats")
    return (
      <Screen>
        {top}
        {status}
        <Card>
          <Text style={ui.heading}>{rows.length} skannade</Text>
          <Text style={ui.body}>
            Filmning i snitt {summary.filming.toFixed(1)} s{"\n"}Analys i snitt{" "}
            {summary.analysis.toFixed(1)} s
          </Text>
        </Card>
        <CostCard rows={rows} />
        <Card>
          <Text style={ui.heading}>Täckning per fält</Text>
          <Text style={ui.note}>
            Andel indexerade varor med en uppgift. Träffsäkerheten har inte
            kontrollerats.
          </Text>
          {summary.counts.map((f) => (
            <View key={f.name} style={s.top}>
              <Text style={ui.body}>{f.name}</Text>
              <Text style={ui.label}>
                {summary.indexed
                  ? Math.round((f.count * 100) / summary.indexed) + " %"
                  : "–"}{" "}
                · {f.count} st
              </Text>
            </View>
          ))}
        </Card>
        <Button
          label={
            shop.directoryId ? "Rensa lokal kopia" : "Rensa privat samling"
          }
          variant="secondary"
          disabled={!rows.length}
          onPress={() =>
            Alert.alert(
              "Rensa " + shop.name + "?",
              "Alla lokala observationer och väntande klipp för den här platsen tas bort." +
                (shop.directoryId ? " Centrala fynd påverkas inte." : ""),
              [
                { text: "Avbryt", style: "cancel" },
                {
                  text: "Rensa",
                  style: "destructive",
                  onPress: () => {
                    try {
                      clear(owner, shop.id);
                      update((n) => n + 1);
                    } catch {
                      setError(true);
                    }
                  },
                },
              ],
            )
          }
        />
      </Screen>
    );
  return (
    <SafeAreaView style={s.list}>
      {top}
      {status}
      <Field
        labelHidden
        label="Sök på plagg, färg, märke eller storlek"
        value={query}
        onChangeText={setQuery}
        clearButtonMode="always"
        returnKeyType="search"
      />
      <Text style={ui.note}>
        {found.length} träffar · Automatiska observationer. Varan kan vara såld.
      </Text>
      <FlatList
        data={found}
        style={{ flex: 1 }}
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ gap: 10 }}
        ListHeaderComponent={
          eligible ? <Text style={ui.note}>{copy.consent}</Text> : undefined
        }
        ListEmptyComponent={
          <Card>
            <Text style={ui.heading}>
              {summary.pending
                ? "Analyserar med OpenAI …"
                : rows.length
                  ? "Inga träffar"
                  : "Redo för första plagget"}
            </Text>
            <Text style={ui.body}>
              {rows.length
                ? "Uppgifter som inte syns kan saknas. Prova färre sökord."
                : "Visa hela plagget, sedan märkeslapp, storlek och eventuellt pris. Du har upp till tio sekunder."}
            </Text>
          </Card>
        }
        keyExtractor={(r) => r.id}
        renderItem={({ item: r }) =>
          r.item ? (
            <Card>
              <Text style={ui.heading}>{title(r.item)}</Text>
              {r.publicId && r.at > now - 604800000 ? (
                <Button
                  label={copy.share}
                  variant="secondary"
                  onPress={() =>
                    void Share.share({
                      message: title(r.item!) + " · " + shop.name,
                      url:
                        "https://komisio.com/finds/?id=" +
                        r.publicId +
                        "&lang=" +
                        (locale === "da" ? "dk" : locale),
                    }).catch(() => setNotice(copy.error))
                  }
                />
              ) : null}
              <Text style={ui.body}>
                {[
                  r.item.color,
                  r.item.pattern,
                  r.item.size && "Strl " + r.item.size,
                  r.item.material,
                  r.item.price && r.item.price + " kr",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
              {r.item.details && r.item.details !== title(r.item) ? (
                <Text style={ui.body}>{r.item.details}</Text>
              ) : null}
              <Text style={ui.note}>
                Sedd{" "}
                {new Date(r.at).toLocaleString("sv-SE", {
                  dateStyle: "short",
                  timeStyle: "short",
                })}{" "}
                · {r.engine}
              </Text>
            </Card>
          ) : null
        }
      />
      {eligible ? (
        <Button
          label={copy.publish}
          busy={checking}
          onPress={() => void enter(true)}
        />
      ) : null}
      <Button
        label={shop.directoryId ? copy.privateScan : "Öppna skannern"}
        variant={shop.directoryId ? "secondary" : undefined}
        disabled={checking}
        onPress={openCamera}
      />
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  costLine: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    flexWrap: "wrap",
    columnGap: 8,
  },
  list: {
    flex: 1,
    paddingHorizontal: 18,
    paddingVertical: 12,
    gap: 12,
    backgroundColor: colors.background,
  },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    minHeight: 44,
  },
});
