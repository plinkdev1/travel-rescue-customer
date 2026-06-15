import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useQuery } from "convex/react";
import { api } from "../lib/api";
import { useTheme } from "../theme/theme";
import { useT } from "../lib/i18n";
import { AppHeader } from "../components/AppHeader";
import { Body, Card, Heading, IconButton } from "../components/ui";
import { SpotChoiceCard, SpotPreview } from "../components/SpotCard";
import MapView from "../components/Map/MapView";

const HOW_IT_WORKS: { icon: React.ComponentProps<typeof Ionicons>["name"]; title: string; body: string }[] = [
  { icon: "phone-portrait-outline", title: "Reserve online, go straight there", body: "Every booking includes Kit Protection, free cancellation and 24/7 support." },
  { icon: "bag-handle-outline", title: "Pick up or get it delivered", body: "Grab your kit from a nearby spot, or track your agent live to your door." },
  { icon: "refresh-outline", title: "Use it, then return it", body: "Drop the kit at any return point — keep the consumables. Deposit released." },
];

function dateLabel(d = new Date()): string {
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()];
  return `${day}, ${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default function Home() {
  const t = useTheme();
  const { t: tr } = useT();
  const router = useRouter();
  const { height } = useWindowDimensions();

  const regions = useQuery(api.regions.list, {});
  const [regionIdx, setRegionIdx] = useState(0);
  const region = regions?.[regionIdx];
  const spots = useQuery(api.spots.nearby, region ? { regionId: region._id } : "skip");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  const selectedSpot = useMemo(() => spots?.find((s) => s._id === selectedId) ?? null, [spots, selectedId]);
  const featured = useMemo(
    () => (spots ? [...spots].sort((a, b) => Number(b.badges.includes("travellers_choice")) - Number(a.badges.includes("travellers_choice"))) : []),
    [spots],
  );

  const sheetHeight = height * (expanded ? 0.82 : 0.56);
  const currency = region?.currency ?? "EUR";

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
      <AppHeader active="search" />

      <View style={{ flex: 1 }}>
        {/* Map */}
        <View style={{ ...StyleAbsoluteFill }}>
          {region ? (
            <MapView
              center={region.centerGeo}
              markers={(spots ?? []).map((s) => ({ id: s._id, lat: s.geo.lat, lng: s.geo.lng }))}
              selectedId={selectedId}
              onSelectMarker={(id) => {
                setSelectedId(id);
                setExpanded(false);
              }}
              tint={t.colors.brand.primary}
            />
          ) : null}
        </View>

        {/* Floating search */}
        <View style={{ position: "absolute", left: 16, right: 16, top: 14 }}>
          <Pressable
            onPress={() => regions && setRegionIdx((regionIdx + 1) % regions.length)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              backgroundColor: t.colors.surface.page,
              borderRadius: 999,
              paddingHorizontal: 16,
              height: 56,
              gap: 10,
              shadowColor: "#16161A",
              shadowOpacity: 0.12,
              shadowRadius: 16,
              shadowOffset: { width: 0, height: 6 },
              elevation: 6,
            }}
          >
            <Ionicons name="search" size={20} color={t.colors.text.secondary} />
            <Body size="bodyLg" color={t.colors.text.ink} weight="700" style={{ flex: 1 }}>
              {region?.cityName ?? "Find a spot"}
            </Body>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                borderRadius: 999,
                paddingHorizontal: 12,
                paddingVertical: 8,
                backgroundColor: t.colors.surface.muted,
              }}
            >
              <Ionicons name="time-outline" size={16} color={t.colors.text.ink} />
              <Body size="bodySm" color={t.colors.text.ink} weight="700">
                {dateLabel()}
              </Body>
            </View>
          </Pressable>
        </View>

        {/* Locate button */}
        <View style={{ position: "absolute", right: 16, bottom: sheetHeight + 16 }}>
          <IconButton
            icon="navigate"
            onPress={() => setSelectedId(null)}
            bg={t.colors.surface.page}
            color={t.colors.brand.cta}
          />
        </View>

        {/* Bottom sheet */}
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: sheetHeight,
            backgroundColor: t.colors.surface.page,
            borderTopLeftRadius: t.radii.sheet,
            borderTopRightRadius: t.radii.sheet,
            shadowColor: "#16161A",
            shadowOpacity: 0.12,
            shadowRadius: 24,
            shadowOffset: { width: 0, height: -4 },
            elevation: 12,
          }}
        >
          <Pressable onPress={() => setExpanded(!expanded)} style={{ alignItems: "center", paddingVertical: 10 }}>
            <View style={{ width: 44, height: 5, borderRadius: 999, backgroundColor: t.colors.surface.muted }} />
          </Pressable>

          <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32 }} showsVerticalScrollIndicator={false}>
            {selectedSpot ? (
              <View style={{ marginBottom: 8 }}>
                <SpotPreview
                  spot={selectedSpot}
                  currency={currency}
                  showClose
                  onClose={() => setSelectedId(null)}
                  onPress={() => router.push(`/spot/${selectedSpot._id}`)}
                />
                <View style={{ height: 1, backgroundColor: t.colors.surface.muted, marginVertical: 8 }} />
              </View>
            ) : null}

            <Heading level={1} style={{ marginTop: 4, marginBottom: 16 }}>
              {tr("homeSpotsIn", { count: spots?.length ?? region?.spotCount ?? 0, city: region?.cityName ?? "" })}
            </Heading>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 14, paddingRight: 8, paddingBottom: 8 }}
            >
              {featured.map((s) => (
                <SpotChoiceCard key={s._id} spot={s} currency={currency} onPress={() => router.push(`/spot/${s._id}`)} />
              ))}
            </ScrollView>

            <Pressable onPress={() => router.push("/kit")} style={{ marginTop: 20 }}>
              <Card style={{ flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: t.colors.brand.cta }}>
                <Ionicons name="construct-outline" size={26} color={t.colors.brand.onPrimary} />
                <View style={{ flex: 1 }}>
                  <Heading level={3} color={t.colors.brand.onPrimary}>Build your kit</Heading>
                  <Body size="bodySm" color={t.colors.brand.onPrimary}>Pick a tier &amp; size, rent or keep each piece, choose how you get it.</Body>
                </View>
                <Ionicons name="chevron-forward" size={22} color={t.colors.brand.onPrimary} />
              </Card>
            </Pressable>

            <Heading level={2} style={{ marginTop: 28, marginBottom: 14 }}>
              {tr("homeHowItWorks")}
            </Heading>
            <View style={{ gap: 12 }}>
              {HOW_IT_WORKS.map((c) => (
                <Card key={c.title} style={{ flexDirection: "row", gap: 14, alignItems: "center", backgroundColor: t.colors.surface.lavender }}>
                  <View
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: t.radii.tile,
                      backgroundColor: t.colors.accent.plumOnLavTile,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Ionicons name={c.icon} size={24} color={t.colors.accent.plum} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Heading level={3}>{c.title}</Heading>
                    <Body size="bodySm">{c.body}</Body>
                  </View>
                </Card>
              ))}
            </View>
          </ScrollView>
        </View>
      </View>
    </View>
  );
}

const StyleAbsoluteFill = { position: "absolute" as const, top: 0, left: 0, right: 0, bottom: 0 };
