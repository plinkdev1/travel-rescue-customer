import React from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../theme/theme";
import { Heading, IconButton } from "./ui";

/** Back header for sub-pages (spot detail, booking funnel, tours, settings…). */
export function PageHeader({
  title,
  onBack,
  right,
}: {
  title: string;
  onBack?: () => void;
  right?: React.ReactNode;
}) {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        paddingTop: insets.top + 10,
        paddingHorizontal: 16,
        paddingBottom: 12,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        backgroundColor: t.colors.surface.page,
        zIndex: 10,
      }}
    >
      <IconButton icon="arrow-back" onPress={onBack ?? (() => router.back())} border={t.colors.surface.muted} />
      <Heading level={2} numberOfLines={1} style={{ flex: 1 }}>
        {title}
      </Heading>
      {right}
    </View>
  );
}
