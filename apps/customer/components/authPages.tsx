/**
 * Shared pieces for the pages that e-mailed links open (`app/auth/…`).
 */
import React from "react";
import { ActivityIndicator, View } from "react-native";
import { useRouter } from "expo-router";
import { useTheme } from "../theme/theme";
import { useT } from "../lib/i18n";
import { userErrorMessage, type UserError } from "../lib/errors";
import { AuthShell } from "./AuthShell";
import { Notice } from "./forms";
import { Body, Button } from "./ui";

/** "Working on it" — shown while a link is being checked. */
export function Working({ label }: { label: string }) {
  const t = useTheme();
  return (
    <AuthShell title={label}>
      <View style={{ paddingVertical: 24, alignItems: "center" }}>
        <ActivityIndicator size="large" color={t.colors.brand.cta} />
      </View>
    </AuthShell>
  );
}

/** A link that could not be used, with the way forward. */
export function LinkProblem({ userError, retryLabel, onRetry }: { userError: UserError; retryLabel?: string; onRetry?: () => void }) {
  const router = useRouter();
  const { t: tr } = useT();
  return (
    <AuthShell title={tr("au_linkProblemTitle")}>
      <Notice tone="error">{userErrorMessage(tr, userError)}</Notice>
      <Button label={retryLabel ?? tr("au_backToSignIn")} onPress={onRetry ?? (() => router.replace("/signin"))} />
    </AuthShell>
  );
}

/** A link with no code in it at all. */
export function NoCode() {
  return <LinkProblem userError={{ error: "INVALID_CHALLENGE" }} />;
}

export function Done({ title, body, onContinue }: { title: string; body?: string; onContinue: () => void }) {
  const { t: tr } = useT();
  return (
    <AuthShell title={title}>
      {body ? <Body size="bodyLg">{body}</Body> : null}
      <Button label={tr("continue")} onPress={onContinue} />
    </AuthShell>
  );
}
