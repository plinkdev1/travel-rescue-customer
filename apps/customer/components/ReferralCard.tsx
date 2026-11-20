/**
 * Refer & earn card for the profile screen. Shows the traveller's own code,
 * how many friends they've invited and how much credit they've earned
 * (`api.referral.myReferral`), with a copy-code action and an input that
 * redeems a friend's code (`api.referral.redeem`) with success / error feedback.
 *
 * Money is integer minor units → display via `formatMoney`. Clipboard uses the
 * web API (the demo is a web export); native falls back to a no-op so the code
 * stays visible for manual copy.
 */
import React, { useState } from "react";
import { Platform, Pressable, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { api } from "../lib/api";
import { errorMessage } from "../lib/errors";
import { useTheme } from "../theme/theme";
import { useT } from "../lib/i18n";
import { Body, Button, Card, Heading } from "./ui";
import { formatMoney } from "../lib/format";

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    const nav = (globalThis as any)?.navigator;
    if (Platform.OS === "web" && nav?.clipboard?.writeText) {
      await nav.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through — code stays on screen for manual copy
  }
  return false;
}

/** The signed-in person's referral code, and a box to redeem a friend's. */
export function ReferralCard() {
  const t = useTheme();
  const { t: tr } = useT();
  const data = useQuery(api.referral.myReferral, {});
  const redeem = useMutation(api.referral.redeem);

  const [copied, setCopied] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const onCopy = async () => {
    if (!data?.code) return;
    const ok = await copyToClipboard(data.code);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    }
  };

  const onRedeem = async () => {
    const trimmed = code.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await redeem({ code: trimmed });
      if (res.ok) {
        setSuccess(`${tr("redeemSuccess")} ${formatMoney(res.creditMinor, res.currency)}`);
        setCode("");
      } else {
        setError("That referral code isn't valid.");
      }
    } catch (e) {
      // The backend says why in plain words for the cases a person can act on
      // (already redeemed, your own code); anything else gets the general sentence.
      const message = e instanceof ConvexError && typeof (e.data as { message?: unknown })?.message === "string" ? (e.data as { message: string }).message : errorMessage(tr, e);
      setError(message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ marginTop: 14, gap: 12, backgroundColor: t.colors.surface.lavender }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Ionicons name="gift-outline" size={20} color={t.colors.accent.plum} />
        <Heading level={3}>{tr("referEarn")}</Heading>
      </View>
      <Body size="bodySm">{tr("referBlurb")}</Body>

      {/* Own code + copy */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View
          style={{
            flex: 1,
            borderRadius: 999,
            borderWidth: 1.5,
            borderColor: t.colors.accent.plum,
            borderStyle: "dashed",
            paddingHorizontal: 14,
            paddingVertical: 10,
            backgroundColor: t.colors.surface.page,
          }}
        >
          <Body size="caption" color={t.colors.text.secondary} weight="700">
            {tr("referYourCode")}
          </Body>
          <Body weight="800" color={t.colors.accent.plum}>
            {data?.code ?? "…"}
          </Body>
        </View>
        <Pressable
          onPress={onCopy}
          disabled={!data?.code}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 14,
            paddingVertical: 12,
            borderRadius: 999,
            backgroundColor: t.colors.brand.cta,
            opacity: data?.code ? 1 : 0.5,
          }}
        >
          <Ionicons name={copied ? "checkmark" : "copy-outline"} size={16} color="#FFFFFF" />
          <Body weight="800" color="#FFFFFF">
            {copied ? tr("copied") : tr("copyCode")}
          </Body>
        </Pressable>
      </View>

      {/* Earned summary */}
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1, borderRadius: 14, backgroundColor: t.colors.surface.page, padding: 12 }}>
          <Heading level={3} color={t.colors.text.ink}>
            {data?.invitedCount ?? 0}
          </Heading>
          <Body size="caption">{tr("friendsInvited")}</Body>
        </View>
        <View style={{ flex: 1, borderRadius: 14, backgroundColor: t.colors.surface.page, padding: 12 }}>
          <Heading level={3} color={t.colors.text.ink}>
            {formatMoney(data?.earnedMinor ?? 0, data?.currency ?? "EUR")}
          </Heading>
          <Body size="caption">{tr("creditEarned")}</Body>
        </View>
      </View>

      {/* Redeem a friend's code */}
      <View style={{ gap: 8 }}>
        <Body size="bodySm" weight="700" color={t.colors.text.ink}>
          {tr("haveACode")}
        </Body>
        <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
          <TextInput
            value={code}
            onChangeText={setCode}
            autoCapitalize="characters"
            placeholder={tr("enterCode")}
            placeholderTextColor={t.colors.text.secondary}
            style={{
              flex: 1,
              minWidth: 0,
              height: 48,
              borderRadius: 12,
              paddingHorizontal: 14,
              backgroundColor: t.colors.surface.page,
              color: t.colors.text.ink,
              fontSize: 16,
              fontWeight: "700",
            }}
          />
          <Button label={tr("redeem")} onPress={onRedeem} disabled={!code.trim() || busy} loading={busy} style={{ height: 48, paddingHorizontal: 18, flexShrink: 0 }} />
        </View>
        {success ? (
          <Body size="bodySm" color={t.colors.success.text} weight="700">
            {success}
          </Body>
        ) : null}
        {error ? (
          <Body size="bodySm" color="#9A2C2C" weight="700">
            {error}
          </Body>
        ) : null}
      </View>
    </Card>
  );
}
