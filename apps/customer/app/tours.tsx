import React, { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "convex/react";
import { api } from "../lib/api";
import { useTheme } from "../theme/theme";
import { PageHeader } from "../components/PageHeader";
import { Body, Button, Card, Heading } from "../components/ui";

type Tour = NonNullable<ReturnType<typeof useTours>>[number];
function useTours() {
  return useQuery(api.content.tours, { app: "customer" });
}

export default function Tours() {
  const t = useTheme();
  const tours = useTours();
  const [active, setActive] = useState<Tour | null>(null);
  const [step, setStep] = useState(0);

  const start = (tour: Tour) => {
    setActive(tour);
    setStep(0);
  };
  const next = () => {
    if (!active) return;
    if (step >= active.steps.length - 1) setActive(null);
    else setStep(step + 1);
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
      <PageHeader title="Guided tours" />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <Body size="bodyLg" style={{ marginBottom: 16 }}>
          Short walkthroughs of how Travel Rescue works. Replay any of them, any time.
        </Body>
        <View style={{ gap: 14 }}>
          {(tours ?? []).map((tour) => (
            <Card key={tour._id} style={{ gap: 10 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <View
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: t.radii.tile,
                    backgroundColor: t.colors.surface.lavender,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Ionicons name="navigate-circle-outline" size={24} color={t.colors.accent.plum} />
                </View>
                <View style={{ flex: 1 }}>
                  <Heading level={3}>{tour.title}</Heading>
                  <Body size="bodySm">{tour.steps.length} steps</Body>
                </View>
              </View>
              {tour.description ? <Body size="bodySm">{tour.description}</Body> : null}
              <Button label="Replay tour" icon="play" variant="secondary" onPress={() => start(tour)} />
            </Card>
          ))}
        </View>
      </ScrollView>

      {active ? (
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
          <Card style={{ width: "100%", maxWidth: 360, gap: 14 }}>
            <View style={{ flexDirection: "row", gap: 6 }}>
              {active.steps.map((s, i) => (
                <View
                  key={i}
                  style={{
                    flex: 1,
                    height: 5,
                    borderRadius: 999,
                    backgroundColor: i <= step ? t.colors.brand.cta : t.colors.surface.muted,
                  }}
                />
              ))}
            </View>
            <Heading level={2}>{active.steps[step].title}</Heading>
            <Body size="bodyLg">{active.steps[step].body}</Body>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 }}>
              <Pressable onPress={() => setActive(null)} hitSlop={10}>
                <Body weight="700" color={t.colors.text.secondary}>
                  Close
                </Body>
              </Pressable>
              <Button
                label={step >= active.steps.length - 1 ? "Done" : "Next"}
                onPress={next}
                style={{ paddingHorizontal: 32, height: 48 }}
              />
            </View>
          </Card>
        </View>
      ) : null}
    </View>
  );
}
