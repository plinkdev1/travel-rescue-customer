/**
 * Top app chrome. The customer surface uses the reference design's solid-indigo header with a
 * wordmark and a row of circular nav buttons (search / delivery / bookings /
 * profile), the active one filled darker. `FunnelTopBar` is the flow-screen
 * header: circular back + close above a segmented progress bar.
 */
import React from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "convex/react";
import { api } from "../lib/api";
import { useMe } from "../lib/session";
import { useTheme, useBrand } from "../theme/theme";
import { IconButton } from "./ui";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

const NAV: { key: string; route: Href; icon: IconName }[] = [
  { key: "search", route: "/home", icon: "search" },
  { key: "delivery", route: "/delivery", icon: "cube-outline" },
  { key: "bookings", route: "/bookings", icon: "calendar-outline" },
  { key: "profile", route: "/profile", icon: "person-outline" },
];

export function AppHeader({ active }: { active: string }) {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { brandName } = useBrand();
  const me = useMe();
  const unread = useQuery(api.notifications.unreadCount, me ? { userId: me._id } : "skip") ?? 0;

  return (
    <View
      style={{
        backgroundColor: t.colors.brand.primary,
        paddingTop: insets.top + 10,
        paddingBottom: 14,
        paddingHorizontal: 16,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        zIndex: 20,
      }}
    >
      <Pressable onPress={() => router.replace("/home")} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View
          style={{
            width: 30,
            height: 30,
            borderRadius: 999,
            backgroundColor: "#FFFFFF",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Ionicons name="bag-handle" size={17} color={t.colors.brand.primary} />
        </View>
        <Text
          style={{
            color: "#FFFFFF",
            fontSize: 22,
            fontWeight: "900",
            fontFamily: t.typography.fontFamily.display,
            letterSpacing: -0.5,
          }}
        >
          {brandName.toLowerCase()}
        </Text>
      </Pressable>

      <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
        <Pressable
          onPress={() => router.push("/notifications")}
          style={{ width: 42, height: 42, borderRadius: 999, alignItems: "center", justifyContent: "center" }}
        >
          <Ionicons name="notifications-outline" size={22} color="#FFFFFF" />
          {unread > 0 ? (
            <View
              style={{
                position: "absolute",
                top: 6,
                right: 6,
                minWidth: 18,
                height: 18,
                paddingHorizontal: 4,
                borderRadius: 999,
                backgroundColor: "#FF4D4F",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ color: "#FFFFFF", fontSize: 10, fontWeight: "800" }}>{unread > 9 ? "9+" : unread}</Text>
            </View>
          ) : null}
        </Pressable>
        {NAV.map((n) => {
          const isActive = n.key === active;
          return (
            <Pressable
              key={n.key}
              onPress={() => router.replace(n.route)}
              style={{
                width: 42,
                height: 42,
                borderRadius: 999,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: isActive ? t.colors.brand.primaryPressed : "transparent",
              }}
            >
              <Ionicons name={n.icon} size={22} color="#FFFFFF" />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function FunnelTopBar({
  step,
  total,
  onBack,
  onClose,
}: {
  step: number;
  total: number;
  onBack?: () => void;
  onClose?: () => void;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top + 10, paddingHorizontal: 16, backgroundColor: t.colors.surface.page }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <IconButton icon="arrow-back" onPress={onBack} border={t.colors.surface.muted} />
        <IconButton icon="close" onPress={onClose} border={t.colors.surface.muted} />
      </View>
      <View style={{ flexDirection: "row", gap: 8, marginTop: 16 }}>
        {Array.from({ length: total }).map((_, i) => (
          <View
            key={i}
            style={{
              flex: 1,
              height: 6,
              borderRadius: 999,
              backgroundColor: i < step ? t.colors.brand.cta : t.colors.surface.muted,
            }}
          />
        ))}
      </View>
    </View>
  );
}

export function Stepper({
  value,
  onChange,
  min = 0,
  max = 99,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
}) {
  const t = useTheme();
  const Btn = ({ icon, disabled, onPress }: { icon: IconName; disabled: boolean; onPress: () => void }) => (
    <Pressable
      onPress={disabled ? undefined : onPress}
      style={{
        width: 46,
        height: 46,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: t.colors.surface.muted,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.35 : 1,
      }}
    >
      <Ionicons name={icon} size={22} color={t.colors.text.ink} />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
      <Btn icon="remove" disabled={value <= min} onPress={() => onChange(value - 1)} />
      <Text style={{ fontSize: 18, fontWeight: "800", minWidth: 22, textAlign: "center", color: t.colors.text.ink }}>
        {value}
      </Text>
      <Btn icon="add" disabled={value >= max} onPress={() => onChange(value + 1)} />
    </View>
  );
}
