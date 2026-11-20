#!/usr/bin/env node
/**
 * Generates packages/api/convexApi.ts — the backend's public API as one typed,
 * self-contained file — and optionally copies it into the satellite repositories.
 *
 *   pnpm api            regenerate
 *   pnpm api --sync     regenerate and copy into each satellite repository checked out beside this one
 *   pnpm api --check    fail if the committed file (or a satellite's copy) is out of date
 *
 * How: it loads the backend with the TypeScript compiler and, for every public
 * function, writes out the type of its arguments and of its result in full —
 * no reference to the schema or to any backend file survives, so a repository
 * that holds only this one file gets every call and every field it reads checked.
 * Nothing needs to be running.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const BACKEND = path.join(ROOT, "packages/backend");
const CONVEX = path.join(BACKEND, "convex");
const API_DTS = path.join(CONVEX, "_generated/api.d.ts");
const OUT = path.join(ROOT, "packages/api/convexApi.ts");
/** Satellite repositories and where each keeps its copy. */
const SATELLITES = {
  "travel-rescue-partner": "lib/convexApi.ts",
  "travel-rescue-driver": "lib/convexApi.ts",
  "travel-rescue-servicer": "lib/convexApi.ts",
  "travel-rescue-admin": "lib/convexApi.ts",
  "travel-rescue-internal-ops": "src/convexApi.ts",
};

const require = createRequire(path.join(BACKEND, "package.json"));
const ts = require("typescript");
const prettier = createRequire(path.join(ROOT, "package.json"))("prettier");

const HEADER = `/**
 * GENERATED — do not edit. The public API of the Travel Rescue backend.
 *
 * Source: travel-rescue-customer/packages/backend. Regenerate there with \`pnpm api\`
 * (and \`pnpm api --sync\` to refresh the copies in the other repositories).
 * Arguments and results are exact: a wrong argument, or a field the backend does
 * not return, is a compile error.
 */
/* eslint-disable */
import { type FunctionReference, anyApi } from "convex/server";
import { type GenericId as Id } from "convex/values";

export const api: PublicApiType = anyApi as unknown as PublicApiType;
`;

/** Function modules the generated API must know about (so a stale `_generated/` is caught). */
function functionModules() {
  const out = [];
  const walk = (dir, prefix) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith("_") || entry.name.startsWith(".")) continue;
      if (entry.isDirectory()) walk(path.join(dir, entry.name), `${prefix}${entry.name}/`);
      else if (/\.ts$/.test(entry.name) && !/\.(test|d|config)\.ts$/.test(entry.name) && entry.name !== "schema.ts") {
        out.push(`${prefix}${entry.name.replace(/\.ts$/, "")}`);
      }
    }
  };
  walk(CONVEX, "");
  return out;
}

