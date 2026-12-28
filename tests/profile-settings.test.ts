import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { dictionaries } from "../src/lib/dictionaries.ts";
import { locales } from "../src/lib/locale.ts";
import { pushCopy } from "../src/lib/push-copy.ts";
import { accountDeletionCopy } from "../src/lib/account-deletion-copy.ts";
import { storeSellerCopy } from "../src/lib/store-seller-copy.ts";
import * as identityGates from "../src/lib/identity-gates.ts";

test("linked providers use this session's sign-in method and do not guess for an ambiguous session", () => {
  const user = {
    id: "owner",
    email: "relay@example.test",
    email_confirmed_at: "2026-11-19",
    identities: [
      {
        user_id: "owner",
        provider: "apple",
        last_sign_in_at: "2026-11-19T10:00:00.300Z",
      },
      {
        user_id: "owner",
        provider: "google",
        last_sign_in_at: "2026-11-19T12:00:00.100Z",
      },
    ],
  } as unknown as Parameters<typeof identityGates.profileSessionMethod>[0];
  const method = identityGates.profileSessionMethod;
  assert.equal(
    method(user, [
      { method: "oauth", timestamp: Date.parse("2026-11-19T12:00:00Z") / 1000 },
    ]),
    "Google",
  );
  assert.equal(method(user, [{ method: "oauth", provider: "apple" }]), "Apple");
  assert.equal(method(user, ["otp"]), "email");
  assert.equal(method(user, ["oauth"]), null);
});

const require = createRequire(import.meta.url);
function compile(file: string, modules: Record<string, unknown>) {
  const { code } = require("@babel/core").transformSync(
    readFileSync(new URL(file, import.meta.url), "utf8"),
    {
      filename: file,
      configFile: false,
      babelrc: false,
      presets: ["@babel/preset-typescript"],
      plugins: [
        "babel-plugin-react-compiler",
        ["@babel/plugin-transform-react-jsx", { runtime: "automatic" }],
        "@babel/plugin-transform-modules-commonjs",
      ],
    },
  );
  const exports: any = {};
  runInNewContext(code, {
    exports,
    require: (name: string) => {
      if (name === "react/jsx-runtime") return require(name);
      if (name === "react/compiler-runtime")
        return {
          c: (n: number) =>
            Array(n).fill(Symbol.for("react.memo_cache_sentinel")),
        };
      if (name.endsWith(".svg")) return name;
      assert.ok(Object.hasOwn(modules, name), name);
      return modules[name];
    },
  });
  return exports;
}
function nodes(element: any): any[] {
  if (!element || typeof element !== "object") return [];
  if (Array.isArray(element)) return element.flatMap(nodes);
  if (typeof element.type === "function")
    return nodes(element.type(element.props));
  return [element, ...nodes(element.props?.children)];
}
test("profile exposes one store action, language detail, financial links and logout beside identity", async () => {
  const actions: unknown[] = [];
  let session: any = {
    user: {
      id: "owner",
      email: "seller@example.test",
      email_confirmed_at: "2026-11-18",
    },
  };
  let store: { name: string } | null = { name: "Synthetic shop" };
  const screen = compile("../src/components/profile-screen.tsx", {
    "@/lib/store-seller-copy": { storeSellerCopy },
    "@/lib/identity-gates": identityGates,
    "@/lib/account-auth-copy": {
      accountAuthCopy: () => ({
        methods: "Sign-in methods",
        needsIdentity: "Complete sign-in",
      }),
    },
    "./store-tools-entry": { StoreToolsEntry: () => null },
    "./scan-entry": { ScanEntry: () => null },
    "./login-options": { LoginOptions: "LoginOptions" },
    "./central-shipping-address": {
      CentralShippingAddress: "CentralShippingAddress",
    },
    "@/lib/push-copy": { pushCopy },
    "@/lib/account-deletion-copy": { accountDeletionCopy },
    react: { useState: (value: unknown) => [value, () => {}] },
    "react-native": {
      Text: "Text",
      View: "View",
      StyleSheet: { create: (x: unknown) => x },
    },
    "expo-image": { Image: "Image" },
    "./privacy-link": { PrivacyLink: "PrivacyLink" },
    "expo-router": { router: { push: (path: string) => actions.push(path) } },
    "@/lib/i18n": {
      useI18n: () => ({
        locale: "en",
        d: {
          tabs: { profile: "Profile" },
          profile: dictionaries.en.profile,
          account: { logout: "Log out" },
          store: { title: "Choose store" },
          storeInfo: { title: "Store information" },
          language: "Language",
          languageName: "English",
          bank: { title: "Bank" },
          agreement: { title: "Agreement" },
        },
      }),
    },
    "@/lib/session": {
      useSession: () => ({
        session,
        store,
        chooseStore: (store: null) => actions.push(store),
        signOut: async () => {
          actions.push("logout");
        },
      }),
    },
    "./ui": {
      Screen: "Screen",
      Card: "Card",
      Button: "Button",
      ItemCard: "ItemCard",
      NavigationRow: "NavigationRow",
      Message: "Message",
      colors: {},
      uiStyles: {},
    },
  });
  const tree = nodes(screen.ProfileScreen());
  assert.equal(tree.filter((n) => n.type === "PrivacyLink").length, 1);
  const settings = tree.filter((n) => n.type === "ItemCard");
  assert.deepEqual(
    settings.map((n) => n.props.label),
    ["Language: English"],
  );
  settings.forEach((n) => n.props.onPress());
  const links = tree.filter((n) => n.type === "NavigationRow");
  links.forEach((n) => n.props.onPress());
  const buttons = tree.filter((n) => n.type === "Button");
  assert.equal(buttons.length, 2);
  const storeCard = tree.find(
    (n) =>
      n.type === "Card" &&
      nodes(n).some(
        (child) =>
          child.type === "Text" && child.props.children === "Synthetic shop",
      ),
  );
  assert.ok(storeCard);
  assert.ok(
    nodes(storeCard).some(
      (n) => n.props.label === storeSellerCopy.en.handInInfo,
    ),
  );
  assert.equal(buttons[1].props.label, storeSellerCopy.en.chooseAnother);
  buttons[1].props.onPress();
  assert.equal(buttons[0].props.label, "Log out");
  buttons[0].props.onPress();
  await Promise.resolve();
  assert.deepEqual(actions, [
    "/language",
    "/store-info",
    "/account-methods",
    "/notifications",
    "/bank-account",
    "/agreement",
    "/account-deletion",
    "/home/stores",
    "logout",
  ]);
  assert.ok(
    tree.some(
      (n) => n.type === "Text" && n.props.children === "Signed in with email",
    ),
  );
  session = {
    user: {
      id: "owner",
      email: "",
      identities: [
        {
          user_id: "owner",
          provider: "apple",
          identity_data: { email: "relay@example.test", email_verified: true },
        },
      ],
    },
  };
  store = null;
  const central = nodes(screen.ProfileScreen());
  assert.ok(
    central.some(
      (n) => n.type === "Text" && n.props.children === "Signed in with Apple",
    ),
  );
  assert.ok(!central.some((n) => n.props.children === "relay@example.test"));
  assert.equal(
    central.filter((n) => n.type === "CentralShippingAddress").length,
    0,
  );
  assert.ok(
    !central.some(
      (n) =>
        n.type === "NavigationRow" &&
        ["Bank", "Agreement"].includes(n.props.label),
    ),
  );
  session = { user: { id: "owner", email: "" } };
  const incomplete = nodes(screen.ProfileScreen());
  assert.ok(
    incomplete.some(
      (n) => n.type === "Text" && n.props.children === "Complete sign-in",
    ),
  );
  assert.ok(
    !incomplete.some(
      (n) => n.type === "Text" && n.props.children === "Signed in as",
    ),
  );
});
test("language options close on a saved selection and stay open for a retry on failure", async () => {
  const changes: string[] = [];
  let saved = true;
  let closes = 0;
  const screen = compile("../src/components/language-options.tsx", {
    "react-native": { View: "View" },
    "@/lib/i18n": {
      locales,
      dictionaries,
      useI18n: () => ({
        d: { language: "Språk" },
        locale: "sv",
        setLocale: async (code: string) => {
          changes.push(code);
          return saved;
        },
      }),
    },
    "./ui": { Choice: "Choice", Message: "Message" },
  });
  const choices = nodes(
    screen.LanguageOptions({ onSelected: () => closes++ }),
  ).filter((n) => n.type === "Choice");
  assert.deepEqual(
    choices.map((n) => [n.props.label, n.props.selected]),
    [
      ["Svenska", true],
      ["English", false],
      ["Norsk", false],
      ["Dansk", false],
      ["Suomi", false],
      ["Deutsch", false],
      ["Español", false],
      ["Italiano", false],
    ],
  );
  assert.ok(choices.every((n) => n.props.role === "radio" && n.props.listRow));
  for (const choice of choices) await choice.props.onPress();
  assert.deepEqual(changes, [...locales]);
  assert.equal(closes, locales.length);
  saved = false;
  await choices[1].props.onPress();
  assert.equal(closes, locales.length);
});

