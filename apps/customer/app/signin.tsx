import React, { useState } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useQuery } from "convex/react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../lib/api";
import { useTheme, useBrand } from "../theme/theme";
import { Body, Button, Heading } from "../components/ui";
import { useAppStore } from "../store/appStore";

const OAUTH_ICON: Record<string, React.ComponentProps<typeof Ionicons>["name"]> = {
  google: "logo-google",
  apple: "logo-apple",
  facebook: "logo-facebook",
};

export default function SignIn() {
  const t = useTheme();
  const router = useRouter();
  const { brandName } = useBrand();
  const insets = useSafeAreaInsets();
  const providers = useQuery(api.auth.providers, {});
  const signIn = useAppStore((s) => s.signIn);
  const [email, setEmail] = useState("");

  const go = (em?: string) => {
    signIn(em);
    router.replace("/home");
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
      <View style={{ position: "absolute", top: insets.top + 8, right: 16, zIndex: 5 }}>
        <Pressable onPress={() => router.replace("/home")} hitSlop={10}>
          <Body weight="700" color={t.colors.text.secondary}>Skip</Body>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={{ padding: 28, paddingTop: insets.top + 56, gap: 16 }}>
        <View style={{ alignItems: "center", gap: 12, marginBottom: 8 }}>
          <View style={{ width: 64, height: 64, borderRadius: 999, backgroundColor: t.colors.brand.primary, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="bag-handle" size={32} color="#FFFFFF" />
          </View>
          <Heading level={2}>{brandName}</Heading>
        </View>
        <Heading level={1}>Sign in to see your booking</Heading>
        <Body size="bodyLg">Create an account or sign in to make and manage your booking.</Body>

        <Button label="Continue as demo traveller" icon="flash" onPress={() => go()} style={{ marginTop: 8 }} />

        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginVertical: 4 }}>
          <View style={{ flex: 1, height: 1, backgroundColor: t.colors.surface.muted }} />
          <Body size="bodySm">or</Body>
          <View style={{ flex: 1, height: 1, backgroundColor: t.colors.surface.muted }} />
        </View>

        {(providers?.oauth ?? []).map((p: any) => (
          <View key={p.id} style={{ gap: 2 }}>
            <Button
              label={`Continue with ${p.label}`}
              icon={OAUTH_ICON[p.id]}
              variant="secondary"
              onPress={p.configured ? () => go() : undefined}
              disabled={!p.configured}
            />
            {!p.configured ? (
              <Body size="caption" style={{ marginLeft: 6 }}>Set up in Admin → Integrations to enable</Body>
            ) : null}
          </View>
        ))}

        <View style={{ gap: 8, marginTop: 4 }}>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="you@email.com"
            autoCapitalize="none"
            keyboardType="email-address"
            placeholderTextColor={t.colors.text.secondary}
            style={{ height: 54, borderRadius: t.buttonRadius, paddingHorizontal: 18, backgroundColor: t.colors.surface.muted, color: t.colors.text.ink, fontSize: 16 }}
          />
          <Button label="Continue with email" icon="mail-outline" variant="secondary" onPress={() => go(email || undefined)} />
        </View>

        <Body size="caption" style={{ marginTop: 4 }}>
          By continuing you agree to the Terms of Service and Privacy Policy. Demo mode signs you in as the sample traveller; live auth (Convex Auth) activates once OAuth keys are set in Admin.
        </Body>
      </ScrollView>
    </View>
  );
}
