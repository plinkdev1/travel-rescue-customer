import React, { useState } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { useMutation, useQuery } from "convex/react";
import { api, type Id } from "../../lib/api";
import { useTheme } from "../../theme/theme";
import { useSession } from "../../lib/auth";
import { errorMessage } from "../../lib/errors";
import { useT } from "../../lib/i18n";
import { LoadingBlock, SignInPrompt } from "../../components/Gate";
import { Notice } from "../../components/forms";
import { PageHeader } from "../../components/PageHeader";
import { Body, Button, Card, Heading, IconButton, Pill } from "../../components/ui";
import MapView from "../../components/Map/MapView";
import { CustodyTimeline } from "../../components/CustodyTimeline";
import { formatMoney } from "../../lib/format";
import { useStatusLabel } from "../../lib/status";

const DEPOSIT_LABEL: Record<string, string> = {
  held: "Held · refundable", captured: "Captured", released: "Released", none: "—",
};

/** The multi-party path of the kit (handler → deliver/return → service) + the
 *  deposit state — surfaces the E10/E12/E5 economy to the traveller. */
function JourneyCard({
  journey,
  deposit,
  fulfillmentMode,
}: {
  journey: any;
  deposit: { minor: number; currency: string; state: string };
  fulfillmentMode: string;
}) {
  const t = useTheme();
  const steps: { icon: any; label: string; value: string }[] = [];
  if (journey.handoverName) steps.push({ icon: "storefront", label: "Collect from", value: journey.handoverName });
  if (fulfillmentMode === "delivery" && journey.deliveryDriverName)
    steps.push({ icon: "bicycle", label: "Delivered by", value: journey.deliveryDriverName });
  if (journey.returnPointName || journey.returnRegionName)
    steps.push({
      icon: "return-down-back",
      label: journey.crossCity ? "Return in (another city)" : "Return at",
      value: journey.returnPointName ?? journey.returnRegionName,
    });
  if (journey.servicerName) steps.push({ icon: "sparkles", label: "Serviced by", value: journey.servicerName });

  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Heading level={3}>Your journey</Heading>
        <Pill
          label={`Deposit ${DEPOSIT_LABEL[deposit.state] ?? deposit.state}`}
          bg={deposit.state === "held" ? t.colors.surface.lavender : t.colors.surface.muted}
          color={t.colors.text.ink}
        />
      </View>
      {steps.length === 0 ? (
        <Body size="bodySm">Your kit route will appear here once it&apos;s assigned.</Body>
      ) : (
        steps.map((s, i) => (
          <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: 999,
                backgroundColor: t.colors.surface.lavender,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name={s.icon} size={18} color={t.colors.accent.plum} />
            </View>
            <View style={{ flex: 1 }}>
              <Body size="caption" weight="800" color={t.colors.text.secondary}>
                {s.label.toUpperCase()}
              </Body>
              <Body size="bodySm" weight="700" color={t.colors.text.ink} numberOfLines={1}>
                {s.value}
              </Body>
            </View>
          </View>
        ))
      )}
    </Card>
  );
}

/** Tip-your-driver control — appears on delivery reservations once the kit has
 *  been delivered. Presets call `reservations.tipDriver`; amounts are integer
 *  minor units, and the tip goes to the driver who made the delivery. */
