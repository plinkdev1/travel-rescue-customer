/**
 * "Deliver to" — choose one of your saved addresses, or add one.
 *
 * An address is a line of text plus a point on the map. The point starts at the
 * centre of the city you pick and, where there is a map, you move it to your
 * door. Whether we deliver there is the backend's answer (`servedBy`), not a
 * guess made here; an address outside every delivery area can be saved but not
 * chosen.
 */
import React, { useEffect, useState } from "react";
import { Platform, Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery } from "convex/react";
import { api, type Id } from "../lib/api";
import { errorMessage } from "../lib/errors";
import { useTheme } from "../theme/theme";
import { useT } from "../lib/i18n";
import { Field, Notice, TextLink } from "./forms";
import MapView from "./Map/MapView";
import { Body, Button, Card, Pill } from "./ui";

const LABELS = ["Hotel", "Home", "Work", "Airport"];

export function AddressPicker({ value, onChange }: { value: Id<"addresses"> | undefined; onChange: (addressId: Id<"addresses"> | undefined) => void }) {
  const t = useTheme();
  const { t: tr } = useT();
  const addresses = useQuery(api.addresses.list, {});
  const regions = useQuery(api.regions.list, {});
  const add = useMutation(api.addresses.add);
  const remove = useMutation(api.addresses.remove);

  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState("Hotel");
  const [formatted, setFormatted] = useState("");
  const [regionId, setRegionId] = useState<string | null>(null);
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Pre-select: keep a valid choice, otherwise the default address we deliver to.
  useEffect(() => {
    if (addresses === undefined) return;
    const served = addresses.filter((a) => a.servedBy !== null);
    if (value !== undefined && served.some((a) => a._id === value)) return;
    onChange(served[0]?._id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addresses, value]);

  // With nothing saved yet, go straight to the form.
  useEffect(() => {
    if (addresses !== undefined && addresses.length === 0) setAdding(true);
  }, [addresses]);

  // The pin starts in the middle of the chosen city.
  const region = (regions ?? []).find((r) => r._id === regionId) ?? regions?.[0];
  useEffect(() => {
    if (region !== undefined && regionId === null) {
      setRegionId(region._id);
      setPin(region.centerGeo);
    }
  }, [region, regionId]);

  const save = async () => {
    if (saving || pin === null) return;
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const result = await add({ label: label.trim() || "Address", formatted: formatted.trim(), geo: pin });
      if (result.servedBy !== null) onChange(result.addressId);
      else setNotice("Saved — but we don't deliver there yet. Choose an address in one of our cities.");
      setAdding(false);
      setFormatted("");
    } catch (cause) {
      setError(errorMessage(tr, cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Ionicons name="location-outline" size={20} color={t.colors.accent.plum} />
        <Body size="bodyLg" color={t.colors.text.ink} weight="700">
          Deliver to
        </Body>
      </View>

      {(addresses ?? []).map((a) => {
        const selected = a._id === value;
        const served = a.servedBy !== null;
        return (
          <Pressable
            key={a._id}
            accessibilityRole="radio"
            aria-checked={selected}
            disabled={!served}
            onPress={() => onChange(a._id)}
            style={{ flexDirection: "row", alignItems: "center", gap: 12, opacity: served ? 1 : 0.6 }}
          >
            <Ionicons name={selected ? "radio-button-on" : "radio-button-off"} size={22} color={selected ? t.colors.brand.cta : t.colors.text.secondary} />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <Body weight="700" color={t.colors.text.ink}>
                  {a.label}
                </Body>
                {served ? <Pill label={a.servedBy!.name} bg={t.colors.surface.lavender} color={t.colors.accent.plum} /> : <Pill label="Outside our delivery areas" bg="#FBE0E0" color="#9A2C2C" />}
              </View>
              <Body size="bodySm">{a.formatted}</Body>
            </View>
            {!selected ? (
              <Pressable
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${a.label}`}
                onPress={() => {
                  setError(null);
                  void remove({ addressId: a._id }).catch((cause: unknown) => setError(errorMessage(tr, cause)));
                }}
              >
                <Ionicons name="trash-outline" size={18} color={t.colors.text.secondary} />
              </Pressable>
            ) : null}
          </Pressable>
        );
      })}

      {notice ? <Notice tone="info">{notice}</Notice> : null}
      {error && !adding ? <Notice tone="error">{error}</Notice> : null}

      {adding ? (
        <View style={{ gap: 12, paddingTop: addresses && addresses.length > 0 ? 8 : 0, borderTopWidth: addresses && addresses.length > 0 ? 1 : 0, borderTopColor: t.colors.surface.muted }}>
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {LABELS.map((name) => (
              <Pressable key={name} onPress={() => setLabel(name)} accessibilityRole="radio" accessibilityLabel={name} aria-checked={label === name}>
                <Pill label={name} bg={label === name ? t.colors.brand.cta : t.colors.surface.muted} color={label === name ? t.colors.brand.onPrimary : t.colors.text.ink} />
              </Pressable>
            ))}
          </View>
          <Field label="Address" value={formatted} onChangeText={setFormatted} placeholder="Street and number, postcode, city" autoCapitalize="words" autoComplete="street-address" />
          <View style={{ gap: 6 }}>
            <Body size="bodySm" weight="700" color={t.colors.text.ink}>
              City
            </Body>
            <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
              {(regions ?? []).map((r) => (
                <Pressable
                  key={r._id}
                  onPress={() => {
                    setRegionId(r._id);
                    setPin(r.centerGeo);
                  }}
                  accessibilityRole="radio"
                  accessibilityLabel={r.cityName}
                  aria-checked={r._id === regionId}
                >
                  <Pill label={r.cityName} bg={r._id === regionId ? t.colors.brand.cta : t.colors.surface.muted} color={r._id === regionId ? t.colors.brand.onPrimary : t.colors.text.ink} />
                </Pressable>
              ))}
            </View>
          </View>
          {Platform.OS === "web" && pin !== null ? (
            <View style={{ gap: 6 }}>
              <View style={{ height: 180, borderRadius: 14, overflow: "hidden" }}>
                <MapView center={pin} zoom={15} markers={[{ id: "pin", lat: pin.lat, lng: pin.lng }]} selectedId="pin" onPressMap={setPin} tint={t.colors.brand.primary} />
              </View>
              <Body size="bodySm">Tap the map to move the pin to your door.</Body>
            </View>
          ) : null}
          {error ? <Notice tone="error">{error}</Notice> : null}
          <Button label="Save address" icon="checkmark" onPress={save} loading={saving} disabled={formatted.trim().length < 5 || pin === null} style={{ height: 48 }} />
          {addresses && addresses.length > 0 ? <TextLink label={tr("cancel")} onPress={() => setAdding(false)} /> : null}
        </View>
      ) : (
        <TextLink align="left" label="Add another address" onPress={() => setAdding(true)} />
      )}
    </Card>
  );
}
