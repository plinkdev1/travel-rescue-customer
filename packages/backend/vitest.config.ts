import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vitest/config";

/**
 * The password component hashes with argon2id compiled to WebAssembly and
 * imports the `.wasm` file as a module, which is what the Convex bundler gives
 * it. Do the same for tests: hand the import a compiled `WebAssembly.Module`.
 */
const wasmAsModule: Plugin = {
  name: "wasm-as-module",
  enforce: "pre",
  load(id) {
    if (!id.endsWith(".wasm")) return null;
    const base64 = readFileSync(id).toString("base64");
    return `const binary = atob(${JSON.stringify(base64)});
const bytes = new Uint8Array(binary.length);
for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
export default new WebAssembly.Module(bytes);`;
  },
};

export default defineConfig({
  plugins: [wasmAsModule],
  test: {
    environment: "edge-runtime",
    server: {
      deps: {
        // These ship TypeScript test helpers that use Vite's `import.meta.glob`
        // (or, for password-hash-wasm, a `.wasm` import), so Vite has to
        // transform them rather than load them as plain modules.
        inline: [
          "convex-test",
          "@convex-dev/auth",
          "@convex-dev/rate-limiter",
          "@convex-dev/resend",
          "@convex-dev/workpool",
          "@convex-dev/batch-worker",
          "password-hash-wasm",
        ],
      },
    },
    include: ["convex/**/*.test.ts", "tests/**/*.test.ts"],
  },
});
