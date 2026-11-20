/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as addresses from "../addresses.js";
import type * as admin from "../admin.js";
import type * as auth from "../auth.js";
import type * as auth_admin from "../auth/admin.js";
import type * as auth_customer from "../auth/customer.js";
import type * as auth_driver from "../auth/driver.js";
import type * as auth_ops from "../auth/ops.js";
import type * as auth_partner from "../auth/partner.js";
import type * as auth_servicer from "../auth/servicer.js";
import type * as authCallbacks from "../authCallbacks.js";
import type * as bootstrap from "../bootstrap.js";
import type * as brandDrop from "../brandDrop.js";
import type * as catalogue from "../catalogue.js";
import type * as catalogueAdmin from "../catalogueAdmin.js";
import type * as chat from "../chat.js";
import type * as config from "../config.js";
import type * as content from "../content.js";
import type * as crons from "../crons.js";
import type * as discounts from "../discounts.js";
import type * as driver from "../driver.js";
import type * as email from "../email.js";
import type * as fulfilment from "../fulfilment.js";
import type * as healthcheck from "../healthcheck.js";
import type * as host from "../host.js";
import type * as integrations from "../integrations.js";
import type * as invitations from "../invitations.js";
import type * as lib_access from "../lib/access.js";
import type * as lib_accounts from "../lib/accounts.js";
import type * as lib_authSetup from "../lib/authSetup.js";
import type * as lib_chatState from "../lib/chatState.js";
import type * as lib_custody from "../lib/custody.js";
import type * as lib_dispatch from "../lib/dispatch.js";
import type * as lib_emailTemplates from "../lib/emailTemplates.js";
import type * as lib_env from "../lib/env.js";
import type * as lib_featureFlags from "../lib/featureFlags.js";
import type * as lib_fees from "../lib/fees.js";
import type * as lib_functions from "../lib/functions.js";
import type * as lib_geo from "../lib/geo.js";
import type * as lib_identity from "../lib/identity.js";
import type * as lib_inventory from "../lib/inventory.js";
import type * as lib_money from "../lib/money.js";
import type * as lib_nodes from "../lib/nodes.js";
import type * as lib_notify from "../lib/notify.js";
import type * as lib_observe from "../lib/observe.js";
import type * as lib_paymentAdapter from "../lib/paymentAdapter.js";
import type * as lib_payments from "../lib/payments.js";
import type * as lib_pricing from "../lib/pricing.js";
import type * as lib_protection from "../lib/protection.js";
import type * as lib_random from "../lib/random.js";
import type * as lib_rateLimits from "../lib/rateLimits.js";
import type * as lib_rbac from "../lib/rbac.js";
import type * as lib_reservationStateMachine from "../lib/reservationStateMachine.js";
import type * as lib_safety from "../lib/safety.js";
import type * as lib_secret from "../lib/secret.js";
import type * as lib_session from "../lib/session.js";
import type * as lib_sessionPolicy from "../lib/sessionPolicy.js";
import type * as lib_tenant from "../lib/tenant.js";
import type * as lib_validators from "../lib/validators.js";
import type * as maintenance from "../maintenance.js";
import type * as markets from "../markets.js";
import type * as metrics from "../metrics.js";
import type * as migrations from "../migrations.js";
import type * as nodes from "../nodes.js";
import type * as notifications from "../notifications.js";
import type * as partner from "../partner.js";
import type * as payments from "../payments.js";
import type * as payouts from "../payouts.js";
import type * as pricing from "../pricing.js";
import type * as privacy from "../privacy.js";
import type * as protection from "../protection.js";
import type * as referral from "../referral.js";
import type * as regions from "../regions.js";
import type * as reports from "../reports.js";
import type * as reservations from "../reservations.js";
import type * as reviews from "../reviews.js";
import type * as safety from "../safety.js";
import type * as seed from "../seed.js";
import type * as servicer from "../servicer.js";
import type * as spots from "../spots.js";
import type * as storage from "../storage.js";
import type * as tenants from "../tenants.js";
import type * as ugc from "../ugc.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  addresses: typeof addresses;
  admin: typeof admin;
  auth: typeof auth;
  "auth/admin": typeof auth_admin;
  "auth/customer": typeof auth_customer;
  "auth/driver": typeof auth_driver;
  "auth/ops": typeof auth_ops;
  "auth/partner": typeof auth_partner;
  "auth/servicer": typeof auth_servicer;
  authCallbacks: typeof authCallbacks;
  bootstrap: typeof bootstrap;
  brandDrop: typeof brandDrop;
  catalogue: typeof catalogue;
  catalogueAdmin: typeof catalogueAdmin;
  chat: typeof chat;
  config: typeof config;
  content: typeof content;
  crons: typeof crons;
  discounts: typeof discounts;
  driver: typeof driver;
  email: typeof email;
  fulfilment: typeof fulfilment;
  healthcheck: typeof healthcheck;
  host: typeof host;
  integrations: typeof integrations;
  invitations: typeof invitations;
  "lib/access": typeof lib_access;
  "lib/accounts": typeof lib_accounts;
  "lib/authSetup": typeof lib_authSetup;
  "lib/chatState": typeof lib_chatState;
  "lib/custody": typeof lib_custody;
  "lib/dispatch": typeof lib_dispatch;
  "lib/emailTemplates": typeof lib_emailTemplates;
  "lib/env": typeof lib_env;
  "lib/featureFlags": typeof lib_featureFlags;
  "lib/fees": typeof lib_fees;
  "lib/functions": typeof lib_functions;
  "lib/geo": typeof lib_geo;
  "lib/identity": typeof lib_identity;
  "lib/inventory": typeof lib_inventory;
  "lib/money": typeof lib_money;
  "lib/nodes": typeof lib_nodes;
  "lib/notify": typeof lib_notify;
  "lib/observe": typeof lib_observe;
  "lib/paymentAdapter": typeof lib_paymentAdapter;
  "lib/payments": typeof lib_payments;
  "lib/pricing": typeof lib_pricing;
  "lib/protection": typeof lib_protection;
  "lib/random": typeof lib_random;
  "lib/rateLimits": typeof lib_rateLimits;
  "lib/rbac": typeof lib_rbac;
  "lib/reservationStateMachine": typeof lib_reservationStateMachine;
  "lib/safety": typeof lib_safety;
  "lib/secret": typeof lib_secret;
  "lib/session": typeof lib_session;
  "lib/sessionPolicy": typeof lib_sessionPolicy;
  "lib/tenant": typeof lib_tenant;
  "lib/validators": typeof lib_validators;
  maintenance: typeof maintenance;
  markets: typeof markets;
  metrics: typeof metrics;
  migrations: typeof migrations;
  nodes: typeof nodes;
  notifications: typeof notifications;
  partner: typeof partner;
  payments: typeof payments;
  payouts: typeof payouts;
  pricing: typeof pricing;
  privacy: typeof privacy;
  protection: typeof protection;
  referral: typeof referral;
  regions: typeof regions;
  reports: typeof reports;
  reservations: typeof reservations;
  reviews: typeof reviews;
  safety: typeof safety;
  seed: typeof seed;
  servicer: typeof servicer;
  spots: typeof spots;
  storage: typeof storage;
  tenants: typeof tenants;
  ugc: typeof ugc;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  auth: import("@convex-dev/auth/_generated/component.js").ComponentApi<"auth">;
  authEmail: import("@convex-dev/auth/components/email/_generated/component.js").ComponentApi<"authEmail">;
  authPassword: import("@convex-dev/auth/components/password/_generated/component.js").ComponentApi<"authPassword">;
  authGoogle: import("@convex-dev/auth/components/google/_generated/component.js").ComponentApi<"authGoogle">;
  authApple: import("@convex-dev/auth/components/apple/_generated/component.js").ComponentApi<"authApple">;
  resend: import("@convex-dev/resend/_generated/component.js").ComponentApi<"resend">;
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
};
