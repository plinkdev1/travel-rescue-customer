import React, { useState } from "react";
import { ScrollView, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { useMutation, useQuery } from "convex/react";
import { api, type Id } from "../../lib/api";
import { useTheme } from "../../theme/theme";
import { PageHeader } from "../../components/PageHeader";
import { Body, Card, Heading, IconButton, Pill } from "../../components/ui";
import MapView from "../../components/Map/MapView";

const STATUS_LABEL: Record<string, string> = {
  pending_payment: "Pending payment", confirmed: "Confirmed", dispatched: "Dispatched",
  picked_up: "Picked up", active: "In progress", return_initiated: "Return started",
  returned: "Returned", completed: "Completed", cancelled: "Cancelled", disputed: "Disputed",
};

export default function Track() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const tracking = useQuery(api.reservations.tracking, { reservationId: id as Id<"reservations"> });
  const me = useQuery(api.users.getDemoCustomer, {});
  const chat = useQuery(api.chat.byReservation, { reservationId: id as Id<"reservations"> });
  const send = useMutation(api.chat.send);
  const [msg, setMsg] = useState("");

  if (tracking === undefined) return <View style={{ flex: 1, backgroundColor: t.colors.surface.lavender }} />;

  const center = tracking.moverLocation?.geo ?? tracking.destination ?? tracking.regionCenter ?? { lat: 38.72, lng: -9.14 };
  const markers = [];
  if (tracking.destination) markers.push({ id: "dest", lat: tracking.destination.lat, lng: tracking.destination.lng });
  if (tracking.moverLocation) markers.push({ id: "mover", lat: tracking.moverLocation.geo.lat, lng: tracking.moverLocation.geo.lng });
  const sendMsg = () => { if (!me || !msg.trim()) return; send({ actorUserId: me._id, reservationId: id as Id<"reservations">, body: msg.trim() }); setMsg(""); };

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
      <PageHeader title="Track your kit" />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40, gap: 16 }} showsVerticalScrollIndicator={false}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Heading level={2}>{tracking.tierName}</Heading>
          <Pill label={STATUS_LABEL[tracking.status] ?? tracking.status} bg={t.colors.success.pillBg} color={t.colors.success.pillText} />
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

        <Card style={{ gap: 12 }}>
          <Heading level={3}>Progress</Heading>
          {[...tracking.timeline].map((tl: any, i: number) => (
            <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Ionicons name="checkmark-circle" size={18} color={t.colors.success.text} />
              <Body size="bodySm" color={t.colors.text.ink} weight="600" style={{ flex: 1 }}>{STATUS_LABEL[tl.status] ?? tl.status}</Body>
              <Body size="caption">{new Date(tl.at).toLocaleTimeString("en", { hour: "2-digit", minute: "2-digit" })}</Body>
            </View>
          ))}
        </Card>

        <View style={{ gap: 10 }}>
          <Heading level={3}>Chat</Heading>
          <Card style={{ gap: 8 }}>
            {chat && chat.messages.length > 0 ? (
              chat.messages.map((m: any) => {
                const mine = m.senderUserId === me?._id;
                return (
                  <View key={m._id} style={{ alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "85%", backgroundColor: mine ? t.colors.brand.cta : t.colors.surface.muted, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8 }}>
                    <Body size="bodySm" color={mine ? "#FFFFFF" : t.colors.text.ink}>{m.body}</Body>
                  </View>
                );
              })
            ) : (
              <Body size="bodySm">No messages yet.</Body>
            )}
          </Card>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <TextInput value={msg} onChangeText={setMsg} placeholder="Message your agent…" placeholderTextColor={t.colors.text.secondary} style={{ flex: 1, height: 48, borderRadius: 999, paddingHorizontal: 16, backgroundColor: t.colors.surface.muted, color: t.colors.text.ink }} />
            <IconButton icon="send" onPress={sendMsg} bg={t.colors.brand.cta} color="#FFFFFF" />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
