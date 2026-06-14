/**
 * Feature flags + deployment shapes (Addendum 1 §7) — pure. The per-tenant config
 * that lets ONE codebase serve three deployment shapes:
 *   A · owned hub + sealed 3rd-party network
 *   B · partner back-room hub + their lockers/spots
 *   C · central assembly → pure sealed/locker network
 * `resolveFeatureConfig` merges a tenant's partial config over the defaults and
 * applies invariants (protection is never insurance; modes ∩ shape-supported).
 */

export type DeploymentShape = "A_owned_hub" | "B_partner_hub" | "C_central_sealed";
export type FulfilmentModeV2 = "order_ahead" | "instant" | "concierge";
export type HubOwnership = "platform" | "partner" | "mixed";
export type SizingModel = "tiered_sizes" | "generous_unisex";

export type FeatureConfig = {
  deploymentShape: DeploymentShape;
  trustedHubOwnership: HubOwnership;
  fulfilmentModes: FulfilmentModeV2[];
  lockersEnabled: boolean;
  conciergeEnabled: boolean;
  deliveryEnabled: boolean;
  protectionEnabled: boolean;
  protectionIsInsurance: boolean;
  brandDropEnabled: boolean;
  ugcEngineEnabled: boolean;
  componentKeepEnabled: boolean;
  sizingModel: SizingModel;
};

export const DEFAULT_FEATURE_CONFIG: FeatureConfig = {
  deploymentShape: "A_owned_hub",
  trustedHubOwnership: "platform",
  fulfilmentModes: ["order_ahead", "instant"],
  lockersEnabled: true,
  conciergeEnabled: false,
  deliveryEnabled: true,
  protectionEnabled: true,
  protectionIsInsurance: false,
  brandDropEnabled: true,
  ugcEngineEnabled: true,
  componentKeepEnabled: true,
  sizingModel: "tiered_sizes",
};

/** Fulfilment modes a deployment shape can support before per-tenant overrides. */
export function shapeBaseModes(shape: DeploymentShape): FulfilmentModeV2[] {
  switch (shape) {
    case "A_owned_hub":
      return ["order_ahead", "instant", "concierge"];
    case "B_partner_hub":
      return ["order_ahead", "instant"];
    case "C_central_sealed":
      return ["instant"]; // pure sealed/locker network → pre-sealed stock only
  }
}

export function resolveFeatureConfig(partial?: Partial<FeatureConfig> | null): FeatureConfig {
  const c: FeatureConfig = { ...DEFAULT_FEATURE_CONFIG, ...(partial ?? {}) };
  // Invariant: Kit Protection is never insurance, whatever a tenant sets.
  c.protectionIsInsurance = false;
  // A pure sealed/locker network has no staffed concierge.
  if (c.deploymentShape === "C_central_sealed") c.conciergeEnabled = false;
  // Effective modes = requested ∩ shape-supported, with concierge gated by its flag.
  const base = new Set(shapeBaseModes(c.deploymentShape));
  c.fulfilmentModes = c.fulfilmentModes.filter((m) => base.has(m) && (m !== "concierge" || c.conciergeEnabled));
  if (c.fulfilmentModes.length === 0) c.fulfilmentModes = ["instant"]; // never leave a tenant with no way to fulfil
  return c;
}

export function modeEnabled(config: FeatureConfig, mode: FulfilmentModeV2): boolean {
  return config.fulfilmentModes.includes(mode);
}
