import type { User } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { Button, Card, Choice, Field, Message, Screen } from "@/components/ui";

function choices(user?: User | null) {
  return (user?.factors ?? [])
    .filter(
      (factor) => factor.factor_type === "totp" && factor.status === "verified",
    )
    .sort(
      (a, b) =>
        a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
    )
    .map(({ id }) => id);
}

export default function Mfa() {
  const { session } = useSession();
  return <Prompt key={session?.user.id} user={session?.user} />;
}

function Prompt({ user }: { user?: User }) {
  const { d } = useI18n();
  const { refreshAssurance, signOut } = useSession();
  const [devices, setDevices] = useState(choices(user));
  const [selected, setSelected] = useState(devices[0]);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  // A native submit event can be queued before React renders a changed selection.
  const revision = useRef(0);
  const [rendered, setRendered] = useState(0);
  function changeCode(next: string) {
    revision.current++;
    setRendered(revision.current);
    setCode(next);
  }
  const complete = code.length === 6;

  const submit = async () => {
    // One attempt covers both factor lookup and challenge verification.
    if (
      !user ||
      !complete ||
      submitting.current ||
      !active.current ||
      rendered !== revision.current
    )
      return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const { data, error } = await supabase.auth.getUser();
      if (!active.current) return;
      if (error || !data.user) throw new Error("AUTH_UNAVAILABLE");
      if (data.user.id !== user.id) {
        changeCode("");
        setError(d.mfa.changed);
        return;
      }
      const current = choices(data.user);
      if (
        !selected ||
        !current.includes(selected) ||
        devices.length !== current.length ||
        devices.some((id, i) => id !== current[i])
      ) {
        setDevices(current);
        setSelected(current[0]);
        changeCode("");
        setError(d.mfa.changed);
        return;
      }
      const result = await supabase.auth.mfa.challengeAndVerify({
        factorId: selected,
        code,
      });
      if (!active.current) return;
      if (result.error) setError(d.mfa.failed);
      else await refreshAssurance();
    } catch {
      if (active.current) setError(d.login.offline);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <Screen brand title={d.mfa.title} intro={d.mfa.intro}>
      <Card>
        {devices.length > 1 &&
          devices.map((id, index) => (
            <Choice
              key={id}
              role="radio"
              label={d.mfa.device + " " + (index + 1)}
              selected={selected === id}
              disabled={busy}
              onPress={() => {
                if (submitting.current || selected === id) return;
                setSelected(id);
                changeCode("");
                setError("");
              }}
            />
          ))}
        <Field
          label={d.mfa.code}
          value={code}
          onChangeText={(v) => changeCode(v.replace(/\D/g, "").slice(0, 6))}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          onSubmitEditing={submit}
        />
        {error ? <Message tone="error">{error}</Message> : null}
        <Button
          label={d.mfa.submit}
          busy={busy}
          disabled={!complete}
          onPress={submit}
        />
      </Card>
      <Button
        label={d.mfa.cancel}
        variant="secondary"
        disabled={busy}
        onPress={async () => {
          if (submitting.current || !active.current) return;
          submitting.current = true;
          setBusy(true);
          changeCode("");
          setError("");
          try {
            await signOut();
          } catch {
            if (!active.current) return;
            submitting.current = false;
            setBusy(false);
            setError(d.login.offline);
          }
        }}
      />
    </Screen>
  );
}
