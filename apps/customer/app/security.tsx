/**
 * Sign-in & security: the e-mail address and password the account signs in
 * with, where it is signed in, and the privacy controls (download or delete).
 */
import React, { useState } from "react";
import { Platform, ScrollView, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useMutation, useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { useStartChangeEmail, useStartPasswordRecovery } from "@convex-dev/auth/methods/email-password/react";
import { api } from "../lib/api";
import { authApi, useSession, type Me } from "../lib/auth";
import { errorCode, errorMessage, userErrorMessage } from "../lib/errors";
import { useTheme } from "../theme/theme";
import { useT } from "../lib/i18n";
import { rememberReturnTo } from "../lib/nav";
import { LoadingBlock, SignInPrompt } from "../components/Gate";
import { Field, Notice, TextLink, ToggleRow } from "../components/forms";
import { PageHeader } from "../components/PageHeader";
import { Body, Button, Card, Heading, Pill } from "../components/ui";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

function Section({ icon, title, children }: { icon: IconName; title: string; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Ionicons name={icon} size={20} color={t.colors.text.ink} />
        <Heading level={3}>{title}</Heading>
      </View>
      {children}
    </Card>
  );
}

function ago(timestamp: number): string {
  const minutes = Math.max(0, Math.round((Date.now() - timestamp) / 60_000));
  if (minutes < 2) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

/** Send a link to choose a password — for an account that has none yet. */
function SetPassword({ me }: { me: Me }) {
  const { t: tr } = useT();
  const { startPasswordRecovery, pending } = useStartPasswordRecovery(authApi);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    if (me.email === null) return;
    setError(null);
    const result = await startPasswordRecovery({ email: me.email });
    if (result.success) setSentTo(result.sentTo);
    else setError(userErrorMessage(tr, result.userError));
  };
  return (
    <View style={{ gap: 10 }}>
      <Body size="bodySm">{tr("ac_setPasswordBody")}</Body>
      {sentTo !== null ? <Notice tone="success">{tr("ac_passwordResetSent", { email: sentTo })}</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button label={tr("ac_setPassword")} icon="key-outline" variant="secondary" onPress={send} loading={pending} disabled={me.email === null} style={{ height: 48 }} />
    </View>
  );
}

function ChangePassword() {
  const { t: tr } = useT();
  const changePassword = useMutation(authApi.changePassword);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [signOutOthers, setSignOutOthers] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      const result = await changePassword({ currentPassword: current, newPassword: next, signOutOtherSessions: signOutOthers });
      if (result.success) {
        setDone(true);
        setCurrent("");
        setNext("");
      } else setError(userErrorMessage(tr, result.userError));
    } catch (cause) {
      setError(errorMessage(tr, cause));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 12 }}>
      <Field label={tr("au_currentPassword")} icon="lock-closed-outline" secret value={current} onChangeText={setCurrent} autoComplete="current-password" textContentType="password" />
      <Field label={tr("au_newPassword")} icon="key-outline" secret value={next} onChangeText={setNext} hint={tr("au_passwordHint")} autoComplete="new-password" textContentType="newPassword" />
      <ToggleRow label={tr("ac_signOutOthers")} value={signOutOthers} onChange={setSignOutOthers} />
      {error ? <Notice tone="error">{error}</Notice> : null}
      {done ? <Notice tone="success">{tr("ac_passwordChanged")}</Notice> : null}
      <Button label={tr("ac_changePassword")} variant="secondary" onPress={submit} loading={busy} disabled={current === "" || next === ""} style={{ height: 48 }} />
    </View>
  );
}

function ChangeEmail() {
  const { t: tr } = useT();
  const { startChangeEmail, pending } = useStartChangeEmail(authApi);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const submit = async () => {
    setError(null);
    const address = email.trim();
    const result = await startChangeEmail({ newEmail: address, currentPassword: password });
    if (result.success) {
      setSentTo(address);
      setOpen(false);
      setPassword("");
    } else setError(userErrorMessage(tr, result.userError));
  };
  if (!open) {
    return (
      <View style={{ gap: 8 }}>
        {sentTo !== null ? <Notice tone="success">{tr("au_checkInboxChange", { email: sentTo })}</Notice> : null}
        <TextLink align="left" label={tr("ac_changeEmail")} onPress={() => setOpen(true)} />
      </View>
    );
  }
  return (
    <View style={{ gap: 12 }}>
      <Field label={tr("ac_newEmail")} icon="mail-outline" value={email} onChangeText={setEmail} keyboardType="email-address" inputMode="email" autoComplete="email" placeholder={tr("au_emailPlaceholder")} />
      <Field label={tr("au_currentPassword")} icon="lock-closed-outline" secret value={password} onChangeText={setPassword} autoComplete="current-password" />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Button label={tr("continue")} onPress={submit} loading={pending} disabled={email.trim() === "" || password === ""} style={{ flex: 1, height: 48 }} />
        <Button label={tr("cancel")} variant="secondary" onPress={() => setOpen(false)} style={{ flex: 1, height: 48 }} />
      </View>
    </View>
  );
}

