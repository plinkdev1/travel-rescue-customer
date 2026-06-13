import React, { useRef, useState } from "react";
import { Image, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "convex/react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../lib/api";
import { useTheme, useBrand } from "../theme/theme";
import { Body, Button, Heading } from "../components/ui";
import { useAppStore } from "../store/appStore";

export default function Onboarding() {
  const t = useTheme();
  const router = useRouter();
  const { brandName } = useBrand();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const slides = useQuery(api.content.onboarding, { app: "customer" });
  const [idx, setIdx] = useState(0);
  const scrollRef = useRef<ScrollView>(null);
  const setDone = useAppStore((s) => s.setOnboardingComplete);

  const finish = () => {
    setDone(true);
    router.replace("/home");
  };

  if (slides === undefined) {
    return (
      <View style={{ flex: 1, backgroundColor: t.colors.brand.primary, alignItems: "center", justifyContent: "center" }}>
        <Heading level={0} color="#FFFFFF">
          {brandName}
        </Heading>
        <Body color={t.colors.surface.lavender} style={{ marginTop: 6 }}>
          Back on your feet in minutes.
        </Body>
      </View>
    );
  }

  const isLast = idx >= slides.length - 1;
  const goNext = () => {
    if (isLast) return finish();
    const n = idx + 1;
    scrollRef.current?.scrollTo({ x: n * width, animated: true });
    setIdx(n);
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
      <View style={{ position: "absolute", top: insets.top + 8, right: 16, zIndex: 5 }}>
        <Pressable onPress={finish} hitSlop={10}>
          <Body weight="700" color={t.colors.text.secondary}>
            Skip
          </Body>
        </Pressable>
      </View>

      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setIdx(Math.round(e.nativeEvent.contentOffset.x / width))}
        style={{ flex: 1 }}
      >
        {slides.map((s) => (
          <View key={s._id} style={{ width, flex: 1, paddingTop: insets.top + 60, paddingHorizontal: 28 }}>
            <View
              style={{
                height: 320,
                borderRadius: t.radii.card,
                overflow: "hidden",
                backgroundColor: t.colors.surface.lavender,
              }}
            >
              {s.imageUrl ? <Image source={{ uri: s.imageUrl }} style={{ width: "100%", height: "100%" }} /> : null}
            </View>
            <Heading level={1} style={{ marginTop: 32 }}>
              {s.title}
            </Heading>
            <Body size="bodyLg" style={{ marginTop: 12 }}>
              {s.body}
            </Body>
          </View>
        ))}
      </ScrollView>

      <View style={{ paddingHorizontal: 28, paddingBottom: insets.bottom + 24, gap: 20 }}>
        <View style={{ flexDirection: "row", justifyContent: "center", gap: 8 }}>
          {slides.map((s, i) => (
            <View
              key={s._id}
              style={{
                width: i === idx ? 22 : 8,
                height: 8,
                borderRadius: 999,
                backgroundColor: i === idx ? t.colors.brand.cta : t.colors.surface.muted,
              }}
            />
          ))}
        </View>
        <Button label={isLast ? "Get started" : "Continue"} onPress={goNext} />
      </View>
    </View>
  );
}
