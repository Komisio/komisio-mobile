import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { accountReturnPath } from "../src/lib/account-return-path.ts";

const require = createRequire(import.meta.url);
const { transformSync } = require("@babel/core");

// Exercise the actual compiled screen handlers with controlled auth promises.
// Native rendering and Supabase session routing are outside this test.
function screen(name: "login" | "mfa", ids = ["synthetic"]) {
  const account = (id: string, devices: string[]) => ({
    id,
    factors: [
      ...devices.map((key) => ({
        id: key,
        factor_type: "totp",
        status: "verified",
        created_at: key,
      })),
      { id: "pending", factor_type: "totp", status: "unverified" },
      { id: "other", factor_type: "phone", status: "verified" },
    ],
  });
  const sessionUser = account("current", ids);
  let current = sessionUser;
  let offline = false;
  let cancelled = 0;
  let lastDevice = "";
  let refreshed = 0;
  let accept = false;
  const values: unknown[] = [];
  let cursor = 0;
  let finish: (() => void) | undefined;
  let attempts = 0;
  let challenges = 0;
  const request = () => {
    attempts++;
    return new Promise<void>((resolve) => {
      finish = resolve;
    });
  };
  const modules: Record<string, unknown> = {
    "expo-router": {
      router: { replace() {}, push() {} },
      Redirect: "Redirect",
      useLocalSearchParams: () => ({}),
    },
    "@/lib/home-copy": { homeCopy: () => ({}) },
    "@/lib/account-return-path": { accountReturnPath },
    "@/lib/identity-gates": { hasVerifiedEmail: () => false },
    react: {
      useEffect() {},
      useState(initial: unknown) {
        const index = cursor++;
        if (!(index in values)) values[index] = initial;
        return [
          values[index],
          (next: unknown) => {
            values[index] = next;
          },
        ];
      },
      useRef(initial: unknown) {
        const index = cursor++;
        if (!(index in values)) values[index] = { current: initial };
        return values[index];
      },
    },
    "react/compiler-runtime": {
      c: (size: number) =>
        Array(size).fill(Symbol.for("react.memo_cache_sentinel")),
    },
    "react/jsx-runtime": require("react/jsx-runtime"),
    "@/components/external-page-button": {
      ExternalPageButton: "ExternalPageButton",
    },
    "@/components/ui": Object.fromEntries(
      ["Button", "Card", "Choice", "Field", "Message", "Screen"].map((key) => [
        key,
        key,
      ]),
    ),
    "@/lib/i18n": {
      useI18n: () => ({
        d: {
          login: {
            email: "email",
            password: "password",
            submit: "login",
            forgot: "Forgot password",
            offline: "offline",
            failed: "failed",
          },
          mfa: {
            code: "code",
            submit: "verify",
            failed: "failed",
            device: "device",
            cancel: "cancel",
            changed: "changed",
          },
        },
      }),
    },
    "@/components/privacy-link": { PrivacyLink: "PrivacyLink" },
    "@/lib/session": {
      useSession: () => ({
        store: { name: "Synthetic store" },
        session: name === "mfa" ? { user: sessionUser } : null,
        signOut: async () => {
          cancelled++;
          if (offline) throw new Error("offline");
        },
        refreshAssurance: async () => {
          refreshed++;
        },
      }),
    },
    "@/lib/supabase": {
      supabase: {
        auth: {
          signInWithPassword: async () => {
            await request();
            throw new Error("offline");
          },
          getUser: async () => {
            await request();
            if (offline) throw new Error("offline");
            return { data: { user: current } };
          },
          mfa: {
            challengeAndVerify: async ({ factorId }: { factorId: string }) => {
              challenges++;
              lastDevice = factorId;
              if (accept) return { error: null };
              return { error: { code: "invalid" } };
            },
          },
        },
      },
    },
  };
  const compiled = transformSync(
    readFileSync(new URL(`../src/app/${name}.tsx`, import.meta.url), "utf8"),
    {
      filename: `${name}.tsx`,
      configFile: false,
      babelrc: false,
      presets: ["@babel/preset-typescript"],
      plugins: [
        "babel-plugin-react-compiler",
        ["@babel/plugin-transform-react-jsx", { runtime: "automatic" }],
        "@babel/plugin-transform-modules-commonjs",
      ],
    },
  ).code;
  const exports: { default?: () => unknown } = {};
  runInNewContext(compiled, {
    exports,
    process: {
      env: { EXPO_PUBLIC_KOMISIO_WEB_URL: "https://portal.example.test" },
    },
    URL,
    require: (id: string) => {
      assert.ok(Object.hasOwn(modules, id), id);
      return modules[id];
    },
  });
  type Element = { type: string; props: Record<string, any> };
  const render = () => {
    cursor = 0;
    const elements: Element[] = [];
    const visit = (node: any) => {
      if (Array.isArray(node)) node.forEach(visit);
      else if (node?.props) {
        elements.push(node);
        visit(node.props.children);
      }
    };
    const root = exports.default!() as any;
    visit(name === "mfa" ? root.type(root.props) : root);
    if (name === "login") {
      assert.equal(
        elements.filter((el) => el.type === "PrivacyLink").length,
        1,
      );
      const reset = elements.find((el) => el.type === "ExternalPageButton");
      assert.equal(reset?.props.label, "Forgot password");
      assert.equal(
        reset?.props.url,
        "https://portal.example.test/reset-password",
      );
    }
    const find = (type: string, label: string) => {
      const match = elements.find(
        (el) => el.type === type && el.props.label === label,
      );
      assert.ok(match, `${type} ${label}`);
      return match.props;
    };
    return {
      count: () => elements.filter((el) => el.type === "Choice").length,
      choice: (n: number) => find("Choice", "device " + n),
      cancel: () => find("Button", "cancel"),
      field: (label: string) => find("Field", label),
      button: () => find("Button", name === "login" ? "login" : "verify"),
    };
  };
  return {
    render,
    attempts: () => attempts,
    challenges: () => challenges,
    update: (ids: string[], id = "current") => {
      current = account(id, ids);
    },
    offline: (value: boolean) => {
      offline = value;
    },
    accept: () => {
      accept = true;
    },
    refreshed: () => refreshed,
    cancelled: () => cancelled,
    device: () => lastDevice,
    finish: () => finish!(),
  };
}

