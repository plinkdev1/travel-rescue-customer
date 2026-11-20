/**
 * The shape of the public API, enforced.
 *
 * Every function a client can call must say who may call it, by being built
 * with one of the builders in lib/functions.ts. This test reads every module and
 * fails when:
 *
 *   - a public function was defined with the raw `query`/`mutation` (no guard);
 *   - a function is callable without a session and is not on the reviewed list
 *     below — adding one is a decision, made here, in review;
 *   - any function takes an argument that names the caller, or a function that
 *     needs a session takes a tenant from the client;
 *   - the generated reference `docs/API-ACCESS.md` is out of date.
 */
import { describe, expect, test } from "vitest";
import { ACCESS_TAG } from "./lib/functions";
import { modules } from "./test.setup";

type Fn = { name: string; module: string; kind: "query" | "mutation" | "action"; access: string; args: string[] };

/** Callable with no session. Each one returns only data that is public by nature. */
const NO_SESSION_NEEDED = [
  // What a sign-in screen needs before anyone is signed in.
  "auth:providers",
  // The brand: theme, content, feature switches.
  "tenants:getCurrent",
  "tenants:getTheme",
  "config:effective",
  "content:onboarding",
  "content:tours",
  // The catalogue and where to get it.
  "catalogue:listTiers",
  "catalogue:getTierContents",
  "catalogueAdmin:listAddOns",
  "brandDrop:listForTenant",
  "pricing:skusForTier",
  "regions:list",
  "regions:get",
  "spots:nearby",
  "spots:ranked",
  "spots:get",
  "spots:searchByRadius",
  "nodes:nearby",
  "nodes:get",
  "reviews:listForSubject",
  // Liveness.
  "healthcheck:ping",
  // The one write: opening a demo account, only while the deployment allows it.
  "auth:signInDemo",
].sort();

/** Work signed out, and add only the caller's own details when signed in. */
const OPTIONAL_SESSION = ["users:me", "reservations:priceQuote", "pricing:quoteModular", "storage:url"].sort();

/** Sign-in functions built by the auth library (they authenticate; they are not guarded by a session). */
const SIGN_IN = [
  "signOut",
  "refreshSession",
  "isAuthenticated",
  "startSignInWithGoogle",
  "completeSignInWithGoogle",
  "startSignInWithApple",
  "completeSignInWithApple",
];
const EMAIL_SIGN_IN = [
  "signUpWithEmailPassword",
  "completeSignUpWithEmailPassword",
  "signInWithEmailPassword",
  "changePassword",
  "startPasswordRecovery",
  "checkPasswordRecovery",
  "completePasswordRecovery",
  "startChangeEmail",
  "completeChangeEmail",
  "sendEmailMagicLink",
  "signInWithEmailMagicLink",
];

/** Argument names that identify the caller. None may appear anywhere. */
const CALLER_ARGS = [
  "actorUserId", "actorAgentId", "actorDriverId", "actorServicerId", "actorHostId",
  "agentId", "driverId", "servicerId", "hostId", "reporterUserId", "providerUserId", "token", "sessionId",
];
/** `userId` is allowed only where it names someone ELSE: the account an administrator is managing. */
const USER_ID_IS_A_TARGET = ["admin:getUser", "admin:setUserRoles", "admin:disableUser", "admin:enableUser", "admin:endUserSessions", "admin:updateProvider"];
/** Tenant selectors are for public data only. */
const TENANT_ARGS = ["tenantId", "slug"];
/** …except choosing which brand to become a customer of. */
const TENANT_ARG_ALLOWED = ["users:joinTenant"];

