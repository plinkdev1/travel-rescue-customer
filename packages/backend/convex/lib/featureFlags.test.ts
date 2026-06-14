import { describe, expect, test } from "vitest";
import { resolveFeatureConfig, shapeBaseModes, modeEnabled, DEFAULT_FEATURE_CONFIG } from "./featureFlags";

describe("feature flags + deployment shapes (Addendum 1 §7)", () => {
  test("defaults are sane and protection is never insurance", () => {
    const c = resolveFeatureConfig();
    expect(c.deploymentShape).toBe("A_owned_hub");
    expect(c.protectionIsInsurance).toBe(false);
    expect(modeEnabled(c, "order_ahead")).toBe(true);
  });

  test("the insurance invariant holds even if a tenant tries to set it true", () => {
    const c = resolveFeatureConfig({ protectionIsInsurance: true });
    expect(c.protectionIsInsurance).toBe(false);
  });

  test("shape C (pure sealed/locker) collapses to instant-only and disables concierge", () => {
    const c = resolveFeatureConfig({ deploymentShape: "C_central_sealed", fulfilmentModes: ["order_ahead", "instant", "concierge"], conciergeEnabled: true });
    expect(c.fulfilmentModes).toEqual(["instant"]);
    expect(c.conciergeEnabled).toBe(false);
  });

  test("shape A keeps concierge only when its flag is on", () => {
    const off = resolveFeatureConfig({ deploymentShape: "A_owned_hub", fulfilmentModes: ["order_ahead", "instant", "concierge"], conciergeEnabled: false });
    expect(off.fulfilmentModes).toEqual(["order_ahead", "instant"]);
    const on = resolveFeatureConfig({ deploymentShape: "A_owned_hub", fulfilmentModes: ["order_ahead", "instant", "concierge"], conciergeEnabled: true });
    expect(on.fulfilmentModes).toContain("concierge");
  });

  test("modes never resolve empty + shapeBaseModes per shape", () => {
    expect(resolveFeatureConfig({ fulfilmentModes: [] }).fulfilmentModes).toEqual(["instant"]);
    expect(shapeBaseModes("B_partner_hub")).toEqual(["order_ahead", "instant"]);
    expect(DEFAULT_FEATURE_CONFIG.deliveryEnabled).toBe(true);
  });
});
