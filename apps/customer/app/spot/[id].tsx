import React from "react";
import { Image, ScrollView, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "convex/react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, type Id } from "../../lib/api";
import { useTheme } from "../../theme/theme";
import { Body, Button, Card, Heading, IconButton, Stars, StickyFooter } from "../../components/ui";
import { formatMoney, formatMoneyWhole } from "../../lib/format";
import { useAppStore } from "../../store/appStore";

/** Kit Protection cover shown on the spot page, in minor units of the spot's currency. */
const PROTECTION_CAP_MINOR = 1_000_000;

const includesFor = (currency: string): { icon: React.ComponentProps<typeof Ionicons>["name"]; label: string }[] => [
  { icon: "shield-checkmark-outline", label: `Kit Protection up to ${formatMoneyWhole(PROTECTION_CAP_MINOR, currency)}` },
  { icon: "close-circle-outline", label: "Free cancellation" },
  { icon: "headset-outline", label: "24/7 support" },
];

export default function SpotDetail() {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const spot = useQuery(api.spots.get, { spotId: id as Id<"spots"> });
  const setDraft = useAppStore((s) => s.setDraft);

  if (spot === undefined) {
    return <View style={{ flex: 1, backgroundColor: t.colors.surface.lavender }} />;
  }

  const currency = spot.region?.currency ?? "EUR";

  const reserve = () => {
    setDraft({
      spotId: spot._id,
      regionId: spot.region?._id,
      fulfillmentMode: "spot_pickup",
    });
    router.push("/book");
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 130 }} showsVerticalScrollIndicator={false}>
        <View style={{ height: 280, backgroundColor: t.colors.surface.lavender }}>
          {spot.photoUrls[0] ? (
            <Image source={{ uri: spot.photoUrls[0] }} style={{ width: "100%", height: "100%" }} />
          ) : null}
          <View style={{ position: "absolute", top: insets.top + 10, left: 16 }}>
            <IconButton icon="arrow-back" onPress={() => router.back()} bg={t.colors.surface.page} />
          </View>
        </View>

        <View style={{ padding: 20, gap: 14 }}>
          <Heading level={1}>{spot.name}</Heading>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Body weight="700" color={spot.open24h || spot.openNow ? t.colors.success.text : "#9A2C2C"}>
              {spot.open24h ? "Open 24h" : spot.openNow ? "Open" : "Closed"}
            </Body>
            <Body>·</Body>
            <Ionicons name="walk" size={16} color={t.colors.text.secondary} />
            <Body>{spot.walkMinutes} min walk</Body>
            <Body>·</Body>
            <Stars value={spot.ratingAvg} />
            <Body weight="700" color={t.colors.text.ink}>
              {spot.ratingAvg}
            </Body>
            <Body>({spot.ratingCount})</Body>
          </View>
          <Body size="bodyLg">{spot.description ?? `${spot.name} — a Travel Rescue rescue-kit pickup & return point.`}</Body>

          {spot.onlineBookingRequired ? (
            <Card style={{ backgroundColor: t.colors.surface.lavender, flexDirection: "row", gap: 10, alignItems: "center" }}>
              <Ionicons name="lock-closed-outline" size={20} color={t.colors.accent.plum} />
              <Body size="bodySm" color={t.colors.text.ink} style={{ flex: 1 }}>
                Online booking required — reserve online to access this spot.
              </Body>
            </Card>
          ) : null}

          <Heading level={2} style={{ marginTop: 8 }}>
            Your booking includes
          </Heading>
          <View style={{ gap: 12 }}>
            {includesFor(currency).map((i) => (
              <View key={i.label} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <View
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: t.radii.tile,
                    backgroundColor: t.colors.surface.lavender,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Ionicons name={i.icon} size={22} color={t.colors.accent.plum} />
                </View>
                <Body size="bodyLg" color={t.colors.text.ink} weight="600">
                  {i.label}
                </Body>
              </View>
            ))}
          </View>

          {spot.reviews.length > 0 ? (
            <>
              <Heading level={2} style={{ marginTop: 8 }}>
                What travellers are saying
              </Heading>
              <View style={{ gap: 12 }}>
                {spot.reviews.map((r) => (
                  <Card key={r._id} style={{ gap: 6 }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                      <Body weight="800" color={t.colors.text.ink}>
                        {r.authorName}
                      </Body>
                      <Stars value={r.stars} />
                    </View>
                    {r.text ? <Body size="bodySm">{r.text}</Body> : null}
                  </Card>
                ))}
              </View>
            </>
          ) : null}
        </View>
      </ScrollView>

      <StickyFooter>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <Body color={t.colors.text.ink}>
            <Body weight="800" color={t.colors.text.ink} size="bodyLg">
              {formatMoney(spot.priceFromMinor, currency)}
            </Body>{" "}
            / day
          </Body>
        </View>
        <Button label="Reserve this spot" icon="arrow-forward" onPress={reserve} />
      </StickyFooter>
    </View>
  );
}