async function publicFunctions(): Promise<Fn[]> {
  const out: Fn[] = [];
  for (const [path, load] of Object.entries(modules)) {
    const moduleName = path.replace(/^\.\//, "").replace(/\.ts$/, "");
    if (moduleName.startsWith("_generated/") || moduleName.startsWith("lib/") || /^(schema|convex\.config|auth\.config|crons)$/.test(moduleName)) continue;
    const exports = (await load()) as Record<string, any>;
    for (const [name, value] of Object.entries(exports)) {
      if (typeof value !== "function") continue;
      const isConvexFunction = value.isQuery === true || value.isMutation === true || value.isAction === true;
      if (!isConvexFunction || value.isPublic !== true) continue;
      const args = JSON.parse(value.exportArgs?.() ?? "{}");
      out.push({
        name: `${moduleName}:${name}`,
        module: moduleName,
        kind: value.isQuery ? "query" : value.isMutation ? "mutation" : "action",
        access: value[ACCESS_TAG] ?? (moduleName === "auth" || moduleName.startsWith("auth/") ? "sign-in" : "UNGUARDED"),
        args: args.type === "object" ? Object.keys(args.value ?? {}) : [],
      });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

describe("public API", () => {
  test("every public function declares who may call it", async () => {
    const unguarded = (await publicFunctions()).filter((f) => f.access === "UNGUARDED").map((f) => f.name);
    expect(unguarded).toEqual([]);
  });

  test("only the reviewed list answers without a session", async () => {
    const fns = await publicFunctions();
    expect(fns.filter((f) => f.access === "public").map((f) => f.name)).toEqual(NO_SESSION_NEEDED);
    expect(fns.filter((f) => f.access === "viewer").map((f) => f.name)).toEqual(OPTIONAL_SESSION);
  });

  test("the sign-in surface is exactly the library's functions, once per app", async () => {
    const signIn = (await publicFunctions()).filter((f) => f.access === "sign-in");
    expect(signIn.filter((f) => f.module === "auth").map((f) => f.name.split(":")[1]).sort()).toEqual([...SIGN_IN].sort());
    for (const app of ["customer", "partner", "driver", "servicer", "admin", "ops"]) {
      const names = signIn.filter((f) => f.module === `auth/${app}`).map((f) => f.name.split(":")[1]).sort();
      expect(names, `auth/${app}`).toEqual([...EMAIL_SIGN_IN].sort());
    }
    expect(signIn.length).toBe(SIGN_IN.length + 6 * EMAIL_SIGN_IN.length);
  });

  test("no function takes the caller's identity, and no guarded function takes a tenant", async () => {
    const offenders: string[] = [];
    for (const f of await publicFunctions()) {
      for (const arg of f.args) {
        if (CALLER_ARGS.includes(arg)) offenders.push(`${f.name}(${arg})`);
        if (arg === "userId" && !USER_ID_IS_A_TARGET.includes(f.name)) offenders.push(`${f.name}(${arg})`);
        const guarded = f.access !== "public" && f.access !== "viewer" && f.access !== "sign-in";
        if (guarded && TENANT_ARGS.includes(arg) && !TENANT_ARG_ALLOWED.includes(f.name)) offenders.push(`${f.name}(${arg})`);
      }
    }
    expect(offenders).toEqual([]);
  });

  test("docs/API-ACCESS.md lists every function and its access class", async () => {
    const fns = await publicFunctions();
    const label: Record<string, string> = {
      public: "anyone",
      viewer: "anyone (adds the caller's own data when signed in)",
      user: "signed in",
      platform: "platform staff",
      "sign-in": "sign-in",
    };
    const rows = fns
      .filter((f) => !f.module.startsWith("auth/"))
      .map((f) => `| \`${f.name}\` | ${f.kind} | ${f.access.startsWith("staff:") ? `staff with \`${f.access.slice(6)}\`` : label[f.access]} |`);
    const counts = new Map<string, number>();
    for (const f of fns) {
      const key = f.access.startsWith("staff:") ? "staff (permission)" : (label[f.access] ?? f.access);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const doc = [
      "# API access reference",
      "",
      "Generated by `packages/backend/convex/access.test.ts` — do not edit by hand.",
      "Run `pnpm --filter @rebound/backend test -- -u` after adding or changing a function.",
      "",
      "Every function a client can call, and who may call it. The caller is always",
      "resolved from the session; no function takes an identity as an argument, and",
      "a function that needs a session works only on the caller's own tenant.",
      "",
      `**${fns.length} functions.** ` + [...counts.entries()].sort().map(([k, n]) => `${n} ${k}`).join(" · "),
      "",
      "The e-mail sign-in functions exist once per app (`auth/customer`, `auth/partner`,",
      "`auth/driver`, `auth/servicer`, `auth/admin`, `auth/ops`) so that e-mailed links",
      "land on the app the person started in: " + EMAIL_SIGN_IN.map((n) => `\`${n}\``).join(", ") + ".",
      "",
      "| Function | Kind | Who may call it |",
      "| --- | --- | --- |",
      ...rows,
      "",
    ].join("\n");
    await expect(doc).toMatchFileSnapshot("../../../docs/API-ACCESS.md");
  });
});