for (const name of ["login", "mfa"] as const) {
  test(`${name}: keyboard cannot submit incomplete input`, async () => {
    const s = screen(name);
    const field = name === "login" ? "password" : "code";
    const initial = s.render();
    assert.equal(initial.button().disabled, true);
    void initial.field(field).onSubmitEditing();
    assert.equal(s.attempts(), 0);
    if (name === "login") {
      initial.field("email").onChangeText("   ");
      initial.field("password").onChangeText("synthetic-password");
    } else initial.field("code").onChangeText("123");
    void s.render().field(field).onSubmitEditing();
    assert.equal(s.attempts(), 0);
  });

  test(`${name}: repeated events before and after rendering busy share one attempt, then retry`, async () => {
    const s = screen(name);
    const initial = s.render();
    const field = name === "login" ? "password" : "code";
    if (name === "login") {
      initial.field("email").onChangeText("seller@example.test");
      initial.field("password").onChangeText("synthetic-password");
    } else initial.field("code").onChangeText("123456");
    const valid = s.render();
    const first = valid.field(field).onSubmitEditing();
    // No render between these events: a state-only guard is insufficient.
    void valid.button().onPress();
    void s.render().field(field).onSubmitEditing();
    assert.equal(s.attempts(), 1);
    assert.equal(s.render().button().busy, true);
    s.finish();
    await first;
    assert.equal(s.render().button().busy, false);
    if (name === "mfa") assert.equal(s.challenges(), 1);
    const retry = s.render().button().onPress();
    assert.equal(s.attempts(), 2);
    s.finish();
    await retry;
    assert.equal(s.render().button().busy, false);
  });
}

test("mfa: select a verified backup and retry offline without changing accounts", async () => {
  const s = screen("mfa", ["b", "a"]);
  assert.equal(s.render().count(), 2);
  assert.equal(s.render().choice(1).selected, true);
  s.render().field("code").onChangeText("123");
  s.render().choice(2).onPress();
  assert.equal(s.render().field("code").value, "");
  assert.equal(s.render().choice(2).selected, true);
  s.render().field("code").onChangeText("123456");
  s.offline(true);
  const first = s.render().button().onPress();
  s.finish();
  await first;
  assert.equal(s.challenges(), 0);
  assert.equal(s.render().choice(2).selected, true);
  s.offline(false);
  s.accept();
  const second = s.render().button().onPress();
  assert.equal(s.render().choice(1).disabled, true);
  s.finish();
  await second;
  assert.equal(s.device(), "b");
  assert.equal(s.refreshed(), 1);
});

test("mfa: an empty or changed list and changed account never challenge a stale choice", async () => {
  for (const mode of ["none", "removed", "switched"]) {
    const s = screen("mfa", mode === "none" ? [] : ["a", "b"]);
    if (mode === "none") assert.equal(s.render().count(), 0);
    else s.render().choice(2).onPress();
    s.render().field("code").onChangeText("123456");
    if (mode === "removed") s.update(["a"]);
    if (mode === "switched") s.update(["a", "b"], "other");
    const submit = s.render().button().onPress();
    s.finish();
    await submit;
    assert.equal(s.challenges(), 0);
    assert.equal(s.render().field("code").value, "");
    if (mode === "removed") assert.equal(s.render().count(), 0);
    s.render().cancel().onPress();
    assert.equal(s.cancelled(), 1);
  }
});

test("mfa: cancellation excludes queued submits and can retry a failed sign out", async () => {
  const s = screen("mfa", ["a", "b"]);
  s.render().field("code").onChangeText("123456");
  const ready = s.render();
  s.offline(true);
  const leaving = ready.cancel().onPress();
  void ready.cancel().onPress();
  void ready.field("code").onSubmitEditing();
  assert.equal(s.attempts(), 0);
  assert.equal(s.cancelled(), 1);
  await leaving;
  assert.equal(s.render().cancel().disabled, false);
  s.offline(false);
  await s.render().cancel().onPress();
  assert.equal(s.cancelled(), 2);
  assert.equal(s.challenges(), 0);
});

test("mfa: a queued submit cannot use the previously selected device", () => {
  const s = screen("mfa", ["a", "b"]);
  s.render().field("code").onChangeText("123456");
  const ready = s.render();
  ready.choice(2).onPress();
  void ready.field("code").onSubmitEditing();
  assert.equal(s.attempts(), 0);
  assert.equal(s.render().field("code").value, "");
});
