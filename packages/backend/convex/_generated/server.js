/* eslint-disable */
/**
 * OFFLINE SHIM — hand-authored to mirror Convex's generated output so the
 * backend typechecks and runs under `convex-test` without network egress to
 * *.convex.dev. `npx convex dev`/`codegen` will overwrite this file verbatim
 * once Convex egress is allowed. Do not add hand-written logic here.
 */
import {
  actionGeneric,
  httpActionGeneric,
  queryGeneric,
  mutationGeneric,
  internalActionGeneric,
  internalMutationGeneric,
  internalQueryGeneric,
} from "convex/server";

export const query = queryGeneric;
export const internalQuery = internalQueryGeneric;
export const mutation = mutationGeneric;
export const internalMutation = internalMutationGeneric;
export const action = actionGeneric;
export const internalAction = internalActionGeneric;
export const httpAction = httpActionGeneric;
