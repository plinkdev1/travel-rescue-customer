/**
 * "Backend: <host> · Change" under every sign-in screen. Lets a tester point an installed
 * test build at a sandbox — the desktop sandbox or `pnpm sandbox` prints the address.
 */
import React, { useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { BUILT_IN_BACKEND, normaliseBackend, setBackend, useBackendUrl } from "../lib/convex";
import { useTheme } from "../theme/theme";
import { Body } from "./ui";

export function BackendSwitch() {
  const t = useTheme();
  const url = useBackendUrl();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  if (!url) return null;
  const host = url.replace(/^https?:\/\//, "");
  const save = async () => {
    const next = normaliseBackend(value);
    if (!next) return setError("Enter an address like 192.168.1.20:47210");
    await setBackend(next === BUILT_IN_BACKEND ? null : next);
    setEditing(false); setError(null);
  };
  return (
    <View style={{ marginTop: 18, gap: 8 }}>
      {editing ? (
        <>
          <TextInput
            value={value}
            onChangeText={setValue}
            placeholder="192.168.1.20:47210"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            accessibilityLabel="Backend address"
            onSubmitEditing={save}
            style={{ borderWidth: 1, borderColor: t.colors.surface.muted, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, color: t.colors.text.ink, backgroundColor: t.colors.surface.page }}
          />
          {error ? <Body size="caption" color="#B42318">{error}</Body> : null}
          <View style={{ flexDirection: "row", gap: 16 }}>
            <Pressable onPress={save} accessibilityRole="button"><Body size="caption" weight="700" color={t.colors.brand.primary}>Use this backend</Body></Pressable>
            <Pressable onPress={async () => { await setBackend(null); setEditing(false); }} accessibilityRole="button"><Body size="caption" color={t.colors.text.secondary}>Back to the default</Body></Pressable>
          </View>
        </>
      ) : (
        <Pressable onPress={() => { setValue(host); setEditing(true); }} accessibilityRole="button" accessibilityLabel={`Backend ${host}. Change`}>
          <Body size="caption" color={t.colors.text.secondary}>Backend: {host} · <Body size="caption" weight="700" color={t.colors.text.secondary}>Change</Body></Body>
        </Pressable>
      )}
    </View>
  );
}
