import React, { useState } from "react";
import { Image, Pressable, ScrollView, View, Platform } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter, type Href } from "expo-router";
import { useMutation, useConvex, useQuery } from "convex/react";
import { api } from "../lib/api";
import { useTheme } from "../theme/theme";
import { useT } from "../lib/i18n";
import { useMe } from "../lib/session";
import { AppHeader } from "../components/AppHeader";
import { Body, Button, Card, Heading, Pill } from "../components/ui";
import { formatMoney } from "../lib/format";
import { useAppStore } from "../store/appStore";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

function Row({ icon, label, value, onPress }: { icon: IconName; label: string; value?: string; onPress?: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 16 }}
    >
      <Ionicons name={icon} size={22} color={t.colors.text.ink} />
      <Body size="bodyLg" color={t.colors.text.ink} weight="600" style={{ flex: 1 }}>
        {label}
      </Body>
      {value ? <Body>{value}</Body> : null}
      <Ionicons name="chevron-forward" size={18} color={t.colors.text.secondary} />
    </Pressable>
  );
}

export default function Profile() {
  const t = useTheme();
  const { t: tr } = useT();
  const router = useRouter();
  const demo = useMe();
  const mapsProvider = useAppStore((s) => s.mapsProvider);
  const signedIn = useAppStore((s) => s.signedIn);
  const userEmail = useAppStore((s) => s.userEmail);
  const sessionToken = useAppStore((s) => s.sessionToken);
  const signOut = useAppStore((s) => s.signOut);
  const serverSignOut = useMutation(api.auth.signOut);
  const convex = useConvex();
  const genUpload = useMutation(api.storage.generateUploadUrl);
  const setAvatar = useMutation(api.users.setAvatar);
  const avatarUrl = useQuery(api.storage.url, demo?.avatarStorageId ? { storageId: demo.avatarStorageId as any } : "skip");
  const uploadAvatar = () => {
    if (Platform.OS !== "web" || !demo) return;
    const doc = (globalThis as any).document;
    const input = doc.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const url = await genUpload({});
        const res = await fetch(url, { method: "POST", headers: { "Content-Type": file.type }, body: file });
        const { storageId } = await res.json();
        await setAvatar({ userId: demo._id as any, storageId });
      } catch {
        // ignore — keep initials
      }
    };
    input.click();
  };
  const deleteAccount = useMutation(api.privacy.deleteMyAccount);
  const [busy, setBusy] = useState(false);
  const [exportSummary, setExportSummary] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const exportMyData = async () => {
    if (!sessionToken) return;
    setBusy(true);
    try {
      const data: any = await convex.query(api.privacy.exportMyData, { token: sessionToken });
      setExportSummary(
        `${data.reservations.length} bookings · ${data.payments.length} payments · ${data.reviews.length} reviews · ${data.addresses.length} addresses`,
      );
      if (Platform.OS === "web") {
        const doc = (globalThis as any).document;
        const blob = new (globalThis as any).Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
        const url = (globalThis as any).URL.createObjectURL(blob);
        const a = doc.createElement("a");
        a.href = url;
        a.download = "travel-rescue-my-data.json";
        a.click();
        (globalThis as any).URL.revokeObjectURL(url);
      }
    } catch {
      setExportSummary("Couldn't export right now.");
    } finally {
      setBusy(false);
    }
  };

  const doDeleteAccount = async () => {
    if (!sessionToken) return;
    setBusy(true);
    try {
      await deleteAccount({ token: sessionToken });
      signOut();
      router.replace("/");
    } finally {
      setBusy(false);
    }
  };
  const doSignOut = async () => {
    if (sessionToken) {
      try {
        await serverSignOut({ token: sessionToken });
      } catch {
        // ignore — clear locally regardless
      }
    }
    signOut();
  };
  const initials = (demo?.name ?? "T")
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
      <AppHeader active="profile" />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48 }} showsVerticalScrollIndicator={false}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 8 }}>
          <Pressable
            onPress={uploadAvatar}
            style={{
              width: 64,
              height: 64,
              borderRadius: 999,
              backgroundColor: t.colors.surface.lavender,
              alignItems: "center",
              justifyContent: "center",
              overflow: "hidden",
            }}
          >
            {avatarUrl ? (
              <Image source={{ uri: avatarUrl }} style={{ width: 64, height: 64 }} resizeMode="cover" />
            ) : (
              <Heading level={2} color={t.colors.accent.plum}>
                {initials}
              </Heading>
            )}
            {Platform.OS === "web" ? (
              <View style={{ position: "absolute", right: 0, bottom: 0, backgroundColor: t.colors.brand.cta, borderRadius: 999, padding: 3 }}>
                <Ionicons name="camera" size={11} color="#FFFFFF" />
              </View>
            ) : null}
          </Pressable>
          <View style={{ flex: 1 }}>
            <Heading level={2}>{demo?.name ?? "Traveller"}</Heading>
            <Body size="bodySm">{demo?.email ?? "Sign in to sync your trips"}</Body>
          </View>
          {demo?.isDemo ? <Pill label="Demo" bg={t.colors.surface.lavender} color={t.colors.accent.plum} /> : null}
        </View>

        {!signedIn ? (
          <Button label={tr("signInRegister")} icon="log-in-outline" onPress={() => router.push("/signin")} style={{ marginTop: 8 }} />
        ) : (
          <Card style={{ marginTop: 8, flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Ionicons name="checkmark-circle" size={22} color={t.colors.success.text} />
            <View style={{ flex: 1 }}>
              <Body size="bodySm">{tr("signedIn")}</Body>
              <Body weight="700" color={t.colors.text.ink}>{userEmail ?? "Demo traveller"}</Body>
            </View>
            <Pressable onPress={doSignOut}>
              <Body weight="700" color={t.colors.brand.cta}>{tr("signOut")}</Body>
            </Pressable>
          </Card>
        )}

        <Card style={{ flexDirection: "row", alignItems: "center", gap: 14, marginTop: 8, backgroundColor: t.colors.brand.primary }}>
          <Ionicons name="wallet-outline" size={26} color="#FFFFFF" />
          <View style={{ flex: 1 }}>
            <Body size="bodySm" color={t.colors.surface.lavender}>
              {tr("walletCredit")}
            </Body>
            <Heading level={2} color="#FFFFFF">
              {formatMoney(demo?.walletCreditMinor ?? 0, "EUR")}
            </Heading>
          </View>
        </Card>

        <Card style={{ marginTop: 14, gap: 8, backgroundColor: t.colors.surface.lavender }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Ionicons name="gift-outline" size={20} color={t.colors.accent.plum} />
            <Heading level={3}>{tr("referEarn")}</Heading>
          </View>
          <Body size="bodySm">Give friends credit on their first rescue kit, and earn credit yourself.</Body>
          <View
            style={{
              marginTop: 4,
              alignSelf: "flex-start",
              borderRadius: 999,
              borderWidth: 1.5,
              borderColor: t.colors.accent.plum,
              borderStyle: "dashed",
              paddingHorizontal: 14,
              paddingVertical: 8,
            }}
          >
            <Body weight="800" color={t.colors.accent.plum}>
              {demo?.referralCode ?? "REBOUND"}
            </Body>
          </View>
        </Card>

        {signedIn ? (
          <Card style={{ marginTop: 14, gap: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Ionicons name="shield-checkmark-outline" size={20} color={t.colors.text.ink} />
              <Heading level={3}>Privacy & data</Heading>
            </View>
            <Body size="bodySm">Download everything we hold about you, or permanently delete your account (GDPR).</Body>
            <Button label={busy ? "Working…" : "Export my data"} icon="download-outline" variant="secondary" onPress={exportMyData} />
            {exportSummary ? <Body size="bodySm" color={t.colors.text.secondary}>Exported: {exportSummary}</Body> : null}
            {!confirmDelete ? (
              <Pressable onPress={() => setConfirmDelete(true)} style={{ paddingVertical: 6 }}>
                <Body weight="700" color="#9A2C2C">Delete my account</Body>
              </Pressable>
            ) : (
              <View style={{ gap: 8, backgroundColor: "#FBE0E0", borderRadius: 12, padding: 12 }}>
                <Body size="bodySm" color="#9A2C2C" weight="700">
                  This permanently removes your personal data. Past bookings are kept anonymised for records. This can&apos;t be undone.
                </Body>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Button label="Delete forever" variant="secondary" onPress={doDeleteAccount} style={{ flex: 1 }} />
                  <Button label="Keep" onPress={() => setConfirmDelete(false)} style={{ flex: 1 }} />
                </View>
              </View>
            )}
          </Card>
        ) : null}

        <View style={{ marginTop: 12 }}>
          <Row icon="language-outline" label={tr("language")} value={demo?.locale ?? "en"} onPress={() => router.push("/settings")} />
          <Row icon="navigate-circle-outline" label="Guided tours" onPress={() => router.push("/tours")} />
          <Row
            icon="map-outline"
            label={tr("directions")}
            value={mapsProvider === "waze" ? "Waze" : "Google Maps"}
            onPress={() => router.push("/settings")}
          />
          <Row icon="settings-outline" label={tr("settings")} onPress={() => router.push("/settings")} />
          <Row icon="document-text-outline" label="Terms of service" onPress={() => {}} />
          <Row icon="shield-outline" label="Privacy" onPress={() => {}} />
        </View>

        <Body size="caption" style={{ textAlign: "center", marginTop: 16 }}>
          Travel Rescue · App version 0.60.0
        </Body>
      </ScrollView>
    </View>
  );
}
