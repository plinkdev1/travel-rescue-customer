import React, { useState } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQuery } from "convex/react";
import { api, type Id } from "../../lib/api";
import { useTheme } from "../../theme/theme";
import { PageHeader } from "../../components/PageHeader";
import { Body, Button, Card, Heading } from "../../components/ui";

export default function Rate() {
  const t = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const tracking = useQuery(api.reservations.tracking, { reservationId: id as Id<"reservations"> });
  const me = useQuery(api.users.getDemoCustomer, {});
  const create = useMutation(api.reviews.create);
  const [stars, setStars] = useState(5);
  const [text, setText] = useState("");
  const [done, setDone] = useState(false);

  if (tracking === undefined) return <View style={{ flex: 1, backgroundColor: t.colors.surface.lavender }} />;

  const subject =
    tracking.fulfillmentMode === "delivery" && tracking.moverId
      ? { type: "driver" as const, subjectId: tracking.moverId as string, label: tracking.moverName ?? "your driver" }
      : tracking.spotId
        ? { type: "spot" as const, subjectId: tracking.spotId as string, label: tracking.spotName ?? "the spot" }
        : { type: "experience" as const, subjectId: id as string, label: "your experience" };

  const submit = async () => {
    if (!me) return;
    await create({
      userId: me._id,
      subjectType: subject.type,
      subjectId: subject.subjectId,
      stars,
      text: text || undefined,
      reservationId: id as Id<"reservations">,
    });
    setDone(true);
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
      <PageHeader title="Rate your trip" />
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }}>
        <Heading level={1}>How was {subject.label}?</Heading>
        <Body>Your rating helps other travellers and keeps quality high.</Body>

        <View style={{ flexDirection: "row", gap: 8, justifyContent: "center", paddingVertical: 8 }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Pressable key={n} onPress={() => setStars(n)} hitSlop={6}>
              <Ionicons name={n <= stars ? "star" : "star-outline"} size={44} color={t.colors.rating.amber} />
            </Pressable>
          ))}
        </View>

        <Card>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Add a comment (optional)"
            placeholderTextColor={t.colors.text.secondary}
            multiline
            style={{ minHeight: 90, color: t.colors.text.ink, textAlignVertical: "top", fontSize: 16 }}
          />
        </Card>

        <Button label="Submit rating" icon="checkmark" onPress={submit} disabled={!me} />
      </ScrollView>

      {done ? (
        <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(22,22,26,0.55)", alignItems: "center", justifyContent: "center", padding: 24 }}>
          <Card style={{ width: "100%", maxWidth: 360, alignItems: "center", gap: 12, paddingVertical: 28 }}>
            <View style={{ width: 72, height: 72, borderRadius: 999, backgroundColor: t.colors.success.pillBg, alignItems: "center", justifyContent: "center" }}>
              <Ionicons name="heart" size={36} color={t.colors.success.pillText} />
            </View>
            <Heading level={2}>Thank you!</Heading>
            <Body style={{ textAlign: "center" }}>Your {stars}★ rating was submitted.</Body>
            <Button label="Back to bookings" onPress={() => router.replace("/bookings")} style={{ alignSelf: "stretch" }} />
          </Card>
        </View>
      ) : null}
    </View>
  );
}
