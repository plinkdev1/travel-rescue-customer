/**
 * Form pieces shared by the sign-in and account screens: a labelled field, an
 * inline notice, a text link and a two-way switch. Themed like everything else.
 */
import React, { useState } from "react";
import { Pressable, Text, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import { useT } from "../lib/i18n";
import { Body } from "./ui";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

const DANGER = { text: "#9A2C2C", bg: "#FBE0E0" };

/** A labelled text input. `secret` adds a show/hide toggle. */
export function Field({
  label,
  hint,
  error,
  icon,
  secret,
  style,
  ...input
}: {
  label: string;
  hint?: string;
  error?: string | null;
  icon?: IconName;
  secret?: boolean;
  style?: StyleProp<ViewStyle>;
} & Omit<TextInputProps, "style">) {
  const t = useTheme();
  const { t: tr } = useT();
  const [revealed, setRevealed] = useState(false);
  const [focused, setFocused] = useState(false);
  const borderColor = error ? DANGER.text : focused ? t.colors.brand.cta : "transparent";
  return (
    <View style={[{ gap: 6 }, style]}>
      <Body size="bodySm" weight="700" color={t.colors.text.ink}>
        {label}
      </Body>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          height: 54,
          borderRadius: 14,
          paddingHorizontal: 16,
          backgroundColor: t.colors.surface.muted,
          borderWidth: 1.5,
          borderColor,
        }}
      >
        {icon ? <Ionicons name={icon} size={19} color={t.colors.text.secondary} /> : null}
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={t.colors.text.secondary}
          autoCapitalize="none"
          autoCorrect={false}
          {...input}
          secureTextEntry={secret === true && !revealed}
          onFocus={(e) => {
            setFocused(true);
            input.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            input.onBlur?.(e);
          }}
          style={{
            flex: 1,
            height: 50,
            color: t.colors.text.ink,
            fontSize: 16,
            fontFamily: t.typography.fontFamily.body,
            // react-native-web draws its own focus ring; the border above replaces it.
            ...({ outlineStyle: "none" } as object),
          }}
        />
        {secret ? (
          <Pressable onPress={() => setRevealed((v) => !v)} hitSlop={10} accessibilityRole="button" accessibilityLabel={revealed ? tr("au_hide") : tr("au_show")}>
            <Text style={{ color: t.colors.brand.cta, fontWeight: "700", fontSize: 14 }}>{revealed ? tr("au_hide") : tr("au_show")}</Text>
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Body size="bodySm" color={DANGER.text}>
          {error}
        </Body>
      ) : hint ? (
        <Body size="bodySm">{hint}</Body>
      ) : null}
    </View>
  );
}

/** An inline message: something went wrong, something worked, or something to know. */
export function Notice({
  tone = "info",
  title,
  children,
  style,
}: {
  tone?: "info" | "success" | "error";
  title?: string;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const palette =
    tone === "error"
      ? { bg: DANGER.bg, fg: DANGER.text, icon: "alert-circle" as IconName }
      : tone === "success"
        ? { bg: t.colors.success.pillBg, fg: t.colors.success.pillText, icon: "checkmark-circle" as IconName }
        : { bg: t.colors.surface.lavender, fg: t.colors.accent.plum, icon: "information-circle" as IconName };
  return (
    <View
      accessibilityRole={tone === "error" ? "alert" : undefined}
      style={[{ flexDirection: "row", gap: 10, padding: 14, borderRadius: 14, backgroundColor: palette.bg }, style]}
    >
      <Ionicons name={palette.icon} size={20} color={palette.fg} style={{ marginTop: 1 }} />
      <View style={{ flex: 1, gap: 2 }}>
        {title ? (
          <Body weight="700" color={palette.fg}>
            {title}
          </Body>
        ) : null}
        {typeof children === "string" ? (
          <Body size="bodySm" color={palette.fg}>
            {children}
          </Body>
        ) : (
          children
        )}
      </View>
    </View>
  );
}

/** A tappable line of text. */
export function TextLink({ label, onPress, align = "center", disabled }: { label: string; onPress?: () => void; align?: "center" | "left"; disabled?: boolean }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} disabled={disabled === true} hitSlop={8} accessibilityRole="link" style={{ paddingVertical: 6, alignSelf: align === "center" ? "center" : "flex-start", opacity: disabled ? 0.5 : 1 }}>
      <Text style={{ color: t.colors.brand.cta, fontWeight: "700", fontSize: 15, fontFamily: t.typography.fontFamily.body }}>{label}</Text>
    </Pressable>
  );
}

/** Two (or three) mutually exclusive choices, shown side by side. */
export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  const t = useTheme();
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: "row", backgroundColor: t.colors.surface.muted, borderRadius: 999, padding: 4 }}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            aria-selected={selected}
            onPress={() => onChange(option.value)}
            style={{ flex: 1, height: 42, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: selected ? t.colors.surface.page : "transparent" }}
          >
            <Text style={{ color: selected ? t.colors.text.ink : t.colors.text.secondary, fontWeight: "700", fontSize: 15, fontFamily: t.typography.fontFamily.body }}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A switch row: a label on the left, on/off on the right. */
export function ToggleRow({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      aria-checked={value}
      disabled={disabled === true}
      onPress={() => onChange(!value)}
      style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6, opacity: disabled ? 0.5 : 1 }}
    >
      <Body color={t.colors.text.ink} style={{ flex: 1 }}>
        {label}
      </Body>
      <View style={{ width: 48, height: 28, borderRadius: 999, padding: 3, backgroundColor: value ? t.colors.brand.cta : t.colors.surface.muted, alignItems: value ? "flex-end" : "flex-start" }}>
        <View style={{ width: 22, height: 22, borderRadius: 999, backgroundColor: "#FFFFFF" }} />
      </View>
    </Pressable>
  );
}
