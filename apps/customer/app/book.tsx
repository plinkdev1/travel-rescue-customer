import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQuery } from "convex/react";
import { api, type Id } from "../lib/api";
import { useTheme } from "../theme/theme";
import { FunnelTopBar, Stepper } from "../components/AppHeader";
import { Body, Button, Card, Heading, StickyFooter } from "../components/ui";
import { ChoiceSection } from "../components/ChoiceSection";
import { formatMoney } from "../lib/format";
import { useAppStore } from "../store/appStore";
import { useSession } from "../lib/auth";
import { errorCode, errorMessage } from "../lib/errors";
import { useT } from "../lib/i18n";
import { rememberReturnTo } from "../lib/nav";
import { AddressPicker } from "../components/AddressPicker";
import { Notice } from "../components/forms";

const DAY = 24 * 60 * 60 * 1000;

/** A fresh id for one booking attempt: sending it again returns the booking it made. */
const newRequestId = () => `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

const startOfDay = (n: number) => {
  const d = new Date(n);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

// ---- Calendar ------------------------------------------------------------

function Calendar({
  startAt,
  endAt,
  onSelect,
}: {
  startAt: number;
  endAt: number;
  onSelect: (start: number, end: number) => void;
}) {
  const t = useTheme();
  const [view, setView] = useState(() => {
    const d = new Date(startAt);
    return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  });
  const viewDate = new Date(view);
  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const monthName = viewDate.toLocaleDateString("en", { month: "long", year: "numeric" });
  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7; // Mon-first
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const today = startOfDay(Date.now());

  const cells: (number | null)[] = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d).getTime());

  // Range selection is two taps: the first sets the start (and collapses the
  // range to that day), the second — if later — sets the end. Any other tap
  // starts a new range.
  const [awaitingEnd, setAwaitingEnd] = useState(false);
  const tap = (ts: number) => {
    if (ts < today) return;
    if (awaitingEnd && ts > startAt) {
      onSelect(startAt, ts);
      setAwaitingEnd(false);
    } else {
      onSelect(ts, ts);
      setAwaitingEnd(true);
    }
  };
  const isRange = endAt > startAt;

  return (
    <Card style={{ backgroundColor: t.colors.surface.muted, padding: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <Pressable onPress={() => setView(new Date(year, month - 1, 1).getTime())} hitSlop={8} style={iconCircle(t)}>
          <Ionicons name="chevron-back" size={18} color={t.colors.text.ink} />
        </Pressable>
        <Heading level={3}>{monthName}</Heading>
        <Pressable onPress={() => setView(new Date(year, month + 1, 1).getTime())} hitSlop={8} style={iconCircle(t)}>
          <Ionicons name="chevron-forward" size={18} color={t.colors.text.ink} />
        </Pressable>
      </View>
      <View style={{ flexDirection: "row" }}>
        {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => (
          <Body key={d} size="caption" style={{ flex: 1, textAlign: "center" }}>
            {d}
          </Body>
        ))}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 4 }}>
        {cells.map((ts, i) => {
          if (ts === null) return <View key={`e${i}`} style={{ width: `${100 / 7}%`, height: 44 }} />;
          const inRange = ts >= startAt && ts <= endAt;
          const isStart = ts === startAt;
          const isEnd = ts === endAt;
          const isEdge = isStart || isEnd;
          const past = ts < today;
          const isToday = ts === today;
          const day = new Date(ts).getDate();
          return (
            <Pressable
              key={ts}
              onPress={() => tap(ts)}
              disabled={past}
              accessibilityRole="button"
              accessibilityLabel={new Date(ts).toLocaleDateString("en", { weekday: "long", day: "numeric", month: "long" })}
              accessibilityState={{ selected: inRange, disabled: past }}
              style={{ width: `${100 / 7}%`, height: 44, alignItems: "center", justifyContent: "center" }}
            >
              {/* Continuous band behind the selected days; half-width on the edges so the ends stay round. */}
              {isRange && inRange ? (
                <View
                  style={{
                    position: "absolute",
                    top: 3,
                    bottom: 3,
                    left: isStart ? "50%" : 0,
                    right: isEnd ? "50%" : 0,
                    backgroundColor: t.colors.surface.lavender,
                  }}
                />
              ) : null}
              <View
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 999,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: isEdge ? t.colors.brand.cta : "transparent",
                  borderWidth: isToday && !isEdge ? 1.5 : 0,
                  borderColor: t.colors.brand.cta,
                }}
              >
                <Body
                  weight={inRange ? "800" : "500"}
                  color={isEdge ? t.colors.brand.onPrimary : t.colors.text.ink}
                  style={{ opacity: past ? 0.35 : 1 }}
                >
                  {day}
                </Body>
              </View>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}

const iconCircle = (t: ReturnType<typeof useTheme>) => ({
  width: 36,
  height: 36,
  borderRadius: 999 as const,
  backgroundColor: t.colors.surface.page,
  alignItems: "center" as const,
  justifyContent: "center" as const,
});

// ---- Funnel --------------------------------------------------------------

export default function Book() {
  const t = useTheme();
  const router = useRouter();
  const { draft, setDraft, resetDraft } = useAppStore();
  const params = useLocalSearchParams<{ step?: string; tierId?: string; spotId?: string; mode?: string }>();
  const tiers = useQuery(api.catalogue.listTiers, {});
  // Fulfilment comes from the draft, but can be deep-linked (e.g. ?mode=delivery).
  const fulfillmentMode =
    params.mode === "delivery" || params.mode === "spot_pickup" || params.mode === "locker"
      ? (params.mode as typeof draft.fulfillmentMode)
      : draft.fulfillmentMode;

  const { t: tr } = useT();
  const session = useSession();
  const signedIn = session.status === "signedIn";
  const initialStep = Math.min(2, Math.max(0, Number(params.step ?? 0) || 0));
  // The review step needs a kit: without one (a stale link), start at choosing it.
  const [step, setStep] = useState(() => (initialStep === 2 && !(params.tierId ?? draft.tierId) ? 1 : initialStep));
  // Dates come back from the draft when the funnel is re-opened (after signing in, say).
  const draftDatesValid = draft.startAt !== undefined && draft.endAt !== undefined && draft.startAt >= startOfDay(Date.now()) && draft.endAt >= draft.startAt;
  const [startAt, setStartAt] = useState(() => (draftDatesValid ? draft.startAt! : startOfDay(Date.now() + DAY)));
  const [endAt, setEndAt] = useState(() => (draftDatesValid ? draft.endAt! : startOfDay(Date.now() + 3 * DAY)));
  const [tierId, setTierId] = useState<string | undefined>(params.tierId ?? draft.tierId);
  const effectiveSpotId = params.spotId ?? draft.spotId;
  const createReservation = useMutation(api.reservations.createReservation);
  const [quantity, setQuantity] = useState(draft.quantity ?? 1);
  const [waiver, setWaiver] = useState(draft.waiver ?? false);
  const [reserved, setReserved] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // One id per booking attempt, so a retry after a dropped connection cannot book twice.
  const [requestId] = useState(newRequestId);
  // Optional paid add-ons / seasonal packages the traveller can attach to the kit.
  const [addOnIds, setAddOnIds] = useState<string[]>(draft.addOnIds ?? []);
  // Customer choice (E12): home-city return region + intake point + preferred driver.
  const [returnRegionId, setReturnRegionId] = useState<string | undefined>(draft.regionId);
  const [returnSpotId, setReturnSpotId] = useState<string | undefined>(undefined);
  const [driverId, setDriverId] = useState<string | undefined>(undefined);
  // Delivery: where to. (Chosen from the signed-in person's own addresses.)
  const [deliveryAddressId, setDeliveryAddressId] = useState<Id<"addresses"> | undefined>(draft.deliveryAddressId as Id<"addresses"> | undefined);
  const [useCredit, setUseCredit] = useState(true);

  // A discount code is checked once by the server ("claimed") and then applies
  // to quotes and to the booking; typing a code changes nothing by itself.
  const claimed = useQuery(api.discounts.mine, signedIn ? {} : "skip");
  const claimCode = useMutation(api.discounts.claim);
  const clearCode = useMutation(api.discounts.clear);
  const [code, setCode] = useState("");
  const [codeBusy, setCodeBusy] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);

  // Add-ons are scoped to the chosen tier's level (and their seasonal window).
  const selectedTier = (tiers ?? []).find((tr) => tr._id === tierId);
  const addOns = useQuery(
    api.catalogueAdmin.listAddOns,
    selectedTier ? { tierLevel: selectedTier.level } : "skip",
  );
  // Drop any selected add-on that's no longer offered for the current tier.
  const availableIds = new Set((addOns ?? []).map((a) => a._id as string));
  const selectedAddOnIds = addOnIds.filter((id) => availableIds.has(id));
  const toggleAddOn = (id: string) =>
    setAddOnIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const quote = useQuery(
    api.reservations.priceQuote,
    tierId
      ? {
          tierId: tierId as Id<"tiers">,
          startAt,
          endAt,
          quantity,
          spotId: effectiveSpotId ? (effectiveSpotId as Id<"spots">) : undefined,
          waiver,
          discountCode: claimed?.code,
          applyCredit: signedIn && useCredit,
          fulfillmentMode,
          addOnIds: selectedAddOnIds.length ? (selectedAddOnIds as Id<"addOns">[]) : undefined,
          deliveryAddressId: fulfillmentMode === "delivery" && signedIn ? deliveryAddressId : undefined,
        }
      : "skip",
  );
  const currency = quote?.currency ?? "EUR";
  const walletMinor = session.user?.walletCreditMinor ?? 0;
  const walletUsable = walletMinor > 0 && session.user?.walletCurrency === currency;

  /** Keep what has been chosen, so it survives a trip to the sign-in screen. */
  const saveDraft = () =>
    setDraft({ tierId, startAt, endAt, quantity, waiver, spotId: effectiveSpotId, fulfillmentMode, addOnIds: selectedAddOnIds, deliveryAddressId });
  const goSignIn = () => {
    saveDraft();
    rememberReturnTo("/book?step=2");
    router.push("/signin");
  };

  const applyCode = async () => {
    const wanted = code.trim();
    if (!wanted || codeBusy) return;
    if (!signedIn) {
      goSignIn();
      return;
    }
    setCodeBusy(true);
    setCodeError(null);
    try {
      const result = await claimCode({ code: wanted });
      if (result.valid) setCode("");
      else setCodeError(result.reason === "EXPIRED" ? "That code has expired." : result.reason === "EXHAUSTED" ? "That code has been used up." : "That code isn't valid.");
    } catch (cause) {
      setCodeError(errorMessage(tr, cause));
    } finally {
      setCodeBusy(false);
    }
  };

  const titles = ["When do you need it?", "Choose your kit", "Review & confirm"];
  const canContinue = step === 0 ? startAt > 0 : step === 1 ? !!tierId : true;

  const onContinue = async () => {
    if (step < 2) {
      setStep(step + 1);
      return;
    }
    // One submission at a time: a second tap while the first is in flight
    // must not create a second reservation.
    if (submitting || reserved) return;
    if (!tierId) return;
    if (session.status === "loading") return;
    if (!signedIn) {
      goSignIn();
      return;
    }
    if (fulfillmentMode === "delivery" && deliveryAddressId === undefined) {
      setSubmitError(tr("err_ADDRESS_REQUIRED"));
      return;
    }
    saveDraft();
    setSubmitError(null);
    setSubmitting(true);
    try {
      await createReservation({
        tierId: tierId as Id<"tiers">,
        startAt,
        endAt,
        quantity,
        fulfillmentMode,
        spotId: effectiveSpotId ? (effectiveSpotId as Id<"spots">) : undefined,
        waiver,
        discountCode: claimed?.code,
        applyCredit: useCredit,
        addOnIds: selectedAddOnIds.length ? (selectedAddOnIds as Id<"addOns">[]) : undefined,
        deliveryAddressId: fulfillmentMode === "delivery" ? deliveryAddressId : undefined,
        returnRegionId: returnRegionId ? (returnRegionId as Id<"serviceRegions">) : undefined,
        returnSpotId: returnSpotId ? (returnSpotId as Id<"spots">) : undefined,
        deliveryDriverId: driverId ? (driverId as Id<"users">) : undefined,
        clientRequestId: requestId,
      });
      // Only a resolved mutation counts as a booking.
      setReserved(true);
    } catch (e) {
      // A code the backend names gets its own sentence; anything else — a dropped
      // connection included — gets the reassurance that nothing was charged.
      setSubmitError(errorCode(e) !== null ? errorMessage(tr, e) : tr("err_BOOKING_FAILED"));
    } finally {
      setSubmitting(false);
    }
  };
  const onBack = () => (step === 0 ? router.back() : setStep(step - 1));

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
      <FunnelTopBar step={step + 1} total={3} onBack={onBack} onClose={() => router.replace("/home")} />

      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 140 }} showsVerticalScrollIndicator={false}>
        <Heading level={1} style={{ marginBottom: 18 }}>
          {titles[step]}
        </Heading>

        {step === 0 ? (
          <View style={{ gap: 18 }}>
            <Calendar
              startAt={startAt}
              endAt={endAt}
              onSelect={(s, e) => {
                setStartAt(s);
                setEndAt(e);
              }}
            />
            <View style={{ flexDirection: "row", gap: 12 }}>
              <TimeField label={fulfillmentMode === "delivery" ? "Delivery time" : "Pickup time"} value="14:00" />
              <TimeField label="Return time" value="18:00" />
            </View>
          </View>
        ) : null}

        {step === 1 ? (
          <View style={{ gap: 12 }}>
            {(tiers ?? []).map((tier) => {
              const selected = tier._id === tierId;
              return (
                <Pressable key={tier._id} onPress={() => setTierId(tier._id)}>
                  <Card
                    style={{
                      borderWidth: 2,
                      borderColor: selected ? t.colors.brand.cta : "transparent",
                      gap: 6,
                    }}
                  >
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                      <Heading level={3}>{tier.name}</Heading>
                      <Ionicons
                        name={selected ? "radio-button-on" : "radio-button-off"}
                        size={22}
                        color={selected ? t.colors.brand.cta : t.colors.text.secondary}
                      />
                    </View>
                    <Body size="bodySm">{tier.summary}</Body>
                    <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4, marginTop: 4 }}>
                      <Heading level={3} color={t.colors.text.ink}>
                        {formatMoney(tier.dailyPriceMinor, currency)}
                      </Heading>
                      <Body size="bodySm">/ day · deposit {formatMoney(tier.depositMinor, currency)}</Body>
                    </View>
                  </Card>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {step === 2 ? (
          <View style={{ gap: 16 }}>
            <Card style={{ gap: 12 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Body size="bodyLg" color={t.colors.text.ink} weight="700">
                  Quantity
                </Body>
                <Stepper value={quantity} min={1} max={5} onChange={setQuantity} />
              </View>
              <View style={{ height: 1, backgroundColor: t.colors.surface.muted }} />
              <Pressable onPress={() => setWaiver(!waiver)} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <Ionicons name="shield-checkmark-outline" size={22} color={t.colors.accent.plum} />
                <View style={{ flex: 1 }}>
                  <Body size="bodyLg" color={t.colors.text.ink} weight="700">
                    Kit Protection
                  </Body>
                  <Body size="bodySm">Covers accidental damage during your rental.</Body>
                </View>
                <Ionicons
                  name={waiver ? "checkbox" : "square-outline"}
                  size={24}
                  color={waiver ? t.colors.brand.cta : t.colors.text.secondary}
                />
              </Pressable>
            </Card>

            {addOns && addOns.length > 0 ? (
              <Card style={{ gap: 12 }}>
                <View style={{ gap: 2 }}>
                  <Body size="bodyLg" color={t.colors.text.ink} weight="700">
                    Add-ons & extras
                  </Body>
                  <Body size="bodySm">Optional packages for your rescue kit.</Body>
                </View>
                {addOns.map((a) => {
                  const on = selectedAddOnIds.includes(a._id);
                  return (
                    <Pressable
                      key={a._id}
                      onPress={() => toggleAddOn(a._id)}
                      style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
                    >
                      <Ionicons
                        name={a.kind === "seasonal" ? "snow-outline" : a.kind === "package" ? "cube-outline" : "add-circle-outline"}
                        size={22}
                        color={t.colors.accent.plum}
                      />
                      <View style={{ flex: 1 }}>
                        <Body size="bodyLg" color={t.colors.text.ink} weight="700">
                          {a.name}
                        </Body>
                        {a.description ? <Body size="bodySm">{a.description}</Body> : null}
                        <Body size="bodySm" weight="700" color={t.colors.text.ink}>
                          {formatMoney(a.priceMinor, a.currency ?? currency)}
                        </Body>
                      </View>
                      <Ionicons
                        name={on ? "checkbox" : "square-outline"}
                        size={24}
                        color={on ? t.colors.brand.cta : t.colors.text.secondary}
                      />
                    </Pressable>
                  );
                })}
              </Card>
            ) : null}

            {fulfillmentMode === "delivery" ? (
              signedIn ? (
                <AddressPicker value={deliveryAddressId} onChange={setDeliveryAddressId} />
              ) : (
                <Card style={{ gap: 10 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Ionicons name="location-outline" size={20} color={t.colors.accent.plum} />
                    <Body size="bodyLg" color={t.colors.text.ink} weight="700">
                      Deliver to
                    </Body>
                  </View>
                  <Body size="bodySm">{tr("g_book")}</Body>
                  <Button label={tr("au_signIn")} icon="log-in-outline" variant="secondary" onPress={goSignIn} style={{ height: 46 }} />
                </Card>
              )
            ) : null}

            <ChoiceSection
              fulfillmentMode={fulfillmentMode}
              defaultRegionId={draft.regionId}
              returnRegionId={returnRegionId}
              setReturnRegionId={setReturnRegionId}
              returnSpotId={returnSpotId}
              setReturnSpotId={setReturnSpotId}
              driverId={driverId}
              setDriverId={setDriverId}
            />

            <Card style={{ gap: 10 }}>
              <Body size="bodyLg" color={t.colors.text.ink} weight="700">
                Discount code
              </Body>
              {claimed ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <Ionicons name="checkmark-circle" size={24} color={t.colors.success.text} />
                  <View style={{ flex: 1 }}>
                    <Body weight="800" color={t.colors.text.ink}>
                      {claimed.code}
                    </Body>
                    <Body size="bodySm">{quote?.appliedCode ? "Applied to this booking." : "This code doesn't apply to this booking."}</Body>
                  </View>
                  <Pressable onPress={() => void clearCode({})} hitSlop={8} accessibilityRole="button">
                    <Body weight="700" color={t.colors.brand.cta}>
                      Remove
                    </Body>
                  </Pressable>
                </View>
              ) : (
                <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
                  <TextInput
                    value={code}
                    onChangeText={(value) => {
                      setCode(value);
                      setCodeError(null);
                    }}
                    accessibilityLabel="Discount code"
                    autoCapitalize="characters"
                    autoCorrect={false}
                    placeholder="TRAVEL10"
                    placeholderTextColor={t.colors.text.secondary}
                    onSubmitEditing={applyCode}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      height: 48,
                      borderRadius: 12,
                      paddingHorizontal: 14,
                      backgroundColor: t.colors.surface.muted,
                      color: t.colors.text.ink,
                      fontSize: 16,
                      fontWeight: "700",
                    }}
                  />
                  <Button label="Apply" variant="secondary" onPress={applyCode} loading={codeBusy} disabled={!code.trim()} style={{ height: 48, paddingHorizontal: 18 }} />
                </View>
              )}
              {codeError ? (
                <Body size="bodySm" color="#9A2C2C">
                  {codeError}
                </Body>
              ) : null}
            </Card>

            {signedIn && walletUsable ? (
              <Card>
                <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: useCredit }} onPress={() => setUseCredit(!useCredit)} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <Ionicons name="wallet-outline" size={22} color={t.colors.accent.plum} />
                  <View style={{ flex: 1 }}>
                    <Body size="bodyLg" color={t.colors.text.ink} weight="700">
                      Use my wallet credit
                    </Body>
                    <Body size="bodySm">{formatMoney(walletMinor, currency)} available</Body>
                  </View>
                  <Ionicons name={useCredit ? "checkbox" : "square-outline"} size={24} color={useCredit ? t.colors.brand.cta : t.colors.text.secondary} />
                </Pressable>
              </Card>
            ) : null}

            <PriceBreakdown quote={quote} currency={currency} />
          </View>
        ) : null}
      </ScrollView>

      <StickyFooter>
        {step === 2 && quote ? (
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 10 }}>
            <Body color={t.colors.text.secondary}>Total due now</Body>
            <Heading level={3}>{formatMoney(quote.totalMinor, currency)}</Heading>
          </View>
        ) : null}
        {step === 2 && submitError ? (
          <View
            accessibilityRole="alert"
            style={{
              flexDirection: "row",
              gap: 8,
              alignItems: "flex-start",
              backgroundColor: "#FDECEC",
              borderRadius: 12,
              padding: 12,
              marginBottom: 10,
            }}
          >
            <Ionicons name="alert-circle" size={18} color="#9A2C2C" style={{ marginTop: 1 }} />
            <Body size="bodySm" color="#9A2C2C" style={{ flex: 1 }}>
              {submitError}
            </Body>
          </View>
        ) : null}
        {step === 2 && session.status === "signedOut" ? (
          <Notice tone="info" style={{ marginBottom: 10 }}>
            {tr("g_book")}
          </Notice>
        ) : null}
        <Button
          label={step < 2 ? "Continue" : !signedIn && session.status !== "loading" ? tr("au_signIn") : fulfillmentMode === "delivery" ? "Book a delivery" : "Reserve"}
          icon={step < 2 ? "arrow-forward" : signedIn ? "lock-closed" : "log-in-outline"}
          disabled={!canContinue}
          loading={submitting}
          onPress={onContinue}
        />
      </StickyFooter>

      {reserved ? (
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
              <Ionicons name="checkmark" size={40} color={t.colors.success.pillText} />
            </View>
            <Heading level={2}>Reserved!</Heading>
            <Body style={{ textAlign: "center" }}>
              Your booking is confirmed. You&apos;ll find the details and your pickup code under Bookings.
            </Body>
            {session.user?.isDemo ? (
              <Body size="bodySm" style={{ textAlign: "center" }}>
                Demo mode — no payment was taken.
              </Body>
            ) : null}
            <Button
              label="View bookings"
              onPress={() => {
                resetDraft();
                router.replace("/bookings");
              }}
              style={{ alignSelf: "stretch", marginTop: 6 }}
            />
          </Card>
        </View>
      ) : null}
    </View>
  );
}

function TimeField({ label, value }: { label: string; value: string }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, gap: 6 }}>
      <Body size="bodySm" weight="700" color={t.colors.text.ink}>
        {label}
      </Body>
      <View
        style={{
          height: 52,
          borderRadius: 12,
          paddingHorizontal: 14,
          backgroundColor: t.colors.surface.muted,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Body color={t.colors.text.ink} weight="700">
          {value}
        </Body>
        <Ionicons name="chevron-down" size={18} color={t.colors.text.ink} />
      </View>
    </View>
  );
}

function PriceBreakdown({
  quote,
  currency,
}: {
  quote: ReturnType<typeof useQuery<typeof api.reservations.priceQuote>> | undefined;
  currency: string;
}) {
  const t = useTheme();
  if (!quote) return null;
  const Line = ({ label, value, strong, accent }: { label: string; value: string; strong?: boolean; accent?: string }) => (
    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
      <Body color={strong ? t.colors.text.ink : t.colors.text.secondary} weight={strong ? "800" : "500"}>
        {label}
      </Body>
      <Body color={accent ?? (strong ? t.colors.text.ink : t.colors.text.secondary)} weight={strong ? "800" : "600"}>
        {value}
      </Body>
    </View>
  );
  return (
    <Card style={{ gap: 10 }}>
      <Line label={`Rental (${quote.days} × ${formatMoney(quote.tier.dailyPriceMinor, currency)})`} value={formatMoney(quote.rentalMinor, currency)} />
      {quote.addOnsMinor > 0 ? <Line label="Add-ons" value={formatMoney(quote.addOnsMinor, currency)} /> : null}
      {quote.deliveryFeeMinor > 0 ? <Line label="Delivery fee" value={formatMoney(quote.deliveryFeeMinor, currency)} /> : null}
      {quote.discountMinor > 0 ? (
        <Line label="Discount" value={`−${formatMoney(quote.discountMinor, currency)}`} accent={t.colors.success.text} />
      ) : null}
      {quote.waiverMinor > 0 ? <Line label="Kit Protection" value={formatMoney(quote.waiverMinor, currency)} /> : null}
      {quote.creditAppliedMinor > 0 ? (
        <Line label="Wallet credit" value={`−${formatMoney(quote.creditAppliedMinor, currency)}`} accent={t.colors.success.text} />
      ) : null}
      <View style={{ height: 1, backgroundColor: t.colors.surface.muted }} />
      <Line label="Total due now" value={formatMoney(quote.totalMinor, currency)} strong />
      <Line label="Refundable deposit" value={formatMoney(quote.depositMinor, currency)} />
    </Card>
  );
}