function assertCodegenIsFresh() {
  const dts = fs.readFileSync(API_DTS, "utf8");
  const known = new Set([...dts.matchAll(/from "\.\.\/([^"]+)\.js"/g)].map((m) => m[1]));
  const missing = functionModules().filter((m) => !known.has(m) && !m.startsWith("lib/") && !m.startsWith("test"));
  if (missing.length > 0) {
    throw new Error(
      `convex/_generated/api.d.ts does not know these modules: ${missing.join(", ")}.\n` +
        "Run the backend once (`pnpm --filter @rebound/backend dev`) so it regenerates, then run this again.",
    );
  }
}

function loadProgram() {
  const configFile = ts.readConfigFile(path.join(BACKEND, "tsconfig.json"), ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(configFile.config, ts.sys, BACKEND);
  const program = ts.createProgram({ rootNames: [API_DTS], options: { ...parsed.options, noEmit: true } });
  return { program, checker: program.getTypeChecker() };
}

const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const MAX_DEPTH = 24;

/** Writes a type out structurally. `stats.loose` counts the places it had to give up (`any`). */
function makePrinter(checker, stats) {
  const F = ts.TypeFlags;

  const has = (type, flag) => (type.flags & flag) !== 0;
  const isUndefinedLike = (type) => has(type, F.Undefined | F.Void);

  /** A Convex document id: `string & { __tableName: "users" }`. */
  function idOf(type, depth, stack) {
    const alias = type.aliasSymbol?.name;
    if ((alias === "Id" || alias === "GenericId") && type.aliasTypeArguments?.length === 1) {
      return `Id<${print(type.aliasTypeArguments[0], depth + 1, stack)}>`;
    }
    if (!type.isIntersection()) return null;
    if (!type.types.some((t) => has(t, F.String))) return null;
    for (const part of type.types) {
      const table = part.getProperty?.("__tableName");
      if (table !== undefined) return `Id<${print(checker.getTypeOfSymbol(table), depth + 1, stack)}>`;
    }
    return null;
  }

  function printUnion(types, depth, stack) {
    const parts = [];
    let sawTrue = false;
    let sawFalse = false;
    for (const member of types) {
      if (has(member, F.BooleanLiteral)) {
        if (checker.typeToString(member) === "true") sawTrue = true;
        else sawFalse = true;
        continue;
      }
      parts.push(print(member, depth + 1, stack));
    }
    if (sawTrue && sawFalse) parts.push("boolean");
    else if (sawTrue) parts.push("true");
    else if (sawFalse) parts.push("false");
    const unique = [...new Set(parts)];
    if (unique.includes("any")) return "any";
    return unique.length === 0 ? "never" : unique.join(" | ");
  }

  function printObject(type, depth, stack) {
    if (type.getCallSignatures().length > 0 || type.getConstructSignatures().length > 0) {
      stats.loose += 1;
      return "any";
    }
    const lines = [];
    for (const prop of checker.getPropertiesOfType(type)) {
      const name = prop.getName();
      if (name.startsWith("__@")) continue; // well-known symbols (iterators and the like)
      let propType = checker.getTypeOfSymbol(prop);
      let optional = (prop.flags & ts.SymbolFlags.Optional) !== 0;
      // A field that may be undefined is simply absent on the wire.
      if (propType.isUnion() && propType.types.some(isUndefinedLike)) {
        optional = true;
        const rest = propType.types.filter((t) => !isUndefinedLike(t));
        lines.push(`${IDENT.test(name) ? name : JSON.stringify(name)}?: ${rest.length === 0 ? "never" : printUnion(rest, depth, stack)};`);
        continue;
      }
      if (isUndefinedLike(propType)) continue;
      lines.push(`${IDENT.test(name) ? name : JSON.stringify(name)}${optional ? "?" : ""}: ${print(propType, depth + 1, stack)};`);
    }
    const indexes = checker.getIndexInfosOfType(type);
    if (lines.length === 0 && indexes.length === 1) {
      return `Record<${print(indexes[0].keyType, depth + 1, stack)}, ${print(indexes[0].type, depth + 1, stack)}>`;
    }
    for (const index of indexes) {
      lines.push(`[key: ${print(index.keyType, depth + 1, stack)}]: ${print(index.type, depth + 1, stack)};`);
    }
    return lines.length === 0 ? "Record<string, never>" : `{ ${lines.join(" ")} }`;
  }

  function print(type, depth = 0, stack = []) {
    if (has(type, F.Any)) return "any";
    if (has(type, F.Unknown)) return "unknown";
    if (has(type, F.Never)) return "never";
    if (has(type, F.Null)) return "null";
    if (isUndefinedLike(type)) return "undefined";
    if (has(type, F.StringLiteral)) return JSON.stringify(type.value);
    if (has(type, F.NumberLiteral)) return String(type.value);
    if (has(type, F.BooleanLiteral)) return checker.typeToString(type);
    if (has(type, F.BigIntLiteral)) return "bigint";
    if (has(type, F.String | F.TemplateLiteral | F.StringMapping)) return "string";
    if (has(type, F.Number)) return "number";
    if (has(type, F.BigInt)) return "bigint";
    if (has(type, F.Boolean)) return "boolean";

    if (depth > MAX_DEPTH || stack.includes(type)) {
      stats.loose += 1;
      return "any";
    }
    const next = [...stack, type];

    const id = idOf(type, depth, next);
    if (id !== null) return id;
    if (type.isUnion()) return printUnion(type.types, depth, next);
    if (type.isIntersection()) {
      // Two object shapes merged: print the combined properties.
      if (type.types.every((t) => has(t, F.Object))) return printObject(type, depth, next);
      return type.types.map((t) => print(t, depth + 1, next)).join(" & ");
    }
    if (has(type, F.TypeParameter | F.Conditional | F.IndexedAccess | F.Index | F.Substitution)) {
      const resolved = checker.getBaseConstraintOfType(type);
      if (resolved !== undefined && resolved !== type) return print(resolved, depth + 1, next);
      stats.loose += 1;
      return "any";
    }
    if (has(type, F.Object)) {
      if (checker.isTupleType(type)) {
        return `[${checker.getTypeArguments(type).map((t) => print(t, depth + 1, next)).join(", ")}]`;
      }
      if (checker.isArrayType(type)) return `Array<${print(checker.getTypeArguments(type)[0], depth + 1, next)}>`;
      const name = type.symbol?.getName();
      if (name === "ArrayBuffer") return "ArrayBuffer";
      if (name === "Promise") return print(checker.getTypeArguments(type)[0], depth + 1, next);
      return printObject(type, depth, next);
    }
    stats.loose += 1;
    return "any";
  }

  return print;
}

function describeApi() {
  assertCodegenIsFresh();
  const { program, checker } = loadProgram();
  const source = program.getSourceFile(API_DTS);
  const moduleSymbol = checker.getSymbolAtLocation(source);
  const apiSymbol = checker.getExportsOfModule(moduleSymbol).find((s) => s.getName() === "api");
  if (apiSymbol === undefined) throw new Error("convex/_generated/api.d.ts has no `api` export.");

  const stats = { functions: 0, loose: 0, looseIn: [] };
  const print = makePrinter(checker, stats);

  const literal = (type, name) => {
    const prop = type.getProperty(name);
    return prop === undefined ? null : checker.typeToString(checker.getTypeOfSymbol(prop)).replace(/"/g, "");
  };

  function printNamespace(type, trail) {
    const lines = [];
    const props = [...checker.getPropertiesOfType(type)].sort((a, b) => a.getName().localeCompare(b.getName()));
    for (const prop of props) {
      const name = prop.getName();
      const propType = checker.getTypeOfSymbol(prop);
      const key = IDENT.test(name) ? name : JSON.stringify(name);
      const kind = literal(propType, "_type");
      if (kind === null) {
        const inner = printNamespace(propType, [...trail, name]);
        if (inner !== null) lines.push(`${key}: ${inner};`);
        continue;
      }
      if (literal(propType, "_visibility") !== "public") continue;
      const before = stats.loose;
      const args = print(checker.getTypeOfSymbol(propType.getProperty("_args")));
      let result = print(checker.getTypeOfSymbol(propType.getProperty("_returnType")));
      if (result === "undefined") result = "null"; // a function that returns nothing answers null
      if (stats.loose > before) stats.looseIn.push([...trail, name].join("."));
      stats.functions += 1;
      lines.push(`${key}: FunctionReference<"${kind}", "public", ${args}, ${result}>;`);
    }
    return lines.length === 0 ? null : `{ ${lines.join("\n")} }`;
  }

  const body = printNamespace(checker.getTypeOfSymbol(apiSymbol), []);
  if (body === null) throw new Error("The backend exposes no public functions — is the checkout complete?");
  return { text: `${HEADER}\nexport type PublicApiType = ${body};\n`, stats };
}

const flags = new Set(process.argv.slice(2));
const { text, stats } = describeApi();
const next = await prettier.format(text, { parser: "typescript", printWidth: 110 });

const satelliteFiles = Object.entries(SATELLITES)
  .map(([repo, target]) => ({ repo, target, dir: path.join(ROOT, "..", repo), file: path.join(ROOT, "..", repo, target) }))
  .filter((s) => fs.existsSync(s.dir));

if (flags.has("--check")) {
  const stale = [];
  if (!fs.existsSync(OUT) || fs.readFileSync(OUT, "utf8") !== next) stale.push("packages/api/convexApi.ts");
  for (const s of satelliteFiles) {
    if (!fs.existsSync(s.file) || fs.readFileSync(s.file, "utf8") !== next) stale.push(`${s.repo}/${s.target}`);
  }
  if (stale.length > 0) {
    console.error(`Out of date: ${stale.join(", ")}.\nRun \`pnpm api --sync\`.`);
    process.exit(1);
  }
  console.log(`The typed API is up to date here and in ${satelliteFiles.length} satellite(s) (${stats.functions} functions).`);
} else {
  fs.writeFileSync(OUT, next);
  console.log(`packages/api/convexApi.ts written: ${stats.functions} public functions.`);
  if (stats.loose > 0) {
    console.log(`  ${stats.loose} place(s) could not be described exactly and are typed \`any\`, in: ${[...new Set(stats.looseIn)].join(", ")}`);
  }
  if (flags.has("--sync")) {
    for (const s of Object.keys(SATELLITES)) {
      if (!satelliteFiles.some((f) => f.repo === s)) console.log(`  ${s}: not checked out next to this repository — skipped`);
    }
    for (const s of satelliteFiles) {
      fs.mkdirSync(path.dirname(s.file), { recursive: true });
      const changed = !fs.existsSync(s.file) || fs.readFileSync(s.file, "utf8") !== next;
      if (changed) fs.writeFileSync(s.file, next);
      console.log(`  ${s.repo}/${s.target}: ${changed ? "updated" : "already current"}`);
    }
  }
}
