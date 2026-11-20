import React from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery } from "convex/react";
import { api } from "../lib/api";
import { useTheme } from "../theme/theme";
import { useSession } from "../lib/auth";
import { useT } from "../lib/i18n";
import { LoadingBlock, SignInPrompt } from "../components/Gate";
import { PageHeader } from "../components/PageHeader";
import { Body, Card, Heading } from "../components/ui";

const ICONS: Record<string, React.ComponentProps<typeof Ionicons>["name"]> = {
  reservation_confirmed: "checkmark-circle",
  kit_dispatched: "bicycle",
  kit_delivered: "cube",
  return_reminder: "alarm",
  deposit_released: "wallet",
  review_request: "star",
};

function timeAgo(ts: number): string {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export default function Notifications() {
  const t = useTheme();
  const { t: tr } = useT();
  const session = useSession();
  const signedIn = session.status === "signedIn";
  const inbox = useQuery(api.notifications.list, signedIn ? {} : "skip");
  const markAllRead = useMutation(api.notifications.markAllRead);
  const markRead = useMutation(api.notifications.markRead);

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
      <PageHeader title="Notifications" />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40, gap: 12 }} showsVerticalScrollIndicator={false}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Heading level={2}>Inbox</Heading>
          {signedIn && (inbox?.unread ?? 0) > 0 ? (
            <Pressable onPress={() => markAllRead({})}>
              <Body weight="700" color={t.colors.brand.cta}>Mark all read</Body>
            </Pressable>
          ) : null}
        </View>

        {session.status === "signedOut" ? (
          <SignInPrompt icon="notifications-outline" body={tr("g_notifications")} returnTo="/notifications" />
        ) : inbox === undefined ? (
          <LoadingBlock />
        ) : null}

        {inbox && inbox.items.length === 0 ? (
          <Card style={{ alignItems: "center", gap: 8, paddingVertical: 28 }}>
            <Ionicons name="notifications-off-outline" size={40} color={t.colors.text.secondary} />
            <Body>You&apos;re all caught up.</Body>
          </Card>
        ) : null}

        {(inbox?.items ?? []).map((n) => (
          <Pressable key={n._id} onPress={() => !n.read && markRead({ notificationId: n._id })}>
            <Card
              style={{
                flexDirection: "row",
                gap: 12,
                alignItems: "flex-start",
                backgroundColor: n.read ? t.colors.surface.page : t.colors.surface.lavender,
              }}
            >
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 999,
                  backgroundColor: t.colors.surface.muted,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Ionicons name={ICONS[n.type] ?? "notifications"} size={20} color={t.colors.accent.plum} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <Body size="bodyLg" weight="700" color={t.colors.text.ink} numberOfLines={1} style={{ flex: 1 }}>
                    {n.title}
                  </Body>
                  {!n.read ? (
                    <View style={{ width: 9, height: 9, borderRadius: 999, backgroundColor: t.colors.brand.cta, marginLeft: 8 }} />
                  ) : null}
                </View>
                <Body size="bodySm">{n.body}</Body>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 }}>
                  <Body size="caption">{timeAgo(n.createdAt)}</Body>
                  {n.channels.map((c: string) => (
                    <View key={c} style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
                      <Ionicons
                        name={c === "push" ? "phone-portrait-outline" : c === "email" ? "mail-outline" : "chatbubble-outline"}
                        size={11}
                        color={t.colors.text.secondary}
                      />
                    </View>
                  ))}
                </View>
              </View>
            </Card>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
