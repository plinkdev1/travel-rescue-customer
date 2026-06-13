import React from "react";
import { ScrollView, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "convex/react";
import { api } from "../lib/api";
import { useTheme } from "../theme/theme";
import { AppHeader } from "../components/AppHeader";
import { Body, Card, Heading, Pill } from "../components/ui";
import { formatMoney } from "../lib/format";

const STATUS_LABEL: Record<string, string> = {
  pending_payment: "Pending payment",
  confirmed: "Confirmed",
  dispatched: "Dispatched",
  picked_up: "Picked up",
  active: "Active",
  return_initiated: "Return started",
  returned: "Returned",
  completed: "Completed",
  cancelled: "Cancelled",
  disputed: "Disputed",
};

function statusColors(status: string, t: ReturnType<typeof useTheme>) {
  if (status === "active" || status === "confirmed") return { bg: t.colors.success.pillBg, fg: t.colors.success.pillText };
  if (status === "cancelled" || status === "disputed") return { bg: "#FBE0E0", fg: "#9A2C2C" };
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
  const demo = useQuery(api.users.getDemoCustomer, {});
  const reservations = useQuery(api.reservations.listForUser, demo ? { userId: demo._id as any } : "skip");

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
      <AppHeader active="bookings" />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <Heading level={1} style={{ marginBottom: 16 }}>
          Your bookings
        </Heading>

        {reservations === undefined ? (
          <Body>Loading…</Body>
        ) : reservations.length === 0 ? (
          <Card style={{ alignItems: "center", gap: 8, paddingVertical: 40 }}>
            <Ionicons name="bag-handle-outline" size={40} color={t.colors.text.secondary} />
            <Heading level={3}>No bookings yet</Heading>
            <Body style={{ textAlign: "center" }}>Find a spot and reserve a rescue kit — it&apos;ll show up here.</Body>
          </Card>
        ) : (
          <View style={{ gap: 14 }}>
            {reservations.map((r) => {
              const c = statusColors(r.status, t);
              return (
                <Card key={r._id} style={{ gap: 10 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Pill label={STATUS_LABEL[r.status] ?? r.status} bg={c.bg} color={c.fg} />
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
                </Card>
              );
            })}
          </View>
        )}
      </ScrollView>
    </View>
  );
}
