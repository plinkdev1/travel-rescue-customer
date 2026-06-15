import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "convex/react";
import { api, type Id } from "../lib/api";
import { useTheme } from "../theme/theme";
import { Body, Button, Card, Divider, Heading, IconButton, Pill, StickyFooter } from "../components/ui";
import { formatMoney } from "../lib/format";

type Comp = "bag" | "clothing" | "footwear";
type Choice = "rent" | "keep";
const COMPONENTS: { key: Comp; label: string; icon: string }[] = [
  { key: "bag", label: "Luggage bag", icon: "🧳" },
  { key: "clothing", label: "Clothing set", icon: "👕" },
  { key: "footwear", label: "Footwear", icon: "👟" },
];
const MODE_LABEL: Record<string, string> = {
  order_ahead: "Order ahead", instant: "Instant", concierge: "Concierge",
};

function Chip({ active, label, onPress }: { active: boolean; label: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, marginRight: 8, marginBottom: 8,
        backgroundColor: active ? t.colors.brand.cta : t.colors.surface.page,
        borderWidth: 1.5, borderColor: active ? t.colors.brand.cta : t.colors.surface.muted,
      }}
    >
      <Body weight="700" color={active ? t.colors.brand.onPrimary : t.colors.text.ink}>{label}</Body>
    </Pressable>
  );
}

