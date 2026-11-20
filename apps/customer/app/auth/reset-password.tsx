/** Opened from the "reset your password" e-mail: choose a new password and be signed in. */
import React, { useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCompletePasswordRecovery } from "@convex-dev/auth/methods/email-password/react";
import { authApi } from "../../lib/auth";
import { userErrorMessage } from "../../lib/errors";
import { useT } from "../../lib/i18n";
import { takeReturnTo } from "../../lib/nav";
import { AuthShell } from "../../components/AuthShell";
import { LinkProblem, NoCode, Working } from "../../components/authPages";
import { Field, Notice } from "../../components/forms";
import { Button } from "../../components/ui";

function Reset({ emailCode }: { emailCode: string }) {
  const router = useRouter();
  const { t: tr } = useT();
  const state = useCompletePasswordRecovery(authApi, { emailCode });
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (state.status === "complete") router.replace(takeReturnTo());
  }, [state.status, router]);

  if (state.status === "error") {
    return <LinkProblem userError={state.userError} retryLabel={tr("au_resetRequestTitle")} onRetry={() => router.replace("/auth/forgot")} />;
  }
  if (state.status !== "ready") return <Working label={tr("au_signingIn")} />;

  const submit = async () => {
    if (state.pending) return;
    setError(null);
    const result = await state.completePasswordRecovery({ newPassword: password });
    if (result.status === "error") setError(userErrorMessage(tr, result.userError));
  };

  return (
    <AuthShell title={tr("au_resetTitle")} onClose={() => router.replace("/signin")}>
      <Field
        label={tr("au_newPassword")}
        icon="lock-closed-outline"
        secret
        value={password}
        onChangeText={setPassword}
        hint={tr("au_passwordHint")}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button label={tr("au_savePassword")} onPress={submit} loading={state.pending} />
    </AuthShell>
  );
}

export default function ResetPage() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  return typeof code === "string" && code !== "" ? <Reset emailCode={code} /> : <NoCode />;
}
