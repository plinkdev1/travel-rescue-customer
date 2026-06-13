/**
 * Spot cards. `SpotPreview` is the horizontal row used in the bottom-sheet list
 * and the selected-spot peek; `SpotChoiceCard` is the vertical "Traveller's
 * choice" card with a plum ribbon used in the horizontal scroller.
 */
import React from "react";
import { Image, Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import { Body, Heading, RatingPill } from "./ui";
import { formatMoney } from "../lib/format";

export type SpotLike = {
  _id: string;
  name: string;
  type: string;
  photoUrl?: string | null;
  open24h: boolean;
  openNow: boolean;
  walkMinutes: number;
  ratingAvg: number;
  ratingCount: number;
  priceFromMinor: number;
  discountPct?: number | null;
  badges: string[];
};

function openLabel(s: SpotLike): { text: string; color: string } {
  return s.open24h
    ? { text: "Open 24h", color: "#1E8A5F" }
    : s.openNow
      ? { text: "Open", color: "#1E8A5F" }
      : { text: "Closed", color: "#9A2C2C" };
}

export function SpotPreview({
  spot,
  currency,
  onPress,
  showClose,
  onClose,
}: {
  spot: SpotLike;
  currency: string;
  onPress?: () => void;
  showClose?: boolean;
  onClose?: () => void;
}) {
  const t = useTheme();
  const open = openLabel(spot);
  return (
    <Pressable
      onPress={onPress}
      style={{ flexDirection: "row", gap: 12, alignItems: "center", paddingVertical: 8 }}
    >
      <View style={{ width: 72, height: 72, borderRadius: t.radii.tile, backgroundColor: t.colors.surface.lavender, overflow: "hidden" }}>
        {spot.photoUrl ? (
          <Image source={{ uri: spot.photoUrl }} style={{ width: "100%", height: "100%" }} />
        ) : (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="bag-handle" size={26} color={t.colors.accent.plum} />
          </View>
        )}
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <Heading level={3} numberOfLines={1}>
          {spot.name}
        </Heading>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Body size="bodySm" color={open.color} weight="700">
            {open.text}
          </Body>
          <Body size="bodySm">·</Body>
          <Ionicons name="walk" size={14} color={t.colors.text.secondary} />
          <Body size="bodySm">{spot.walkMinutes} min</Body>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 }}>
          <RatingPill value={spot.ratingAvg} count={spot.ratingCount} />
        </View>
        <Body size="bodySm" color={t.colors.text.ink} weight="700" style={{ marginTop: 2 }}>
          {`From ${formatMoney(spot.priceFromMinor, currency)} / day`}
        </Body>
      </View>
      {showClose ? (
        <Pressable onPress={onClose} hitSlop={10} style={{ padding: 4 }}>
          <Ionicons name="close" size={22} color={t.colors.text.secondary} />
        </Pressable>
      ) : (
        <Ionicons name="chevron-forward" size={20} color={t.colors.text.secondary} />
      )}
    </Pressable>
  );
}

export function SpotChoiceCard({
  spot,
  currency,
  onPress,
}: {
  spot: SpotLike;
  currency: string;
  onPress?: () => void;
}) {
  const t = useTheme();
  const open = openLabel(spot);
  const featured = spot.badges.includes("travellers_choice");
  return (
    <Pressable
      onPress={onPress}
      style={{
        width: 200,
        borderRadius: t.radii.card,
        backgroundColor: t.colors.surface.page,
        overflow: "hidden",
        shadowColor: "#16161A",
        shadowOpacity: 0.06,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 6 },
        elevation: 3,
      }}
    >
      {featured ? (
        <View style={{ backgroundColor: t.colors.accent.plum, paddingVertical: 7, paddingHorizontal: 12 }}>
          <Body size="bodySm" color="#FFFFFF" weight="700">
            Traveller&apos;s choice
          </Body>
        </View>
      ) : null}
      <View style={{ padding: 8 }}>
        <View style={{ height: 116, borderRadius: t.radii.tile, overflow: "hidden", backgroundColor: t.colors.surface.lavender }}>
          {spot.photoUrl ? <Image source={{ uri: spot.photoUrl }} style={{ width: "100%", height: "100%" }} /> : null}
        </View>
        <View style={{ paddingHorizontal: 4, paddingTop: 8, gap: 3 }}>
          <View style={{ flexDirection: "row" }}>
            <RatingPill value={spot.ratingAvg} count={spot.ratingCount} />
          </View>
          <Heading level={3} numberOfLines={1}>
            {spot.name}
          </Heading>
          <Body size="bodySm" color={open.color} weight="700">
            {open.text}
          </Body>
        </View>
      </View>
    </Pressable>
  );
}
