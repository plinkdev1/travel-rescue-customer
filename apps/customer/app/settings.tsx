import React from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTheme } from "../theme/theme";
import { PageHeader } from "../components/PageHeader";
import { Body, Card, Heading } from "../components/ui";
import { useAppStore } from "../store/appStore";

function RadioRow({
  icon,
  label,
  selected,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14 }}>
      <Ionicons name={icon} size={22} color={t.colors.text.ink} />
      <Body size="bodyLg" color={t.colors.text.ink} weight="600" style={{ flex: 1 }}>
        {label}
      </Body>
      <Ionicons
        name={selected ? "radio-button-on" : "radio-button-off"}
        size={22}
        color={selected ? t.colors.brand.cta : t.colors.text.secondary}
      />
    </Pressable>
  );
}

export default function Settings() {
  const t = useTheme();
  const router = useRouter();
  const { mapsProvider, setMapsProvider, locale, setLocale, setOnboardingComplete } = useAppStore();

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
      <PageHeader title="Settings" />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40, gap: 18 }} showsVerticalScrollIndicator={false}>
        <View>
          <Heading level={3} style={{ marginBottom: 4 }}>
            Directions
          </Heading>
          <Body size="bodySm" style={{ marginBottom: 4 }}>
            Choose which app opens for navigation to spots.
          </Body>
          <Card>
            <RadioRow icon="map" label="Google Maps" selected={mapsProvider === "google"} onPress={() => setMapsProvider("google")} />
            <View style={{ height: 1, backgroundColor: t.colors.surface.muted }} />
            <RadioRow icon="navigate" label="Waze" selected={mapsProvider === "waze"} onPress={() => setMapsProvider("waze")} />
          </Card>
        </View>

        <View>
          <Heading level={3} style={{ marginBottom: 8 }}>
            Language
          </Heading>
          <Card>
            <RadioRow icon="language" label="English" selected={locale === "en"} onPress={() => setLocale("en")} />
            <View style={{ height: 1, backgroundColor: t.colors.surface.muted }} />
            <RadioRow icon="language" label="Português (PT)" selected={locale === "pt-PT"} onPress={() => setLocale("pt-PT")} />
          </Card>
        </View>

        <View>
          <Heading level={3} style={{ marginBottom: 8 }}>
            Help &amp; tours
          </Heading>
          <Card>
            <Pressable onPress={() => router.push("/tours")} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14 }}>
              <Ionicons name="navigate-circle-outline" size={22} color={t.colors.text.ink} />
              <Body size="bodyLg" color={t.colors.text.ink} weight="600" style={{ flex: 1 }}>
                Guided tours
              </Body>
              <Ionicons name="chevron-forward" size={18} color={t.colors.text.secondary} />
            </Pressable>
            <View style={{ height: 1, backgroundColor: t.colors.surface.muted }} />
            <Pressable
              onPress={() => {
                setOnboardingComplete(false);
                router.replace("/onboarding");
              }}
              style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14 }}
            >
              <Ionicons name="refresh-outline" size={22} color={t.colors.text.ink} />
              <Body size="bodyLg" color={t.colors.text.ink} weight="600" style={{ flex: 1 }}>
                Replay onboarding
              </Body>
              <Ionicons name="chevron-forward" size={18} color={t.colors.text.secondary} />
            </Pressable>
          </Card>
        </View>

        <Body size="caption" style={{ textAlign: "center", marginTop: 8 }}>
          Rebound · App version 0.3.0
        </Body>
      </ScrollView>
    </View>
  );
}
