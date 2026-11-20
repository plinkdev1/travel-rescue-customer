/**
 * What a screen that needs an account shows instead of its content: a spinner
 * while the session is being read, and an invitation to sign in when there is
 * none. Browsing never requires an account; these appear only where personal
 * data would be.
 */
import React from "react";
import { ActivityIndicator, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTheme } from "../theme/theme";
import { useT } from "../lib/i18n";
import { rememberReturnTo } from "../lib/nav";
import { Body, Button, Card, Heading } from "./ui";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

export function LoadingBlock() {
  const t = useTheme();
  return (
    <View style={{ paddingVertical: 48, alignItems: "center" }} accessibilityRole="progressbar">
      <ActivityIndicator color={t.colors.brand.cta} />
    </View>
  );
}

/** Go to the sign-in screen and come back to `returnTo` afterwards. */
export function useGoSignIn() {
  const router = useRouter();
  return (returnTo?: string, mode?: "create") => {
    rememberReturnTo(returnTo ?? null);
    router.push(mode === "create" ? { pathname: "/signin", params: { mode: "create" } } : "/signin");
  };
}

export function SignInPrompt({ icon, body, returnTo }: { icon: IconName; body: string; returnTo: string }) {
  const t = useTheme();
  const { t: tr } = useT();
  const goSignIn = useGoSignIn();
  return (
    <Card style={{ alignItems: "center", gap: 10, paddingVertical: 32 }}>
      <View style={{ width: 64, height: 64, borderRadius: 999, backgroundColor: t.colors.surface.lavender, alignItems: "center", justifyContent: "center" }}>
        <Ionicons name={icon} size={30} color={t.colors.accent.plum} />
      </View>
      <Heading level={3}>{tr("g_title")}</Heading>
      <Body style={{ textAlign: "center", maxWidth: 320 }}>{body}</Body>
      <Button label={tr("au_signIn")} icon="log-in-outline" onPress={() => goSignIn(returnTo)} style={{ alignSelf: "stretch", marginTop: 6 }} />
      <Button label={tr("au_createAccount")} variant="ghost" onPress={() => goSignIn(returnTo, "create")} style={{ alignSelf: "stretch", height: 44 }} />
    </Card>
  );
}
