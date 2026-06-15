import React from "react";
import { View } from "react-native";
import { useQuery } from "convex/react";
import { api, type Id } from "../lib/api";
import { useTheme } from "../theme/theme";
import { Body, Card, Heading, Pill } from "./ui";

const HOP_LABEL: Record<string, string> = {
  hub_sealed: "Sealed at hub",
  staged: "Staged at point",
  dispensed: "Handed over",
  opened_by_customer: "You opened it",
  customer_resealed: "You resealed for return",
  received_at_node: "Return received",
  opened_at_qc: "Opened at QC hub",
};

/** The sealed-custody / seal-integrity trail for a reservation (renders nothing
 *  until there are custody events — so legacy reservations are unaffected). */
export function CustodyTimeline({ reservationId }: { reservationId: Id<"reservations"> }) {
  const t = useTheme();
  const events = useQuery(api.fulfilment.custodyTimeline, { reservationId });
  if (!events || events.length === 0) return null;
  return (
    <Card>
      <Heading level={3}>Custody &amp; seal trail</Heading>
      <View style={{ marginTop: 12, gap: 12 }}>
        {events.map((e, i) => (
          <View key={i} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={{ width: 9, height: 9, borderRadius: 999, backgroundColor: e.sealIntegrity === "ok" ? t.colors.brand.cta : "#B42318" }} />
              <Body weight="700">{HOP_LABEL[e.hop] ?? e.hop}</Body>
            </View>
            <Pill label={e.sealIntegrity === "ok" ? "seal ✓" : e.sealIntegrity} bg={t.colors.surface.lavender} />
          </View>
        ))}
      </View>
    </Card>
  );
}
