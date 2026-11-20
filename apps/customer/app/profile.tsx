/**
 * Profile tab: who is signed in, their wallet and referral code, and the way to
 * everything about the account. Signed out, it invites the visitor to sign in
 * and still offers the settings that need no account.
 */
import React, { useState } from "react";
import { Image, Pressable, ScrollView, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useMutation, useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { locales } from "@rebound/i18n";
import { api, type Id } from "../lib/api";
import { useSession } from "../lib/auth";
import { errorMessage } from "../lib/errors";
import { useBrand, useTheme } from "../theme/theme";
import { useT } from "../lib/i18n";
import { APP_VERSION } from "../lib/version";
import { AppHeader } from "../components/AppHeader";
import { LoadingBlock, SignInPrompt } from "../components/Gate";
import { Notice } from "../components/forms";
import { Body, Button, Card, Heading, Pill } from "../components/ui";
import { formatMoney } from "../lib/format";
import { useAppStore } from "../store/appStore";
import { ReferralCard } from "../components/ReferralCard";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

function Row({ icon, label, value, onPress }: { icon: IconName; label: string; value?: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="link" style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 16 }}>
      <Ionicons name={icon} size={22} color={t.colors.text.ink} />
      <Body size="bodyLg" color={t.colors.text.ink} weight="600" style={{ flex: 1 }}>
        {label}
      </Body>
      {value ? <Body>{value}</Body> : null}
      <Ionicons name="chevron-forward" size={18} color={t.colors.text.secondary} />
    </Pressable>
  );
}

const ROLE_NAMES: Record<string, string> = {
  owner: "an owner",
  admin: "an administrator",
  merchant: "a brand partner",
  spot_owner: "a spot owner",
  agent: "an agent",
  driver: "a driver",
  servicer: "a servicer",
  host: "a host",
  platform_admin: "platform staff",
};
const APP_NAMES: Record<string, string> = { admin: "Admin", ops: "Operations", partner: "Partner", driver: "Driver", servicer: "Servicer", customer: "traveller" };

