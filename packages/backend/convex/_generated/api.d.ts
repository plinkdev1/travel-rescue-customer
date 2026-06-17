/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as admin from "../admin.js";
import type * as auth from "../auth.js";
import type * as bootstrap from "../bootstrap.js";
import type * as brandDrop from "../brandDrop.js";
import type * as catalogue from "../catalogue.js";
import type * as catalogueAdmin from "../catalogueAdmin.js";
import type * as chat from "../chat.js";
import type * as config from "../config.js";
import type * as content from "../content.js";
import type * as driver from "../driver.js";
import type * as fulfilment from "../fulfilment.js";
import type * as healthcheck from "../healthcheck.js";
import type * as host from "../host.js";
import type * as integrations from "../integrations.js";
import type * as lib_adminAuth from "../lib/adminAuth.js";
import type * as lib_authThrottle from "../lib/authThrottle.js";
import type * as lib_chatState from "../lib/chatState.js";
import type * as lib_custody from "../lib/custody.js";
import type * as lib_dispatch from "../lib/dispatch.js";
import type * as lib_featureFlags from "../lib/featureFlags.js";
import type * as lib_fees from "../lib/fees.js";
import type * as lib_geo from "../lib/geo.js";
import type * as lib_inventory from "../lib/inventory.js";
import type * as lib_money from "../lib/money.js";
import type * as lib_nodes from "../lib/nodes.js";
import type * as lib_notify from "../lib/notify.js";
import type * as lib_observe from "../lib/observe.js";
import type * as lib_paymentAdapter from "../lib/paymentAdapter.js";
import type * as lib_payments from "../lib/payments.js";
import type * as lib_pricing from "../lib/pricing.js";
import type * as lib_protection from "../lib/protection.js";
import type * as lib_rbac from "../lib/rbac.js";
import type * as lib_reservationStateMachine from "../lib/reservationStateMachine.js";
import type * as lib_safety from "../lib/safety.js";
import type * as lib_secret from "../lib/secret.js";
import type * as lib_tenant from "../lib/tenant.js";
import type * as markets from "../markets.js";
import type * as metrics from "../metrics.js";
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
  admin: typeof admin;
  auth: typeof auth;
  bootstrap: typeof bootstrap;
  brandDrop: typeof brandDrop;
  catalogue: typeof catalogue;
  catalogueAdmin: typeof catalogueAdmin;
  chat: typeof chat;
  config: typeof config;
  content: typeof content;
  driver: typeof driver;
  fulfilment: typeof fulfilment;
  healthcheck: typeof healthcheck;
  host: typeof host;
  integrations: typeof integrations;
  "lib/adminAuth": typeof lib_adminAuth;
  "lib/authThrottle": typeof lib_authThrottle;
  "lib/chatState": typeof lib_chatState;
  "lib/custody": typeof lib_custody;
  "lib/dispatch": typeof lib_dispatch;
  "lib/featureFlags": typeof lib_featureFlags;
  "lib/fees": typeof lib_fees;
  "lib/geo": typeof lib_geo;
  "lib/inventory": typeof lib_inventory;
  "lib/money": typeof lib_money;
  "lib/nodes": typeof lib_nodes;
  "lib/notify": typeof lib_notify;
  "lib/observe": typeof lib_observe;
  "lib/paymentAdapter": typeof lib_paymentAdapter;
  "lib/payments": typeof lib_payments;
  "lib/pricing": typeof lib_pricing;
  "lib/protection": typeof lib_protection;
  "lib/rbac": typeof lib_rbac;
  "lib/reservationStateMachine": typeof lib_reservationStateMachine;
  "lib/safety": typeof lib_safety;
  "lib/secret": typeof lib_secret;
  "lib/tenant": typeof lib_tenant;
  markets: typeof markets;
  metrics: typeof metrics;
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

export declare const components: {};
