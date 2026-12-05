/**
 * The frame every sign-in screen shares: a way out at the top, the brand mark,
 * a title, and the content in a column that stays narrow on a wide screen.
 */
import React from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useBrand, useTheme } from "../theme/theme";
import { BackendSwitch } from "./BackendSwitch";
import { Body, Heading } from "./ui";

export function AuthShell({
  title,
  subtitle,
  onClose,
  closeLabel,
  children,
}: {
  title: string;
  subtitle?: string;
  /** Leave the sign-in flow (defaults to going home). */
  onClose?: () => void;
  closeLabel?: string;
  children: React.ReactNode;
}) {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { brandName } = useBrand();
  const close = onClose ?? (() => router.replace("/home"));
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, flexDirection: "row", justifyContent: "flex-end" }}>
        <Pressable onPress={close} hitSlop={10} accessibilityRole="button" accessibilityLabel={closeLabel ?? "Close"} style={{ flexDirection: "row", alignItems: "center", gap: 4, padding: 6 }}>
          {closeLabel ? (
            <Body weight="700" color={t.colors.text.secondary}>
              {closeLabel}
            </Body>
          ) : null}
          <Ionicons name="close" size={22} color={t.colors.text.secondary} />
        </Pressable>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 8, paddingBottom: insets.bottom + 40, alignItems: "center" }}>
        <View style={{ width: "100%", maxWidth: 440, gap: 16 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 4 }}>
            <View style={{ width: 40, height: 40, borderRadius: 999, backgroundColor: t.colors.brand.primary, alignItems: "center", justifyContent: "center" }}>
              <Ionicons name="bag-handle" size={20} color={t.colors.brand.onPrimary} />
            </View>
            <Body weight="800" color={t.colors.text.ink} size="bodyLg">
              {brandName}
            </Body>
          </View>
          <View style={{ gap: 6 }}>
            <Heading level={1}>{title}</Heading>
            {subtitle ? <Body size="bodyLg">{subtitle}</Body> : null}
          </View>
          {children}
          <BackendSwitch />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
