/**
 * Customer choice for the booking funnel (E12). The traveller picks **where they
 * will return** the used kit — which can be a different city (handler ≠ returner)
 * — choosing a ranked intake point, and for delivery orders picks a **driver**
 * from a ranked, ETA-aware list. Spots, drivers and servicers are later rated on
 * separate dimensions. All ranking comes from the backend (spots.ranked /
 * driver.availableForHire), so it stays consistent with the rest of the system.
 */
import React from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useConvexAuth, useQuery } from "convex/react";
import { api, type Id } from "../lib/api";
import { useTheme } from "../theme/theme";
import { Body, Card, Heading } from "./ui";

function RankBadge({ rank }: { rank: number }) {
  const t = useTheme();
  return (
    <View
      style={{
        width: 26,
        height: 26,
        borderRadius: 999,
        backgroundColor: rank === 1 ? t.colors.brand.cta : t.colors.surface.lavender,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Body size="caption" weight="800" color={rank === 1 ? "#FFFFFF" : t.colors.text.ink}>
        {rank}
      </Body>
    </View>
  );
}

function Stars({ value }: { value: number }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
      <Ionicons name="star" size={12} color={t.colors.accent.plum} />
      <Body size="caption" weight="700" color={t.colors.text.ink}>
        {value.toFixed(1)}
      </Body>
    </View>
  );
}

function SelectRow({
  selected,
  onPress,
  rank,
  title,
  subtitle,
  rating,
  trailing,
}: {
  selected: boolean;
  onPress: () => void;
  rank: number;
  title: string;
  subtitle?: string | null;
  rating?: number;
  trailing?: string | null;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        padding: 12,
        borderRadius: 14,
        borderWidth: 2,
        borderColor: selected ? t.colors.brand.cta : t.colors.surface.muted,
        backgroundColor: selected ? t.colors.surface.lavender : t.colors.surface.page,
      }}
    >
      <RankBadge rank={rank} />
      <View style={{ flex: 1 }}>
        <Body size="bodyLg" weight="700" color={t.colors.text.ink} numberOfLines={1}>
          {title}
        </Body>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 }}>
          {rating != null ? <Stars value={rating} /> : null}
          {subtitle ? (
            <Body size="caption" numberOfLines={1}>
              {subtitle}
            </Body>
          ) : null}
        </View>
      </View>
      {trailing ? (
        <Body size="caption" weight="700" color={t.colors.text.secondary}>
          {trailing}
        </Body>
      ) : null}
      <Ionicons
        name={selected ? "radio-button-on" : "radio-button-off"}
        size={20}
        color={selected ? t.colors.brand.cta : t.colors.text.secondary}
      />
    </Pressable>
  );
}

export function ChoiceSection({
  fulfillmentMode,
  defaultRegionId,
  returnRegionId,
  setReturnRegionId,
  returnSpotId,
  setReturnSpotId,
  driverId,
  setDriverId,
}: {
  fulfillmentMode: "spot_pickup" | "delivery" | "locker";
  defaultRegionId?: string;
  returnRegionId?: string;
  setReturnRegionId: (id: string) => void;
  returnSpotId?: string;
  setReturnSpotId: (id?: string) => void;
  driverId?: string;
  setDriverId: (id?: string) => void;
}) {
  const t = useTheme();
  const regions = useQuery(api.regions.list, {});
  const effectiveRegion = returnRegionId ?? defaultRegionId ?? regions?.[0]?._id;

  const returnPoints = useQuery(
    api.spots.ranked,
    effectiveRegion
      ? { regionId: effectiveRegion as Id<"serviceRegions">, purpose: "return", limit: 4 }
      : "skip",
  );
  // Choosing a driver is part of booking, which needs an account: signed out,
  // the list is simply not offered (a driver is assigned as usual).
  const { isAuthenticated } = useConvexAuth();
  const drivers = useQuery(
    api.driver.availableForHire,
    fulfillmentMode === "delivery" && isAuthenticated ? { limit: 5 } : "skip",
  );

  const differentCity = effectiveRegion && defaultRegionId && effectiveRegion !== defaultRegionId;

  return (
    <View style={{ gap: 16 }}>
      {/* Where you'll return it (handler ≠ returner) */}
      <Card style={{ gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Ionicons name="return-down-back" size={20} color={t.colors.accent.plum} />
          <Heading level={3}>Where you&apos;ll return it</Heading>
        </View>
        <Body size="bodySm">
          Returning in another city? Pick your home city — we route the used kit to a local partner.
        </Body>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {(regions ?? []).map((r) => {
            const active = r._id === effectiveRegion;
            return (
              <Pressable
                key={r._id}
                onPress={() => {
                  setReturnRegionId(r._id);
                  setReturnSpotId(undefined);
                }}
                style={{
                  paddingVertical: 8,
                  paddingHorizontal: 14,
                  borderRadius: 999,
                  backgroundColor: active ? t.colors.brand.cta : t.colors.surface.muted,
                }}
              >
                <Body weight="700" color={active ? "#FFFFFF" : t.colors.text.ink}>
                  {r.cityName}
                </Body>
              </Pressable>
            );
          })}
        </ScrollView>

        {differentCity ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Ionicons name="airplane" size={14} color={t.colors.text.secondary} />
            <Body size="caption">One-way trip — collected and returned in different cities.</Body>
          </View>
        ) : null}

        <View style={{ gap: 8 }}>
          {(returnPoints ?? []).map((s) => (
            <SelectRow
              key={s._id}
              selected={returnSpotId === s._id}
              onPress={() => setReturnSpotId(returnSpotId === s._id ? undefined : s._id)}
              rank={s.rank}
              title={s.name}
              rating={s.ratingAvg}
              subtitle={`${(s.distanceMeters / 1000).toFixed(1)} km · ${s.openNow ? "open now" : "closed"}`}
            />
          ))}
          {returnPoints && returnPoints.length === 0 ? (
            <Body size="bodySm">No return points yet in this city.</Body>
          ) : null}
        </View>
      </Card>

      {/* Choose your driver (delivery only) */}
      {fulfillmentMode === "delivery" ? (
        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Ionicons name="bicycle" size={20} color={t.colors.accent.plum} />
            <Heading level={3}>Choose your driver</Heading>
          </View>
          <Body size="bodySm">Ranked by rating and availability. Leave unselected to auto-assign the nearest.</Body>
          <View style={{ gap: 8 }}>
            {(drivers ?? []).map((d) => (
              <SelectRow
                key={d._id}
                selected={driverId === d._id}
                onPress={() => setDriverId(driverId === d._id ? undefined : d._id)}
                rank={d.rank}
                title={d.name}
                rating={d.ratingAvg}
                subtitle={`${d.vehicle ?? "vehicle"}${d.busy ? " · busy" : ""}`}
                trailing={`~${d.etaMinutes} min`}
              />
            ))}
            {drivers && drivers.length === 0 ? <Body size="bodySm">No drivers online right now.</Body> : null}
          </View>
        </Card>
      ) : null}
    </View>
  );
}