/** Invitations waiting for the signed-in person's e-mail address. */
function Invitations() {
  const t = useTheme();
  const { t: tr } = useT();
  const invitations = useQuery(api.invitations.mine, {});
  const accept = useMutation(api.invitations.accept);
  const decline = useMutation(api.invitations.decline);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<string | null>(null);

  const act = async (invitationId: Id<"invitations">, action: "accept" | "decline") => {
    if (busy !== null) return;
    setBusy(invitationId);
    setError(null);
    try {
      if (action === "accept") {
        const result = await accept({ invitationId });
        setAccepted(tr("ac_invitationAccepted", { app: APP_NAMES[result.app] ?? result.app }));
      } else {
        await decline({ invitationId });
      }
    } catch (cause) {
      setError(errorMessage(tr, cause));
    } finally {
      setBusy(null);
    }
  };

  if (accepted !== null) return <Notice tone="success" style={{ marginTop: 12 }}>{accepted}</Notice>;
  if (invitations === undefined || invitations.length === 0) return null;
  return (
    <View style={{ gap: 10, marginTop: 12 }}>
      {invitations.map((invitation) => {
        const roles = [...invitation.roles.map((r) => ROLE_NAMES[r] ?? r), ...invitation.customRoleKeys].join(", ");
        const blockedKey = invitation.blocked === null ? null : (`ac_invitationBlocked_${invitation.blocked}` as Parameters<typeof tr>[0]);
        return (
          <Card key={invitation._id} style={{ gap: 10, backgroundColor: t.colors.surface.lavender }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Ionicons name="mail-open-outline" size={20} color={t.colors.accent.plum} />
              <Heading level={3}>{tr("ac_invitations")}</Heading>
            </View>
            <Body color={t.colors.text.ink}>{tr("ac_invitationBody", { brand: invitation.tenantName, roles })}</Body>
            {blockedKey !== null ? <Notice tone="error">{tr(blockedKey)}</Notice> : null}
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button label={tr("ac_accept")} onPress={() => act(invitation._id, "accept")} loading={busy === invitation._id} disabled={invitation.blocked !== null} style={{ flex: 1, height: 46 }} />
              <Button label={tr("ac_decline")} variant="secondary" onPress={() => act(invitation._id, "decline")} disabled={busy !== null} style={{ flex: 1, height: 46 }} />
            </View>
          </Card>
        );
      })}
      {error ? <Notice tone="error">{error}</Notice> : null}
    </View>
  );
}

export default function Profile() {
  const t = useTheme();
  const { t: tr } = useT();
  const router = useRouter();
  const { brandName } = useBrand();
  const session = useSession();
  const { signOut } = useAuthActions();
  const mapsProvider = useAppStore((s) => s.mapsProvider);
  const locale = useAppStore((s) => s.locale);
  const [signingOut, setSigningOut] = useState(false);
  const me = session.user;

  const doSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
    }
  };

  const initials = (me?.name ?? me?.email ?? "T")
    .split(/[\s@.]+/)
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
      <AppHeader active="profile" />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48 }} showsVerticalScrollIndicator={false}>
        {session.status === "loading" ? <LoadingBlock /> : null}
        {session.status === "signedOut" ? <SignInPrompt icon="person-outline" body={tr("g_profile")} returnTo="/profile" /> : null}

        {me !== null ? (
          <>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 8 }}>
              <View style={{ width: 64, height: 64, borderRadius: 999, backgroundColor: t.colors.surface.lavender, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
                {me.avatarUrl ? (
                  <Image source={{ uri: me.avatarUrl }} style={{ width: 64, height: 64 }} resizeMode="cover" accessibilityLabel="Your photo" />
                ) : (
                  <Heading level={2} color={t.colors.accent.plum}>
                    {initials}
                  </Heading>
                )}
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Heading level={2} numberOfLines={1}>
                  {me.name ?? "Traveller"}
                </Heading>
                <Body size="bodySm" numberOfLines={1}>
                  {me.email ?? tr("ac_signedInAs")}
                </Body>
              </View>
              {me.isDemo ? <Pill label={tr("ac_demoBadge")} bg={t.colors.surface.lavender} color={t.colors.accent.plum} /> : null}
            </View>

            <Invitations />

            <Card style={{ flexDirection: "row", alignItems: "center", gap: 14, marginTop: 12, backgroundColor: t.colors.brand.primary }}>
              <Ionicons name="wallet-outline" size={26} color={t.colors.brand.onPrimary} />
              <View style={{ flex: 1 }}>
                <Body size="bodySm" color={t.colors.surface.lavender}>
                  {tr("walletCredit")}
                </Body>
                <Heading level={2} color={t.colors.brand.onPrimary}>
                  {formatMoney(me.walletCreditMinor, me.walletCurrency)}
                </Heading>
              </View>
            </Card>

            <ReferralCard />

            <Heading level={3} style={{ marginTop: 22 }}>
              {tr("ac_account")}
            </Heading>
            <Row icon="person-circle-outline" label={tr("ac_personal")} onPress={() => router.push("/account")} />
            <Row icon="shield-checkmark-outline" label={tr("ac_security")} onPress={() => router.push("/security")} />
          </>
        ) : null}

        <Heading level={3} style={{ marginTop: 22 }}>
          {tr("ac_preferences")}
        </Heading>
        <Row icon="language-outline" label={tr("language")} value={locales.find((l) => l.code === locale)?.name ?? locale} onPress={() => router.push("/settings")} />
        <Row icon="map-outline" label={tr("directions")} value={mapsProvider === "waze" ? "Waze" : "Google Maps"} onPress={() => router.push("/settings")} />
        <Row icon="navigate-circle-outline" label="Guided tours" onPress={() => router.push("/tours")} />
        <Row icon="settings-outline" label={tr("settings")} onPress={() => router.push("/settings")} />

        {me !== null ? <Button label={tr("signOut")} icon="log-out-outline" variant="secondary" onPress={doSignOut} loading={signingOut} style={{ marginTop: 16 }} /> : null}

        <Body size="caption" style={{ textAlign: "center", marginTop: 16 }}>
          {brandName} · v{APP_VERSION}
        </Body>
      </ScrollView>
    </View>
  );
}
