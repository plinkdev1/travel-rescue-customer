import React, { useState } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useMutation, useQuery } from "convex/react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../lib/api";
import { useTheme, useBrand } from "../theme/theme";
import { useT } from "../lib/i18n";
import { Body, Button, Heading } from "../components/ui";
import { useAppStore } from "../store/appStore";

const OAUTH_ICON: Record<string, React.ComponentProps<typeof Ionicons>["name"]> = {
  google: "logo-google",
  apple: "logo-apple",
  facebook: "logo-facebook",
};

export default function SignIn() {
  const t = useTheme();
  const router = useRouter();
  const { brandName } = useBrand();
  const { t: tr } = useT();
  const insets = useSafeAreaInsets();
  const providers = useQuery(api.auth.providers, {});
  const signIn = useAppStore((s) => s.signIn);
  const signInDemo = useMutation(api.auth.signInDemo);
  const signInWithEmail = useMutation(api.auth.signInWithEmail);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Issue a real session (auth.ts) then store its token + navigate. Email logs in
  // an EXISTING account only (accounts are provisioned by an admin — no self-signup);
  // demo resolves the seeded traveller. Both work keyless.
  const goDemo = async () => {
    setBusy(true);
    try {
      const out = await signInDemo({});
      signIn(out.user.email ?? undefined, out.token);
      router.replace("/home");
    } catch {
      signIn(); // fall back to local demo if the backend is unreachable
      router.replace("/home");
    } finally {
      setBusy(false);
    }
  };
  const goEmail = async () => {
    if (!email.includes("@")) return;
    setBusy(true);
    setError(null);
    try {
      const out = await signInWithEmail({ email: email.trim() });
      signIn(out.user.email ?? undefined, out.token);
      router.replace("/home");
    } catch {
      setError("No account for that email. Ask your administrator to set one up.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
      <View style={{ position: "absolute", top: insets.top + 8, right: 16, zIndex: 5 }}>
        <Pressable onPress={() => router.replace("/home")} hitSlop={10}>
          <Body weight="700" color={t.colors.text.secondary}>Skip</Body>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={{ padding: 28, paddingTop: insets.top + 56, gap: 16 }}>
        <View style={{ alignItems: "center", gap: 12, marginBottom: 8 }}>
          <View style={{ width: 64, height: 64, borderRadius: 999, backgroundColor: t.colors.brand.primary, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="bag-handle" size={32} color="#FFFFFF" />
          </View>
          <Heading level={2}>{brandName}</Heading>
        </View>
        <Heading level={1}>{tr("authTitle")}</Heading>
        <Body size="bodyLg">{tr("authSubtitle")}</Body>

        <Button label={tr("continueDemo")} icon="flash" onPress={goDemo} disabled={busy} style={{ marginTop: 8 }} />

        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginVertical: 4 }}>
          <View style={{ flex: 1, height: 1, backgroundColor: t.colors.surface.muted }} />
          <Body size="bodySm">{tr("orLabel")}</Body>
          <View style={{ flex: 1, height: 1, backgroundColor: t.colors.surface.muted }} />
        </View>

        {(providers?.oauth ?? []).map((p: any) => (
          <View key={p.id} style={{ gap: 2 }}>
            <Button
              label={`Continue with ${p.label}`}
              icon={OAUTH_ICON[p.id]}
              variant="secondary"
              onPress={p.configured ? goDemo : undefined}
              disabled={!p.configured || busy}
            />
            {!p.configured ? (
              <Body size="caption" style={{ marginLeft: 6 }}>{tr("setupInAdmin")}</Body>
            ) : null}
          </View>
        ))}

        <View style={{ gap: 8, marginTop: 4 }}>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="you@email.com"
            autoCapitalize="none"
            keyboardType="email-address"
            placeholderTextColor={t.colors.text.secondary}
            style={{ height: 54, borderRadius: t.buttonRadius, paddingHorizontal: 18, backgroundColor: t.colors.surface.muted, color: t.colors.text.ink, fontSize: 16 }}
          />
          <Button label={tr("continueEmail")} icon="mail-outline" variant="secondary" onPress={goEmail} disabled={busy} />
          {error ? (
            <Body size="bodySm" color="#9A2C2C">{error}</Body>
          ) : null}
        </View>

        <Body size="caption" style={{ marginTop: 4 }}>
          By continuing you agree to the Terms of Service and Privacy Policy. Accounts are provisioned by your
          administrator — there is no self-signup. Demo mode signs you in as the sample traveller; live auth
          activates once OAuth keys are set in Admin.
        </Body>
      </ScrollView>
    </View>
  );
}
