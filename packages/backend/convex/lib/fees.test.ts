import { describe, expect, it } from "vitest";
import { computePayouts, applyRule, bps, DEFAULT_FEE_CONFIG } from "./fees";

describe("fee/payout engine", () => {
  it("applies bps and fixed rules in minor units", () => {
    expect(bps(1500, 10000)).toBe(1500); // 15% of 100.00
    expect(applyRule({ kind: "bps", value: 2000 }, 5000)).toBe(1000);
    expect(applyRule({ kind: "fixed", value: 400 }, 99999)).toBe(400);
  });

  it("splits a full handler≠returner + delivery + pickup journey", () => {
    const b = computePayouts({
      rentalMinor: 10000, // €100
      currency: "EUR",
      parties: { handler: true, returner: true, delivery: true, pickup: true, storageDays: 3, servicer: true },
    });
    const get = (role: string) => b.lines.find((l) => l.role === role)?.amountMinor ?? 0;
    expect(get("handler")).toBe(1500); // 15%
    expect(get("returner")).toBe(1000); // 10%
    expect(get("delivery")).toBe(400); // fixed leg
    expect(get("pickup")).toBe(400);
    expect(get("storage")).toBe(300); // 100 * 3 days
    expect(get("servicer")).toBe(1200); // 12%
    expect(b.providerTotalMinor).toBe(1500 + 1000 + 400 + 400 + 300 + 1200);
    expect(b.platformNetMinor).toBe(10000 - b.providerTotalMinor);
    expect(b.overAllocated).toBe(false);
  });

  it("only pays the parties actually involved (spot pickup, no driver/servicer)", () => {
    const b = computePayouts({
      rentalMinor: 6000,
      currency: "EUR",
      parties: { handler: true, returner: true },
    });
    expect(b.lines.map((l) => l.role).sort()).toEqual(["handler", "returner"]);
    expect(b.platformNetMinor).toBe(6000 - (900 + 600));
  });

  it("flags an over-allocated config and never lets platform net go negative", () => {
    const b = computePayouts({
      rentalMinor: 1000,
      currency: "EUR",
      config: { handlerFee: { kind: "fixed", value: 800 }, returnerFee: { kind: "fixed", value: 800 } },
      parties: { handler: true, returner: true },
    });
    expect(b.providerTotalMinor).toBe(1600);
    expect(b.overAllocated).toBe(true);
    expect(b.platformNetMinor).toBe(0);
  });

  it("exposes the headline commission as bps of rental", () => {
    const b = computePayouts({ rentalMinor: 10000, currency: "EUR", parties: {} });
    expect(b.platformCommissionMinor).toBe(bps(DEFAULT_FEE_CONFIG.platformCommissionBps, 10000));
  });
});