export default function BuildKit() {
  const t = useTheme();
  const router = useRouter();
  const tiers = useQuery(api.catalogue.listTiers, {});
  const config = useQuery(api.config.effective, {});
  const [tierId, setTierId] = useState<Id<"tiers"> | null>(null);
  const tier = useMemo(() => tiers?.find((x) => x._id === tierId) ?? tiers?.[0] ?? null, [tiers, tierId]);
  const skus = useQuery(api.pricing.skusForTier, tier ? { tierId: tier._id } : "skip");
  const [size, setSize] = useState<string | null>(null);
  const [mode, setMode] = useState<string | null>(null);
  const [days, setDays] = useState(3);
  const [choices, setChoices] = useState<Record<Comp, Choice>>({ bag: "rent", clothing: "rent", footwear: "rent" });
  const [protect, setProtect] = useState(true);

  const modes = config?.fulfilmentModes ?? ["order_ahead", "instant"];
  const activeMode = mode ?? modes[0];
  const activeSize = size ?? skus?.[0]?.sizeCode ?? "M";

  const quote = useQuery(
    api.pricing.quoteModular,
    tier ? { tierId: tier._id, days, componentChoices: choices, protectionOptIn: protect } : "skip",
  );
  const currency = "EUR";

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: t.spacing.gutter, paddingTop: 56, paddingBottom: 12 }}>
        <IconButton icon="chevron-back" onPress={() => router.back()} border={t.colors.surface.muted} />
        <Heading level={2}>Build your kit</Heading>
      </View>

      <ScrollView contentContainerStyle={{ padding: t.spacing.gutter, paddingBottom: 140, gap: 18 }}>
        {/* Tier */}
        <View>
          <Body weight="700" style={{ marginBottom: 8 }}>Tier</Body>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {(tiers ?? []).map((x) => (
              <Chip key={x._id} active={(tier?._id ?? null) === x._id} label={x.name} onPress={() => setTierId(x._id)} />
            ))}
          </View>
        </View>

        {/* Size */}
        <View>
          <Body weight="700" style={{ marginBottom: 8 }}>Size</Body>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {(skus ?? []).map((s) => (
              <Chip key={s._id} active={activeSize === s.sizeCode} label={s.sizeCode} onPress={() => setSize(s.sizeCode)} />
            ))}
          </View>
        </View>

        {/* Fulfilment mode (gated by tenant deployment config) */}
        <View>
          <Body weight="700" style={{ marginBottom: 8 }}>How you'll get it</Body>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {modes.map((m) => (
              <Chip key={m} active={activeMode === m} label={MODE_LABEL[m] ?? m} onPress={() => setMode(m)} />
            ))}
          </View>
        </View>

        {/* Days */}
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Body weight="700">Days</Body>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
            <IconButton icon="remove" onPress={() => setDays((d) => Math.max(1, d - 1))} border={t.colors.surface.muted} />
            <Heading level={3}>{days}</Heading>
            <IconButton icon="add" onPress={() => setDays((d) => d + 1)} border={t.colors.surface.muted} />
          </View>
        </View>

        {/* Components — rent or keep */}
        <View>
          <Body weight="700" style={{ marginBottom: 8 }}>Each piece — rent or keep</Body>
          {COMPONENTS.map((c) => {
            const line = quote?.components.find((l) => l.component === c.key);
            const auto = quote?.buyoutAutoConverted.includes(c.key);
            return (
              <Card key={c.key} style={{ marginBottom: 10 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <Body weight="700">{c.icon}  {c.label}</Body>
                  {line ? <Body weight="700">{formatMoney(line.chargeMinor, currency)}</Body> : null}
                </View>
                <View style={{ flexDirection: "row", marginTop: 10 }}>
                  {(["rent", "keep"] as Choice[]).map((ch) => (
                    <Chip key={ch} active={choices[c.key] === ch} label={ch === "rent" ? "Rent" : "Keep"} onPress={() => setChoices((p) => ({ ...p, [c.key]: ch }))} />
                  ))}
                  {auto ? <Pill label="Now yours (buyout)" bg={t.colors.surface.lavender} style={{ marginTop: 4 }} /> : null}
                </View>
              </Card>
            );
          })}
          <Body size="bodySm" color={t.colors.text.secondary}>Rent long enough and a piece auto-converts to yours at its buyout price — never overpay.</Body>
        </View>

        {/* Protection */}
        <Pressable onPress={() => setProtect((p) => !p)}>
          <Card>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Body weight="700">Kit Protection</Body>
                <Body size="bodySm" color={t.colors.text.secondary}>A discretionary guarantee (not insurance) that caps your liability.</Body>
              </View>
              <View style={{ width: 48, height: 28, borderRadius: 999, padding: 3, backgroundColor: protect ? t.colors.brand.cta : t.colors.surface.muted }}>
                <View style={{ width: 22, height: 22, borderRadius: 999, backgroundColor: "#fff", alignSelf: protect ? "flex-end" : "flex-start" }} />
              </View>
            </View>
          </Card>
        </Pressable>

        {/* Price breakdown */}
        <Card>
          <Heading level={3}>Your price</Heading>
          <View style={{ gap: 6, marginTop: 10 }}>
            <Row label="Kit fee" value={formatMoney(quote?.kitFeeMinor ?? 0, currency)} />
            {quote && quote.protectionMinor > 0 ? <Row label="Kit Protection" value={formatMoney(quote.protectionMinor, currency)} /> : null}
            <Row label={`Components (${days}d)`} value={formatMoney(quote?.componentChargeMinor ?? 0, currency)} />
            <Divider style={{ marginVertical: 6 }} />
            <Row label="Total now" value={formatMoney(quote?.totalMinor ?? 0, currency)} bold />
            <Row label="Refundable deposit" value={formatMoney(quote?.depositMinor ?? 0, currency)} muted />
          </View>
        </Card>
      </ScrollView>

      <StickyFooter>
        <Button label={`Reserve · ${formatMoney(quote?.totalMinor ?? 0, currency)}`} onPress={() => router.push("/bookings")} />
      </StickyFooter>
    </View>
  );
}

function Row({ label, value, bold, muted }: { label: string; value: string; bold?: boolean; muted?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
      <Body weight={bold ? "800" : "500"} color={muted ? t.colors.text.secondary : t.colors.text.ink}>{label}</Body>
      <Body weight={bold ? "800" : "700"} color={muted ? t.colors.text.secondary : t.colors.text.ink}>{value}</Body>
    </View>
  );
}
