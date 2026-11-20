/** Ask for a link to choose a new password. */
import React, { useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useStartPasswordRecovery } from "@convex-dev/auth/methods/email-password/react";
import { authApi } from "../../lib/auth";
import { userErrorMessage } from "../../lib/errors";
import { useT } from "../../lib/i18n";
import { AuthShell } from "../../components/AuthShell";
import { Field, Notice, TextLink } from "../../components/forms";
import { Body, Button } from "../../components/ui";
import { useTheme } from "../../theme/theme";

export default function Forgot() {
  const t = useTheme();
  const router = useRouter();
  const { t: tr } = useT();
  const params = useLocalSearchParams<{ email?: string }>();
  const { startPasswordRecovery, pending } = useStartPasswordRecovery(authApi);
  const [email, setEmail] = useState(typeof params.email === "string" ? params.email : "");
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const back = () => router.replace("/signin");

  const submit = async () => {
    if (pending) return;
    setError(null);
    const address = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setError(tr("err_INVALID_EMAIL"));
      return;
    }
    const result = await startPasswordRecovery({ email: address });
    if (result.success) setSentTo(address);
    else setError(userErrorMessage(tr, result.userError));
  };

  if (sentTo !== null) {
    return (
      <AuthShell title={tr("au_checkInbox")} onClose={back}>
        <Notice tone="info">
          <Body color={t.colors.accent.plum}>{tr("au_checkInboxReset", { email: sentTo })}</Body>
          <Body size="bodySm" color={t.colors.accent.plum} style={{ marginTop: 6 }}>
            {tr("au_sameDevice")}
          </Body>
        </Notice>
        <Button label={tr("au_backToSignIn")} variant="secondary" onPress={back} />
      </AuthShell>
    );
  }

  return (
    <AuthShell title={tr("au_resetRequestTitle")} subtitle={tr("au_resetRequestBody")} onClose={back}>
      <Field
        label={tr("au_email")}
        icon="mail-outline"
        value={email}
        onChangeText={setEmail}
        placeholder={tr("au_emailPlaceholder")}
        keyboardType="email-address"
        autoComplete="email"
        inputMode="email"
        returnKeyType="send"
        onSubmitEditing={submit}
      />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button label={tr("au_sendResetLink")} icon="paper-plane-outline" onPress={submit} loading={pending} />
      <TextLink label={tr("au_backToSignIn")} onPress={back} />
    </AuthShell>
  );
}
