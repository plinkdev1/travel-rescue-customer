/**
 * Top app chrome. The customer surface uses the reference design's solid-indigo header with a
 * wordmark and a row of circular nav buttons (search / delivery / bookings /
 * profile), the active one filled darker. `FunnelTopBar` is the flow-screen
 * header: circular back + close above a segmented progress bar.
 */
import React from "react";
import { Pressable, Text, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "convex/react";
import { api } from "../lib/api";
import { useMe } from "../lib/session";
import { useTheme, useBrand } from "../theme/theme";
import { IconButton } from "./ui";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

const NAV_LABEL: Record<string, string> = {
  search: "Find a kit",
  delivery: "Delivery",
  bookings: "Bookings",
  profile: "Profile",
};

const NAV: { key: string; route: Href; icon: IconName }[] = [
  { key: "search", route: "/home", icon: "search" },
  { key: "delivery", route: "/delivery", icon: "cube-outline" },
  { key: "bookings", route: "/bookings", icon: "calendar-outline" },
  { key: "profile", route: "/profile", icon: "person-outline" },
];

/** Header metrics: five 44pt targets (bell + four tabs) with a 2pt gap. */
const NAV_SIZE = 44;
const NAV_GAP = 2;
const H_PADDING = 16;
const BRAND_MARK = 30;
const BRAND_GAP = 8;
// Average advance of the display face at weight 900, as a fraction of font size.
const CHAR_W = 0.56;

/**
 * Fit a white-label brand name into whatever width the nav leaves over, so a
 * long name can never push a tab off-screen: one line while it stays legible,
 * then two stacked lines (for multi-word names), then the mark alone.
 */
export function fitWordmark(name: string, available: number): { lines: string[]; size: number } | null {
  const text = name.trim().toLowerCase();
  if (!text || available <= 0) return null;
  const sizeFor = (chars: number) => Math.floor(available / (Math.max(chars, 1) * CHAR_W));
  const single = sizeFor(text.length);
  if (single >= 17) return { lines: [text], size: Math.min(22, single) };
  const words = text.split(/\s+/);
  if (words.length > 1) {
    // Split at the word boundary that best balances the two lines.
    let best = 1;
    let bestLongest = Infinity;
    for (let i = 1; i < words.length; i++) {
      const longest = Math.max(words.slice(0, i).join(" ").length, words.slice(i).join(" ").length);
      if (longest < bestLongest) {
        bestLongest = longest;
        best = i;
      }
    }
    const lines = [words.slice(0, best).join(" "), words.slice(best).join(" ")];
    const stacked = sizeFor(bestLongest);
    if (stacked >= 12) return { lines, size: Math.min(17, stacked) };
    return null;
  }
  return single >= 13 ? { lines: [text], size: single } : null;
}

export function AppHeader({ active }: { active: string }) {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { brandName } = useBrand();
  const me = useMe();
  const unread = useQuery(api.notifications.unreadCount, me ? { userId: me._id } : "skip") ?? 0;

  const navWidth = (NAV.length + 1) * NAV_SIZE + NAV.length * NAV_GAP;
  const wordmark = fitWordmark(
    brandName,
    width - H_PADDING * 2 - navWidth - BRAND_GAP - BRAND_MARK - BRAND_GAP,
  );

  return (
    <View
      style={{
        backgroundColor: t.colors.brand.primary,
        paddingTop: insets.top + 10,
        paddingBottom: 14,
        paddingHorizontal: H_PADDING,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: BRAND_GAP,
        zIndex: 20,
      }}
    >
      <Pressable
        onPress={() => router.replace("/home")}
        accessibilityRole="link"
        accessibilityLabel={`${brandName} home`}
        style={{ flexDirection: "row", alignItems: "center", gap: BRAND_GAP, flexShrink: 1, minWidth: 0 }}
      >
        <View
          style={{
            width: BRAND_MARK,
            height: BRAND_MARK,
            borderRadius: 999,
            backgroundColor: t.colors.brand.onPrimary,
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Ionicons name="bag-handle" size={17} color={t.colors.brand.primary} />
        </View>
        {wordmark ? (
          <View style={{ flexShrink: 1, minWidth: 0 }}>
            {wordmark.lines.map((line) => (
              <Text
                key={line}
                numberOfLines={1}
                style={{
                  color: t.colors.brand.onPrimary,
                  fontSize: wordmark.size,
                  lineHeight: wordmark.lines.length > 1 ? wordmark.size : undefined,
                  fontWeight: "900",
                  fontFamily: t.typography.fontFamily.display,
                  letterSpacing: -0.5,
                }}
              >
                {line}
              </Text>
            ))}
          </View>
        ) : null}
      </Pressable>

      <View style={{ flexDirection: "row", gap: NAV_GAP, alignItems: "center", flexShrink: 0 }}>
        <Pressable
          onPress={() => router.push("/notifications")}
          accessibilityRole="button"
          accessibilityLabel={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
          style={{ width: NAV_SIZE, height: NAV_SIZE, borderRadius: 999, alignItems: "center", justifyContent: "center" }}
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
              accessibilityRole="tab"
              accessibilityLabel={NAV_LABEL[n.key]}
              accessibilityState={{ selected: isActive }}
              style={{
                width: NAV_SIZE,
                height: NAV_SIZE,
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