function Devices() {
  const t = useTheme();
  const { t: tr } = useT();
  const sessions = useQuery(api.users.mySessions, {});
  const signOutEverywhere = useMutation(api.users.signOutEverywhere);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endAll = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await signOutEverywhere({}); // this session ends too: the app returns to its signed-out state
    } catch (cause) {
      setError(errorMessage(tr, cause));
      setBusy(false);
    }
  };
  if (sessions === undefined) return <LoadingBlock />;
  return (
    <View style={{ gap: 10 }}>
      <Body size="bodySm">{tr("ac_devicesCount", { count: sessions.length })}</Body>
      {sessions.map((session, index) => (
        <View key={index} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Ionicons name="phone-portrait-outline" size={18} color={t.colors.text.secondary} />
          <Body size="bodySm" color={t.colors.text.ink} style={{ flex: 1 }}>
            {tr("ac_lastActive", { when: ago(session.lastActiveAt) })}
          </Body>
          {session.current ? <Pill label={tr("ac_thisDevice")} bg={t.colors.success.pillBg} color={t.colors.success.pillText} /> : null}
        </View>
      ))}
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button label={tr("ac_signOutEverywhere")} icon="log-out-outline" variant="secondary" onPress={endAll} loading={busy} style={{ height: 48 }} />
      <Body size="caption">{tr("ac_signOutEverywhereBody")}</Body>
    </View>
  );
}

function Privacy({ me }: { me: Me }) {
  const { t: tr } = useT();
  const router = useRouter();
  const { signOut } = useAuthActions();
  const exportMyData = useMutation(api.privacy.exportMyData);
  const deleteMyAccount = useMutation(api.privacy.deleteMyAccount);
  const [busy, setBusy] = useState<"export" | "delete" | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [needsFreshSignIn, setNeedsFreshSignIn] = useState(false);

  const download = async () => {
    if (busy !== null) return;
    setBusy("export");
    setError(null);
    try {
      const data = await exportMyData({});
      setSummary(`${data.reservations.length} bookings · ${data.payments.length} payments · ${data.reviews.length} reviews · ${data.addresses.length} addresses`);
      if (Platform.OS === "web") {
        const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = "my-data.json";
        link.click();
        URL.revokeObjectURL(url);
      }
    } catch (cause) {
      setError(errorMessage(tr, cause));
    } finally {
      setBusy(null);
    }
  };

  const erase = async () => {
    if (busy !== null) return;
    setBusy("delete");
    setError(null);
    try {
      await deleteMyAccount({});
      router.replace("/home"); // the session ended with the account
    } catch (cause) {
      // Erasing asks for a sign-in from the last few minutes: a session left
      // open on a shared device must not be enough.
      if (errorCode(cause) === "RECENT_SIGN_IN_REQUIRED") setNeedsFreshSignIn(true);
      setError(errorMessage(tr, cause));
      setBusy(null);
    }
  };

  const signInAgain = async () => {
    rememberReturnTo("/security");
    await signOut();
    router.replace("/signin");
  };

  return (
    <View style={{ gap: 10 }}>
      <Body size="bodySm">{tr("ac_privacyBody")}</Body>
      <Button label={tr("ac_export")} icon="download-outline" variant="secondary" onPress={download} loading={busy === "export"} style={{ height: 48 }} />
      {summary ? <Body size="bodySm">{tr("ac_exported", { summary })}</Body> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      {needsFreshSignIn ? <Button label={tr("au_signIn")} icon="log-in-outline" onPress={signInAgain} style={{ height: 48 }} /> : null}
      {me.isDemo ? (
        <Notice tone="info">{tr("ac_demoLocked")}</Notice>
      ) : !confirming ? (
        <TextLink align="left" label={tr("ac_delete")} onPress={() => setConfirming(true)} />
      ) : (
        <View style={{ gap: 10, backgroundColor: "#FBE0E0", borderRadius: 14, padding: 14 }}>
          <Body size="bodySm" color="#9A2C2C" weight="700">
            {tr("ac_deleteWarning")}
          </Body>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button label={tr("ac_deleteConfirm")} variant="secondary" onPress={erase} loading={busy === "delete"} style={{ flex: 1, height: 46 }} />
            <Button label={tr("ac_deleteKeep")} onPress={() => setConfirming(false)} disabled={busy !== null} style={{ flex: 1, height: 46 }} />
          </View>
        </View>
      )}
    </View>
  );
}

export default function Security() {
  const t = useTheme();
  const { t: tr } = useT();
  const session = useSession();
  const me = session.user;
  const hasPassword = me?.signInMethods.includes("emailPassword") === true;

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
      <PageHeader title={tr("ac_security")} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: 48, gap: 16 }} showsVerticalScrollIndicator={false}>
        {session.status === "loading" ? <LoadingBlock /> : null}
        {session.status === "signedOut" ? <SignInPrompt icon="shield-checkmark-outline" body={tr("g_profile")} returnTo="/security" /> : null}
        {me !== null ? (
          <>
            {me.isDemo ? <Notice tone="info">{tr("ac_demoLocked")}</Notice> : null}

            <Section icon="mail-outline" title={tr("ac_emailAddress")}>
              <Body color={t.colors.text.ink} weight="700">
                {me.email ?? "—"}
              </Body>
              {me.isDemo ? null : hasPassword ? <ChangeEmail /> : <Body size="bodySm">{tr("ac_emailChangeNeedsPassword")}</Body>}
            </Section>

            {me.isDemo ? null : (
              <Section icon="key-outline" title={tr("au_password")}>
                {hasPassword ? <ChangePassword /> : <SetPassword me={me} />}
              </Section>
            )}

            <Section icon="phone-portrait-outline" title={tr("ac_devices")}>
              <Devices />
            </Section>

            <Section icon="shield-checkmark-outline" title={tr("ac_privacy")}>
              <Privacy me={me} />
            </Section>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}
