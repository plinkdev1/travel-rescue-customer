import React from "react";
import { ScrollView, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useQuery } from "convex/react";
import { api } from "../lib/api";
import { useTheme } from "../theme/theme";
import { AppHeader } from "../components/AppHeader";
import { Body, Button, Card, Heading } from "../components/ui";
import { useAppStore } from "../store/appStore";

const STEPS: { icon: React.ComponentProps<typeof Ionicons>["name"]; title: string; body: string }[] = [
  { icon: "options-outline", title: "Pick your kit & address", body: "Choose a tier and where you need it delivered." },
  { icon: "bicycle-outline", title: "Track your agent live", body: "Watch your agent approach in real time and chat with them." },
  { icon: "refresh-outline", title: "Return when you're done", body: "Schedule a return pickup or drop at any spot. Deposit released." },
];

export default function Delivery() {
  const t = useTheme();
  const router = useRouter();
  const regions = useQuery(api.regions.list, {});
  const setDraft = useAppStore((s) => s.setDraft);

  const book = () => {
    setDraft({ fulfillmentMode: "delivery", regionId: regions?.[0]?._id, spotId: undefined });
    router.push("/book");
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
      <AppHeader active="delivery" />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <Card style={{ backgroundColor: t.colors.accent.plum, gap: 12, padding: 22 }}>
          <View
            style={{
              width: 52,
              height: 52,
              borderRadius: t.radii.tile,
              backgroundColor: "rgba(255,255,255,0.16)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="bicycle" size={28} color="#FFFFFF" />
          </View>
          <Heading level={1} color="#FFFFFF">
            Travel light — get a rescue kit delivered
          </Heading>
          <Body size="bodyLg" color={t.colors.surface.lavender}>
            Lost your bags? Have essentials brought straight to your hotel, the airport or wherever you are.
          </Body>
          <Button label="Book a delivery" icon="arrow-forward" variant="secondary" onPress={book} style={{ backgroundColor: "#FFFFFF", borderWidth: 0, marginTop: 6 }} />
        </Card>

        <Heading level={2} style={{ marginTop: 28, marginBottom: 14 }}>
          How delivery works
        </Heading>
        <View style={{ gap: 12 }}>
          {STEPS.map((s, i) => (
            <Card key={s.title} style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
              <View
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: t.radii.tile,
                  backgroundColor: t.colors.surface.lavender,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Ionicons name={s.icon} size={24} color={t.colors.accent.plum} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Heading level={3}>
                  {i + 1}. {s.title}
                </Heading>
                <Body size="bodySm">{s.body}</Body>
              </View>
            </Card>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
