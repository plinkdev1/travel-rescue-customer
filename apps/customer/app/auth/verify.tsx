/** Opened from the "confirm your address" e-mail: finishes sign-up and signs the person in. */
import React, { useEffect } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCompleteSignUpWithEmailPassword } from "@convex-dev/auth/methods/email-password/react";
import { authApi } from "../../lib/auth";
import { useT } from "../../lib/i18n";
import { takeReturnTo } from "../../lib/nav";
import { LinkProblem, NoCode, Working } from "../../components/authPages";

function Verify({ emailCode }: { emailCode: string }) {
  const router = useRouter();
  const { t: tr } = useT();
  const state = useCompleteSignUpWithEmailPassword(authApi, { emailCode });
  useEffect(() => {
    if (state.status === "complete") router.replace(takeReturnTo());
  }, [state.status, router]);
  if (state.status === "error") {
    return <LinkProblem userError={state.userError} retryLabel={tr("au_createAccount")} onRetry={() => router.replace({ pathname: "/signin", params: { mode: "create" } })} />;
  }
  return <Working label={tr("au_verifying")} />;
}

export default function VerifyPage() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  return typeof code === "string" && code !== "" ? <Verify emailCode={code} /> : <NoCode />;
}
