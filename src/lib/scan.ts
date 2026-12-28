export type Observation = {
  category: string;
  color: string;
  brand: string;
  size: string;
  price: string;
  material: string;
  pattern: string;
  details: string;
};
export type ScanUsage = {
  input: number;
  output: number;
  cached: number | null;
  images: number;
  listUsd: number;
  savedUsd: number;
};
export function parseScanUsage(
  value: unknown,
  usd: number,
  frames?: number,
): ScanUsage | null {
  if (!value || typeof value !== "object") return null;
  const { input, output, cached, images, listUsd, savedUsd } =
    value as ScanUsage;
  if (
    ![input, output, images].every((n) => Number.isSafeInteger(n) && n >= 0) ||
    images < 1 ||
    images > 3 ||
    (frames != null && images !== frames) ||
    (cached !== null &&
      (!Number.isSafeInteger(cached) || cached < 0 || cached > input)) ||
    !Number.isFinite(listUsd) ||
    !Number.isFinite(savedUsd) ||
    !Number.isFinite(usd) ||
    savedUsd < 0 ||
    usd < 0 ||
    (cached === null && savedUsd !== 0) ||
    Math.abs(listUsd - savedUsd - usd) > 1e-10
  )
    return null;
  return { input, output, cached, images, listUsd, savedUsd };
}
export const scanRate = 9.78;
export function scanCosts(rows: Scan[]) {
  const t = {
    responses: 0,
    legacy: 0,
    legacyUsd: 0,
    images: 0,
    input: 0,
    output: 0,
    cached: 0,
    unknown: 0,
    listUsd: 0,
    savedUsd: 0,
    usd: 0,
  };
  for (const row of rows) {
    if (
      !row.item ||
      row.usd == null ||
      !Number.isFinite(row.usd) ||
      row.usd < 0
    )
      continue;
    const u = row.usage;
    if (!u) {
      t.legacy++;
      t.legacyUsd += row.usd;
      continue;
    }
    t.responses++;
    t.images += u.images;
    t.input += u.input;
    t.output += u.output;
    if (u.cached === null) t.unknown++;
    else t.cached += u.cached;
    t.listUsd += u.listUsd;
    t.savedUsd += u.savedUsd;
    t.usd += row.usd;
  }
  return t;
}
export type Scan = {
  id: string;
  shop: string;
  at: number;
  uri: string | null;
  seconds: number;
  ms: number;
  usd?: number | null;
  usage?: ScanUsage | null;
  engine: string;
  publicId?: string | null;
  failed: number;
  item: Observation | null;
};
export const fields = {
  category: "Kategori",
  color: "Färg",
  brand: "Märke",
  size: "Storlek",
  price: "Pris",
  material: "Material",
  pattern: "Mönster",
  details: "Detaljer",
};
export const keys = Object.keys(fields) as (keyof Observation)[];
export function clean(s: unknown) {
  return typeof s === "string" &&
    !/^(?:okänd|unknown|null|saknas|n\/a|ej synlig|-)$/i.test(s.trim())
    ? s.replace(/\s+/g, " ").trim().slice(0, 120)
    : "";
}
export function normalize(s: string) {
  return s
    .toLocaleLowerCase("sv")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\d]+/gu, " ")
    .trim();
}
const brands = [
  "Acne Studios",
  "Filippa K",
  "H&M",
  "Lindex",
  "Kappahl",
  "Fjällräven",
  "Haglöfs",
  "Peak Performance",
  "Didriksons",
  "Polarn O. Pyret",
  "Nike",
  "Adidas",
  "Gant",
  "Zara",
  "Levi's",
  "Uniqlo",
  "COS",
  "Arket",
  "Monki",
  "Weekday",
  "Tommy Hilfiger",
  "Ralph Lauren",
  "Lacoste",
  "The North Face",
  "Patagonia",
  "J.Lindeberg",
  "Tiger of Sweden",
  "Esprit",
  "Helly Hansen",
  "Houdini",
  "Craft",
  "Puma",
  "New Balance",
  "Cubus",
  "Ellos",
  "Vero Moda",
  "Jack & Jones",
];
export function interpret(
  raw: Partial<Observation>,
  lines: string[],
): Observation {
  const values = Object.fromEntries(
    keys.map((k) => [k, clean(raw[k])]),
  ) as Observation;
  const text = lines.join("\n");
  const words = " " + normalize(text) + " ";
  const visible = (s: string) => s && words.includes(" " + normalize(s) + " ");
  // Readable label evidence takes precedence over visual guesses.
  values.brand =
    (visible(values.brand) && values.brand) || brands.find(visible) || "";
  const size = text.match(
    /(?:^|\b(?:size|storlek|strl|stl|eur?|eu|sz)\s*[:.]?\s*)(XXXS|XXS|XS|S|M|L|XL|XXL|XXXL|[2-5]XL|W\d{2}\s*L\d{2}|(?:[2-5]\d|60|[6-9]\d|1[0-7]\d)(?:\/\d{2,3})?)(?=\s*$)/im,
  );
  values.size =
    visible(values.size) && values.size.length <= 14
      ? values.size
      : size && (!/^\d+$/.test(size[1]) || /[a-z]/i.test(size[0]))
        ? size[1].toUpperCase()
        : "";
  const prices = [
    ...text.matchAll(/(?:^|\s)(\d{1,5}(?:[.,]\d\d)?)\s*(?:kr\b|sek\b|:-)/gim),
  ]
    .map((m) => Number(m[1].replace(",", ".")))
    .filter((n) => n > 0);
  values.price = new Set(prices).size === 1 ? String(prices[0]) : "";
  if (values.material && !visible(values.material)) values.material = "";
  return values;
}
export function matches(item: Observation, query: string) {
  const tokens = normalize(Object.values(item).join(" ")).split(" ");
  return normalize(query)
    .split(" ")
    .every(
      (q) =>
        !q ||
        tokens.some((t) =>
          q.length <= 2 || /^\d+$/.test(q) ? t === q : t.includes(q),
        ),
    );
}
export function summarize(rows: Scan[]) {
  const done = rows.filter((r) => r.item);
  return {
    total: rows.length,
    indexed: done.length,
    pending: rows.filter((r) => !r.failed && !r.item).length,
    failed: rows.filter((r) => r.failed).length,
    analysis: done.length
      ? done.reduce((sum, r) => sum + r.ms, 0) / done.length / 1000
      : 0,
    filming: rows.length
      ? rows.reduce((sum, r) => sum + r.seconds, 0) / rows.length
      : 0,
    counts: keys.map((k) => ({
      name: fields[k],
      count: done.filter((r) => r.item?.[k]).length,
    })),
  };
}
export function title(item: Observation) {
  return (
    [item.brand, item.category].filter(Boolean).join(" ") ||
    item.details ||
    item.color ||
    "Vara"
  );
}