test("selecting a language returns from Profile or dismisses the sheet in the store picker", () => {
  const actions: string[] = [];
  let focused = true;
  let history = true;
  const i18n = { useI18n: () => ({ d: dictionaries.sv }) };
  const options = { LanguageOptions: "LanguageOptions" };
  const route = compile("../src/app/language.tsx", {
    "expo-router": {
      useNavigation: () => ({ isFocused: () => focused }),
      router: {
        canGoBack: () => history,
        back: () => actions.push("back"),
        replace: (path: string) => actions.push(path),
      },
    },
    "@/lib/i18n": i18n,
    "@/components/ui": { Screen: "Screen" },
    "@/components/language-options": options,
  });
  const selected = nodes(route.default()).find(
    (n) => n.type === "LanguageOptions",
  ).props.onSelected;
  selected();
  history = false;
  selected();
  focused = false;
  selected();
  assert.deepEqual(actions, ["back", "/(tabs)/profile"]);

  const visibility: boolean[] = [];
  const sheet = compile("../src/components/language-picker.tsx", {
    react: { useState: () => [true, (open: boolean) => visibility.push(open)] },
    "@/lib/i18n": i18n,
    "./ui": { NavigationRow: "NavigationRow" },
    "./detail-sheet": { DetailSheet: "DetailSheet" },
    "./language-options": options,
  });
  const picker = nodes(sheet.LanguagePicker());
  picker.find((n) => n.type === "LanguageOptions").props.onSelected();
  assert.deepEqual(visibility, [false]);
});
