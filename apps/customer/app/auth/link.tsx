/** Opened from the "sign-in link" e-mail: signs the person in (creating the account on first use). */
import React, { useEffect } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSignInWithEmailMagicLink } from "@convex-dev/auth/methods/email-magic-link/react";
import { authApi } from "../../lib/auth";
import { useT } from "../../lib/i18n";
import { takeReturnTo } from "../../lib/nav";
import { LinkProblem, NoCode, Working } from "../../components/authPages";

function Link({ emailCode }: { emailCode: string }) {
  const router = useRouter();
  const { t: tr } = useT();
  const state = useSignInWithEmailMagicLink(authApi, { emailCode });
  useEffect(() => {
    if (state.status === "complete") router.replace(takeReturnTo());
  }, [state.status, router]);
  if (state.status === "error") return <LinkProblem userError={state.userError} />;
  return <Working label={tr("au_signingIn")} />;
}

export default function LinkPage() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  return typeof code === "string" && code !== "" ? <Link emailCode={code} /> : <NoCode />;
}
