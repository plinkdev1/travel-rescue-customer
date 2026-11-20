import React, { useState } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api, type Id } from "../../lib/api";
import { useSession } from "../../lib/auth";
import { errorMessage } from "../../lib/errors";
import { useT } from "../../lib/i18n";
import { useTheme } from "../../theme/theme";
import { LoadingBlock, SignInPrompt } from "../../components/Gate";
import { Notice } from "../../components/forms";
import { PageHeader } from "../../components/PageHeader";
import { Body, Button, Card, Heading } from "../../components/ui";

type Party = FunctionReturnType<typeof api.reviews.rateableForReservation>[number];

const ICONS: Record<string, React.ComponentProps<typeof Ionicons>["name"]> = {
  spot: "storefront",
  driver: "bicycle",
  servicer: "sparkles",
  agent: "person",
  experience: "happy",
};

/**
 * Multi-party rating (E12). A finished trip can involve several independent
 * parties — the pickup spot, the delivery driver, and the servicer who restored
 * the kit — and each is rated on its **own** dimension. The rateable list comes
 * from the backend, which also tells us what the customer has already rated.
 */
export default function Rate() {
  const t = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t: tr } = useT();
  const session = useSession();
  const reservationId = id as Id<"reservations">;
  const parties = useQuery(api.reviews.rateableForReservation, session.status === "signedIn" ? { reservationId } : "skip");
  const create = useMutation(api.reviews.create);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [drafts, setDrafts] = useState<Record<string, { stars: number; text: string }>>({});
  const [submitted, setSubmitted] = useState<Record<string, boolean>>({});
  const [done, setDone] = useState(false);

  const keyOf = (p: Party) => `${p.subjectType}:${p.subjectId}`;
  const draftFor = (k: string) => drafts[k] ?? { stars: 5, text: "" };
  const patch = (k: string, v: Partial<{ stars: number; text: string }>) =>
    setDrafts((d) => ({ ...d, [k]: { ...draftFor(k), ...v } }));

  const submitOne = async (p: Party) => {
    const k = keyOf(p);
    if (busyKey !== null) return;
    const d = draftFor(k);
    setBusyKey(k);
    setErrors((e) => ({ ...e, [k]: "" }));
    try {
      await create({ reservationId, subjectType: p.subjectType, subjectId: p.subjectId, stars: d.stars, text: d.text.trim() || undefined });
      setSubmitted((s) => ({ ...s, [k]: true }));
    } catch (cause) {
      setErrors((e) => ({ ...e, [k]: errorMessage(tr, cause) }));
    } finally {
      setBusyKey(null);
    }
  };

  if (session.status === "signedOut") {
    return (
      <View style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
        <PageHeader title="Rate your trip" />
        <View style={{ padding: 20 }}>
          <SignInPrompt icon="star-outline" body={tr("g_bookings")} returnTo={`/rate/${id}`} />
        </View>
      </View>
    );
  }
  if (parties === undefined) {
    return (
      <View style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
        <PageHeader title="Rate your trip" />
        <LoadingBlock />
      </View>
    );
  }

  const isRated = (p: Party) => p.alreadyRated || submitted[keyOf(p)];
  const pending = parties.filter((p) => !isRated(p));
  const allDone = parties.length > 0 && pending.length === 0;

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
      <PageHeader title="Rate your trip" />
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 40 }}>
        <Heading level={1}>How did everyone do?</Heading>
        <Body>
          Each partner is rated separately — your pickup spot, your driver and the servicer who restored the kit.
        </Body>

        {parties.length === 0 ? (
          <Card style={{ gap: 8, alignItems: "center", paddingVertical: 28 }}>
            <Ionicons name="happy-outline" size={40} color={t.colors.accent.plum} />
            <Body style={{ textAlign: "center" }}>Nothing to rate on this trip yet.</Body>
          </Card>
        ) : null}

        {parties.map((p) => {
          const k = keyOf(p);
          const rated = isRated(p);
          const d = draftFor(k);
          return (
            <Card key={k} style={{ gap: 12 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <View
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 999,
                    backgroundColor: t.colors.surface.lavender,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Ionicons name={ICONS[p.subjectType]} size={22} color={t.colors.accent.plum} />
                </View>
                <View style={{ flex: 1 }}>
                  <Body size="caption" weight="800" color={t.colors.text.secondary}>
                    {p.kind.toUpperCase()}
                  </Body>
                  <Heading level={3} numberOfLines={1}>
                    {p.name}
                  </Heading>
                </View>
                {p.ratingCount > 0 ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                    <Ionicons name="star" size={14} color={t.colors.rating.amber} />
                    <Body size="bodySm" weight="700" color={t.colors.text.ink}>
                      {p.ratingAvg.toFixed(1)}
                    </Body>
                  </View>
                ) : null}
              </View>

              {rated ? (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    backgroundColor: t.colors.success.pillBg,
                    paddingVertical: 10,
                    paddingHorizontal: 14,
                    borderRadius: 12,
                  }}
                >
                  <Ionicons name="checkmark-circle" size={20} color={t.colors.success.pillText} />
                  <Body weight="700" color={t.colors.success.pillText}>
                    Thanks — rated!
                  </Body>
                </View>
              ) : (
                <>
                  <View style={{ flexDirection: "row", gap: 8, justifyContent: "center", paddingVertical: 2 }}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Pressable key={n} onPress={() => patch(k, { stars: n })} hitSlop={6}>
                        <Ionicons
                          name={n <= d.stars ? "star" : "star-outline"}
                          size={36}
                          color={t.colors.rating.amber}
                        />
                      </Pressable>
                    ))}
                  </View>
                  <TextInput
                    value={d.text}
                    onChangeText={(v) => patch(k, { text: v })}
                    maxLength={1000}
                    placeholder={`Add a note about ${p.name} (optional)`}
                    placeholderTextColor={t.colors.text.secondary}
                    multiline
                    style={{
                      minHeight: 64,
                      color: t.colors.text.ink,
                      textAlignVertical: "top",
                      fontSize: 15,
                      backgroundColor: t.colors.surface.muted,
                      borderRadius: 12,
                      padding: 12,
                    }}
                  />
                  {errors[k] ? <Notice tone="error">{errors[k]}</Notice> : null}
                  {p.canRate ? (
                    <Button label="Submit rating" icon="checkmark" onPress={() => submitOne(p)} loading={busyKey === k} disabled={busyKey !== null && busyKey !== k} />
                  ) : (
                    <Body size="bodySm" style={{ textAlign: "center" }}>
                      {tr("err_REVIEW_NOT_OPEN_YET")}
                    </Body>
                  )}
                </>
              )}
            </Card>
          );
        })}

        {allDone ? (
          <Button label="Done" icon="heart" onPress={() => setDone(true)} style={{ marginTop: 4 }} />
        ) : null}
      </ScrollView>

      {done ? (
        <View
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(22,22,26,0.55)",
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
          }}
        >
          <Card style={{ width: "100%", maxWidth: 360, alignItems: "center", gap: 12, paddingVertical: 28 }}>
            <View
              style={{
                width: 72,
                height: 72,
                borderRadius: 999,
                backgroundColor: t.colors.success.pillBg,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="heart" size={36} color={t.colors.success.pillText} />
            </View>
            <Heading level={2}>Thank you!</Heading>
            <Body style={{ textAlign: "center" }}>Your ratings keep every partner in the network accountable.</Body>
            <Button label="Back to bookings" onPress={() => router.replace("/bookings")} style={{ alignSelf: "stretch" }} />
          </Card>
        </View>
      ) : null}
    </View>
  );
}
