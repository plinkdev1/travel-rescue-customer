import React, { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useMutation, useQuery } from "convex/react";
import { api, type Id } from "../lib/api";
import { useTheme } from "../theme/theme";
import { useT } from "../lib/i18n";
import { useSession } from "../lib/auth";
import { errorMessage } from "../lib/errors";
import { AppHeader } from "../components/AppHeader";
import { LoadingBlock, SignInPrompt } from "../components/Gate";
import { Notice } from "../components/forms";
import { Body, Button, Card, Heading, Pill } from "../components/ui";
import { formatMoney } from "../lib/format";
import { statusTone, useStatusLabel } from "../lib/status";

const TRACKABLE = ["confirmed", "dispatched", "picked_up", "active", "return_initiated"];
const RATEABLE = ["returned", "completed"];
const CANCELLABLE = ["pending_payment", "confirmed", "assigned_kit", "staged"];

function statusColors(status: string, t: ReturnType<typeof useTheme>) {
  const tone = statusTone(status);
  if (tone === "positive") return { bg: t.colors.success.pillBg, fg: t.colors.success.pillText };
  if (tone === "negative") return { bg: "#FBE0E0", fg: "#9A2C2C" };
  return { bg: t.colors.surface.lavender, fg: t.colors.accent.plum };
}

function fmtRange(startAt: number, endAt: number): string {
  const f = (n: number) => {
    const d = new Date(n);
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
  };
  return `${f(startAt)} → ${f(endAt)}`;
}

export default function Bookings() {
  const t = useTheme();
  const { t: tr } = useT();
  const statusLabel = useStatusLabel();
  const router = useRouter();
  const session = useSession();
  const reservations = useQuery(api.reservations.listMine, session.status === "signedIn" ? {} : "skip");
  const cancelRes = useMutation(api.reservations.cancel);
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const doCancel = async (reservationId: Id<"reservations">) => {
    if (cancelling) return;
    setCancelling(true);
    setCancelError(null);
    try {
      await cancelRes({ reservationId });
      setCancelId(null);
    } catch (error) {
      setCancelError(errorMessage(tr, error));
    } finally {
      setCancelling(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
      <AppHeader active="bookings" />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <Heading level={1} style={{ marginBottom: 16 }}>
          {tr("yourBookings")}
        </Heading>

        {session.status === "signedOut" ? (
          <SignInPrompt icon="bag-handle-outline" body={tr("g_bookings")} returnTo="/bookings" />
        ) : reservations === undefined ? (
          <LoadingBlock />
        ) : reservations.length === 0 ? (
          <Card style={{ alignItems: "center", gap: 8, paddingVertical: 40 }}>
            <Ionicons name="bag-handle-outline" size={40} color={t.colors.text.secondary} />
            <Heading level={3}>{tr("noBookings")}</Heading>
            <Body style={{ textAlign: "center" }}>Find a spot and reserve a rescue kit — it&apos;ll show up here.</Body>
          </Card>
        ) : (
          <View style={{ gap: 14 }}>
            {reservations.map((r) => {
              const c = statusColors(r.status, t);
              return (
                <Card key={r._id} style={{ gap: 10 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Pill label={statusLabel(r.status)} bg={c.bg} color={c.fg} />
                    {r.qrCode ? <Ionicons name="qr-code-outline" size={22} color={t.colors.text.ink} /> : null}
                  </View>
                  <Heading level={3}>
                    {r.tierName ?? "Rescue kit"} · {r.regionName ?? ""}
                  </Heading>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Ionicons
                      name={r.fulfillmentMode === "delivery" ? "bicycle-outline" : "storefront-outline"}
                      size={16}
                      color={t.colors.text.secondary}
                    />
                    <Body size="bodySm">
                      {r.spotName ?? (r.fulfillmentMode === "delivery" ? "Delivery" : "Pickup")} · {fmtRange(r.startAt, r.endAt)}
                    </Body>
                  </View>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Body size="bodySm">Refundable deposit {formatMoney(r.depositMinor, r.currency)}</Body>
                    <Body weight="800" color={t.colors.text.ink} size="bodyLg">
                      {formatMoney(r.totalMinor, r.currency)}
                    </Body>
                  </View>
                  {TRACKABLE.includes(r.status) ? (
                    <Button label={tr("track")} icon="navigate" variant="secondary" onPress={() => router.push(`/track/${r._id}`)} style={{ height: 46 }} />
                  ) : RATEABLE.includes(r.status) ? (
                    <Button label={tr("rate")} icon="star" variant="secondary" onPress={() => router.push(`/rate/${r._id}`)} style={{ height: 46 }} />
                  ) : null}
                  {CANCELLABLE.includes(r.status) ? (
                    cancelId === r._id ? (
                      <View style={{ gap: 8 }}>
                        <Body size="bodySm" weight="700" color="#9A2C2C">Cancel this booking? Your deposit hold is released.</Body>
                        {cancelError ? <Notice tone="error">{cancelError}</Notice> : null}
                        <View style={{ flexDirection: "row", gap: 8 }}>
                          <Button label="Yes, cancel" variant="secondary" onPress={() => doCancel(r._id)} loading={cancelling} style={{ flex: 1, height: 44 }} />
                          <Button label="Keep" onPress={() => { setCancelId(null); setCancelError(null); }} disabled={cancelling} style={{ flex: 1, height: 44 }} />
                        </View>
                      </View>
                    ) : (
                      <Pressable onPress={() => { setCancelId(r._id); setCancelError(null); }} style={{ alignSelf: "flex-start", paddingVertical: 4 }}>
                        <Body weight="700" color="#9A2C2C">Cancel booking</Body>
                      </Pressable>
                    )
                  ) : null}
                </Card>
              );
            })}
          </View>
        )}
      </ScrollView>
    </View>
  );
}