function TipCard({ reservationId, currency }: { reservationId: Id<"reservations">; currency: string }) {
  const t = useTheme();
  const { t: tr } = useT();
  const tip = useMutation(api.reservations.tipDriver);
  const [busy, setBusy] = useState<number | null>(null);
  const [sentMinor, setSentMinor] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const presets = [200, 500, 1000];

  const sendTip = async (amountMinor: number) => {
    if (busy !== null) return;
    setBusy(amountMinor);
    setError(null);
    try {
      const res = await tip({ reservationId, amountMinor });
      setSentMinor(res.tipMinor);
    } catch (cause) {
      setError(errorMessage(tr, cause));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Ionicons name="heart-outline" size={20} color={t.colors.accent.plum} />
        <Heading level={3}>Tip your driver</Heading>
      </View>
      <Body size="bodySm">Say thanks for a great delivery — 100% goes to your driver.</Body>
      {sentMinor > 0 ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Ionicons name="checkmark-circle" size={18} color={t.colors.success.text} />
          <Body size="bodySm" color={t.colors.success.text} weight="700">
            Thanks — {formatMoney(sentMinor, currency)} sent!
          </Body>
        </View>
      ) : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      <View style={{ flexDirection: "row", gap: 8 }}>
        {presets.map((amt) => (
          <Button
            key={amt}
            label={formatMoney(amt, currency)}
            variant="secondary"
            loading={busy === amt}
            onPress={() => sendTip(amt)}
            style={{ flex: 1, height: 48, paddingHorizontal: 0 }}
          />
        ))}
      </View>
    </Card>
  );
}

export default function Track() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t: tr } = useT();
  const session = useSession();
  const signedIn = session.status === "signedIn";
  const reservationId = id as Id<"reservations">;
  const tracking = useQuery(api.reservations.tracking, signedIn ? { reservationId } : "skip");
  const statusLabel = useStatusLabel();
  const chat = useQuery(api.chat.byReservation, signedIn ? { reservationId } : "skip");
  const send = useMutation(api.chat.send);
  const report = useMutation(api.reports.report);
  const block = useMutation(api.safety.block);
  const [msg, setMsg] = useState("");
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [reported, setReported] = useState<Record<string, boolean>>({});
  const [blocked, setBlocked] = useState<Record<string, boolean>>({});
  const chatState = chat?.state ?? "open";
  const doReport = async (messageId: string) => {
    setChatError(null);
    try {
      await report({ subjectType: "chat_message", subjectId: messageId, reason: "Reported from chat" });
      setReported((p) => ({ ...p, [messageId]: true }));
    } catch (cause) {
      setChatError(errorMessage(tr, cause));
    }
  };
  const doBlock = async (targetUserId: Id<"users">) => {
    setChatError(null);
    try {
      await block({ reservationId, targetUserId });
      setBlocked((p) => ({ ...p, [targetUserId]: true }));
    } catch (cause) {
      setChatError(errorMessage(tr, cause));
    }
  };

  if (session.status === "signedOut") {
    return (
      <View style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
        <PageHeader title="Track your kit" />
        <View style={{ padding: 20 }}>
          <SignInPrompt icon="navigate-outline" body={tr("g_bookings")} returnTo={`/track/${id}`} />
        </View>
      </View>
    );
  }
  if (tracking === undefined) {
    return (
      <View style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
        <PageHeader title="Track your kit" />
        <LoadingBlock />
      </View>
    );
  }

  const center = tracking.moverLocation?.geo ?? tracking.destination ?? tracking.regionCenter ?? { lat: 38.72, lng: -9.14 };
  const markers = [];
  if (tracking.destination) markers.push({ id: "dest", lat: tracking.destination.lat, lng: tracking.destination.lng });
  if (tracking.moverLocation) markers.push({ id: "mover", lat: tracking.moverLocation.geo.lat, lng: tracking.moverLocation.geo.lng });
  const sendMsg = async () => {
    const body = msg.trim();
    if (!body || sending) return;
    setSending(true);
    setChatError(null);
    try {
      await send({ reservationId, body });
      setMsg("");
    } catch (cause) {
      setChatError(errorMessage(tr, cause)); // the text stays in the box to send again
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
      <PageHeader title="Track your kit" />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40, gap: 16 }} showsVerticalScrollIndicator={false}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Heading level={2}>{tracking.tierName}</Heading>
          <Pill label={statusLabel(tracking.status)} bg={t.colors.success.pillBg} color={t.colors.success.pillText} />
        </View>
        {tracking.moverName ? (
          <Body>{tracking.moverKind === "driver" ? "Driver" : "Agent"} <Body weight="800" color={t.colors.text.ink}>{tracking.moverName}</Body> is on the way to {tracking.addressFormatted ?? tracking.spotName ?? "you"}.</Body>
        ) : (
          <Body>{tracking.spotName ? `Collect at ${tracking.spotName}.` : "Preparing your kit."}</Body>
        )}

        <Card style={{ padding: 0, overflow: "hidden" }}>
          <View style={{ height: 240 }}>
            <MapView center={center} markers={markers} selectedId={tracking.moverLocation ? "mover" : null} tint={t.colors.brand.primary} />
          </View>
        </Card>

        <JourneyCard journey={tracking.journey} deposit={tracking.deposit} fulfillmentMode={tracking.fulfillmentMode} />

        {/* Tip the driver — delivery reservations with an assigned driver, once underway. */}
        {tracking.fulfillmentMode === "delivery" &&
        tracking.moverKind === "driver" &&
        ["active", "return_initiated", "returned", "completed"].includes(tracking.status) ? (
          <TipCard reservationId={reservationId} currency={tracking.currency} />
        ) : null}

        {/* v2 sealed-custody trail — renders only when custody events exist */}
        <CustodyTimeline reservationId={reservationId} />

        <Card style={{ gap: 12 }}>
          <Heading level={3}>Progress</Heading>
          {[...tracking.timeline].map((tl: any, i: number) => (
            <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Ionicons name="checkmark-circle" size={18} color={t.colors.success.text} />
              <Body size="bodySm" color={t.colors.text.ink} weight="600" style={{ flex: 1 }}>{statusLabel(tl.status)}</Body>
              <Body size="caption">{new Date(tl.at).toLocaleTimeString("en", { hour: "2-digit", minute: "2-digit" })}</Body>
            </View>
          ))}
        </Card>

        <View style={{ gap: 10 }}>
          <Heading level={3}>Chat</Heading>
          <Card style={{ gap: 10 }}>
            {chat && chat.messages.length > 0 ? (
              chat.messages.map((m) => {
                const mine = m.mine;
                return (
                  <View key={m._id} style={{ alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "85%", gap: 4 }}>
                    {!mine ? <Body size="caption">{m.senderName}</Body> : null}
                    <View style={{ backgroundColor: mine ? t.colors.brand.cta : t.colors.surface.muted, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8, opacity: m.hidden ? 0.6 : 1 }}>
                      <Body size="bodySm" color={mine ? "#FFFFFF" : t.colors.text.ink} style={m.hidden ? { fontStyle: "italic" } : undefined}>{m.body ?? "This message was removed."}</Body>
                    </View>
                    {!mine && !m.hidden ? (
                      <View style={{ flexDirection: "row", gap: 14, paddingLeft: 4 }}>
                        {reported[m._id] ? (
                          <Body size="caption" color={t.colors.text.secondary}>Reported ✓</Body>
                        ) : (
                          <Pressable onPress={() => doReport(m._id)}><Body size="caption" color={t.colors.text.secondary}>Report</Body></Pressable>
                        )}
                        {blocked[m.senderUserId] ? (
                          <Body size="caption" color="#9A2C2C">Blocked</Body>
                        ) : (
                          <Pressable onPress={() => doBlock(m.senderUserId)}><Body size="caption" color="#9A2C2C">Block</Body></Pressable>
                        )}
                      </View>
                    ) : null}
                  </View>
                );
              })
            ) : (
              <Body size="bodySm">No messages yet.</Body>
            )}
          </Card>
          {chatError ? <Notice tone="error">{chatError}</Notice> : null}
          {chat?.canPost ? (
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <TextInput value={msg} onChangeText={setMsg} placeholder="Message your agent…" placeholderTextColor={t.colors.text.secondary} style={{ flex: 1, height: 48, borderRadius: 999, paddingHorizontal: 16, backgroundColor: t.colors.surface.muted, color: t.colors.text.ink }} />
              <IconButton icon="send" onPress={sendMsg} bg={sending ? t.colors.surface.muted : t.colors.brand.cta} color="#FFFFFF" />
            </View>
          ) : (
            <Body size="bodySm" color={t.colors.text.secondary} style={{ textAlign: "center", paddingVertical: 8 }}>
              {chatState === "locked" ? "Chat opens once your booking is confirmed." : "This booking is closed — chat is read-only."}
            </Body>
          )}
        </View>
      </ScrollView>
    </View>
  );
}
