/**
 * Themed primitives derived from the luggage-storage platforms reference: heavy grotesk headings,
 * pill buttons + chips, 20px cards, soft shadows, lavender surfaces. Every
 * component pulls colours/type/radii from the runtime theme so white-label
 * tenants reskin them automatically.
 */
import React from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

// ---- Typography ----------------------------------------------------------

export function Heading({
  children,
  level = 1,
  style,
  color,
  numberOfLines,
}: {
  children: React.ReactNode;
  level?: 0 | 1 | 2 | 3;
  style?: StyleProp<TextStyle>;
  color?: string;
  numberOfLines?: number;
}) {
  const t = useTheme();
  const scale = [t.typography.scale.display, t.typography.scale.h1, t.typography.scale.h2, t.typography.scale.h3][level];
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[
        {
          fontFamily: t.typography.fontFamily.display,
          fontSize: scale.size,
          lineHeight: scale.lineHeight,
          fontWeight: scale.weight as TextStyle["fontWeight"],
          color: color ?? t.colors.text.ink,
          letterSpacing: -0.5,
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

export function Body({
  children,
  style,
  color,
  size = "body",
  weight,
  numberOfLines,
}: {
  children: React.ReactNode;
  style?: StyleProp<TextStyle>;
  color?: string;
  size?: "bodyLg" | "body" | "bodySm" | "caption";
  weight?: TextStyle["fontWeight"];
  numberOfLines?: number;
}) {
  const t = useTheme();
  const scale = t.typography.scale[size];
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[
        {
          fontFamily: t.typography.fontFamily.body,
          fontSize: scale.size,
          lineHeight: scale.lineHeight,
          fontWeight: (weight ?? scale.weight) as TextStyle["fontWeight"],
          color: color ?? t.colors.text.secondary,
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

// ---- Buttons -------------------------------------------------------------

export function Button({
  label,
  onPress,
  variant = "primary",
  icon,
  disabled,
  loading,
  style,
}: {
  label: string;
  onPress?: () => void;
  variant?: "primary" | "secondary" | "ghost";
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const isPrimary = variant === "primary";
  const fg = isPrimary ? t.colors.brand.onPrimary : t.colors.brand.cta;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled === true, busy: loading === true }}
      onPress={disabled || loading ? undefined : onPress}
      style={({ pressed }) => [
        {
          height: 56,
          paddingHorizontal: 24,
          borderRadius: t.buttonRadius,
          backgroundColor: disabled
            ? t.colors.surface.muted
            : isPrimary
              ? t.colors.brand.cta
              : variant === "ghost"
                ? "transparent"
                : t.colors.surface.page,
          borderWidth: variant === "secondary" ? 1.5 : 0,
          borderColor: t.colors.brand.cta,
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "row",
          gap: 8,
          opacity: pressed ? 0.92 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={20} color={disabled ? t.colors.text.secondary : fg} /> : null}
          <Text
            style={{
              color: disabled ? t.colors.text.secondary : fg,
              fontSize: t.typography.scale.button.size,
              fontWeight: "700",
              fontFamily: t.typography.fontFamily.body,
            }}
          >
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

export function IconButton({
  icon,
  onPress,
  size = 44,
  bg,
  color,
  border,
}: {
  icon: IconName;
  onPress?: () => void;
  size?: number;
  bg?: string;
  color?: string;
  border?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: 999,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: bg ?? t.colors.surface.page,
        borderWidth: border ? 1 : 0,
        borderColor: border ?? "transparent",
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <Ionicons name={icon} size={size * 0.45} color={color ?? t.colors.text.ink} />
    </Pressable>
  );
}

// ---- Surfaces + chips ----------------------------------------------------

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: t.colors.surface.page,
          borderRadius: t.radii.card,
          padding: 16,
          shadowColor: t.elevation.card.shadowColor,
          shadowOpacity: t.elevation.card.shadowOpacity,
          shadowRadius: t.elevation.card.shadowRadius,
          shadowOffset: t.elevation.card.shadowOffset,
          elevation: t.elevation.card.elevation,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Pill({
  label,
  icon,
  bg,
  color,
  style,
}: {
  label: string;
  icon?: IconName;
  bg?: string;
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          alignSelf: "flex-start",
          paddingHorizontal: 10,
          paddingVertical: 4,
          borderRadius: 999,
          backgroundColor: bg ?? t.colors.surface.lavender,
        },
        style,
      ]}
    >
      {icon ? <Ionicons name={icon} size={13} color={color ?? t.colors.text.ink} /> : null}
      <Text style={{ fontSize: 13, fontWeight: "700", color: color ?? t.colors.text.ink }}>{label}</Text>
    </View>
  );
}

export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 1 }}>
      {[0, 1, 2, 3, 4].map((i) => (
        <Ionicons
          key={i}
          name={i < Math.round(value) ? "star" : "star-outline"}
          size={size}
          color={t.colors.rating.amber}
        />
      ))}
    </View>
  );
}

export function RatingPill({ value, count }: { value: number; count: number }) {
  const t = useTheme();
  const countLabel = count >= 1000 ? `${(Math.floor(count / 1000) * 1000).toLocaleString("en").replace(/,/g, " ")}+` : `${count}`;
  return (
    <Pill
      icon="star"
      label={`${value} (${countLabel})`}
      bg={t.colors.surface.lavender}
      color={t.colors.text.ink}
    />
  );
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return <View style={[{ height: 1, backgroundColor: t.colors.surface.muted }, style]} />;
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
      <Heading level={2}>{title}</Heading>
      {action ? (
        <Pressable onPress={onAction}>
          <Text style={{ color: t.colors.brand.cta, fontWeight: "700", fontSize: 15 }}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Sticky full-width footer holding the primary CTA (every flow screen has one). */
export function StickyFooter({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        paddingHorizontal: t.spacing.gutter,
        paddingTop: 12,
        paddingBottom: 28,
        backgroundColor: t.colors.surface.page,
        borderTopWidth: 1,
        borderTopColor: t.colors.surface.muted,
      }}
    >
      {children}
    </View>
  );
}
