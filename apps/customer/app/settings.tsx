import React from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useConvexAuth, useMutation } from "convex/react";
import { api } from "../lib/api";
import { locales } from "@rebound/i18n";
import { useBrand, useTheme } from "../theme/theme";
import { APP_VERSION } from "../lib/version";
import { PageHeader } from "../components/PageHeader";
import { Body, Card, Heading } from "../components/ui";
import { useAppStore } from "../store/appStore";
import { useT } from "../lib/i18n";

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
      <Ionicons name={selected ? "radio-button-on" : "radio-button-off"} size={22} color={selected ? t.colors.brand.cta : t.colors.text.secondary} />
    </Pressable>
  );
}

export default function Settings() {
  const t = useTheme();
  const router = useRouter();
  const { t: tr } = useT();
  const { brandName } = useBrand();
  const { mapsProvider, setMapsProvider, locale, setLocale } = useAppStore();
  const { isAuthenticated } = useConvexAuth();
  const updateProfile = useMutation(api.users.updateProfile);
  // The language applies on this device at once; signed in, it is also saved on
  // the account so that e-mails and notifications arrive in it.
  const chooseLocale = (code: string) => {
    setLocale(code);
    if (isAuthenticated) void updateProfile({ locale: code }).catch(() => undefined); // a language this brand does not offer stays a device preference
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
      <PageHeader title={tr("settings")} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40, gap: 18 }} showsVerticalScrollIndicator={false}>
        <View>
          <Heading level={3} style={{ marginBottom: 4 }}>
            {tr("directions")}
          </Heading>
          <Card>
            <RadioRow icon="map" label="Google Maps" selected={mapsProvider === "google"} onPress={() => setMapsProvider("google")} />
            <View style={{ height: 1, backgroundColor: t.colors.surface.muted }} />
            <RadioRow icon="navigate" label="Waze" selected={mapsProvider === "waze"} onPress={() => setMapsProvider("waze")} />
          </Card>
        </View>

        <View>
          <Heading level={3} style={{ marginBottom: 8 }}>
            {tr("language")} <Body size="bodySm">· {locales.length} languages</Body>
          </Heading>
          <Card style={{ paddingVertical: 4 }}>
            {locales.map((l, i) => (
              <View key={l.code}>
                {i > 0 ? <View style={{ height: 1, backgroundColor: t.colors.surface.muted }} /> : null}
                <Pressable onPress={() => chooseLocale(l.code)} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 13 }}>
                  <Body size="bodyLg" color={t.colors.text.ink} weight="600" style={{ flex: 1 }}>
                    {l.name} <Body size="bodySm">· {l.english}</Body>
                  </Body>
                  <Ionicons name={locale === l.code ? "radio-button-on" : "radio-button-off"} size={22} color={locale === l.code ? t.colors.brand.cta : t.colors.text.secondary} />
                </Pressable>
              </View>
            ))}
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
                useAppStore.getState().setOnboardingComplete(false);
                router.replace("/onboarding");
              }}
              style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14 }}
            >
              <Ionicons name="refresh-outline" size={22} color={t.colors.text.ink} />
              <Body size="bodyLg" color={t.colors.text.ink} weight="600" style={{ flex: 1 }}>
                {tr("replayOnboarding")}
              </Body>
              <Ionicons name="chevron-forward" size={18} color={t.colors.text.secondary} />
            </Pressable>
          </Card>
        </View>

        <Body size="caption" style={{ textAlign: "center" }}>
          {brandName} · v{APP_VERSION}
        </Body>
      </ScrollView>
    </View>
  );
}
