// Metro config tuned for the pnpm + Turborepo monorepo: watch the workspace root
// and resolve modules from both the app and the hoisted root node_modules.
const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, "../..");

const config = getDefaultConfig(projectRoot);

config.watchFolders = [workspaceRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, "node_modules"),
  path.resolve(workspaceRoot, "node_modules"),
];
config.resolver.disableHierarchicalLookup = true;

// The sign-in library (@convex-dev/auth) publishes its entry points only through
// the "exports" map of its package.json, which Metro on this Expo SDK does not
// read by default. Resolve those imports from the map here, for that package
// alone. (Remove once the SDK reads package exports itself — the Expo upgrade.)
const authRoot = path.dirname(
  require.resolve("@convex-dev/auth/package.json", { paths: [projectRoot, workspaceRoot] }),
);
const authExports = require(path.join(authRoot, "package.json")).exports;
const resolveWithDefault = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === "@convex-dev/auth" || moduleName.startsWith("@convex-dev/auth/")) {
    const entry = authExports["." + moduleName.slice("@convex-dev/auth".length)];
    const file = typeof entry === "string" ? entry : entry && entry.default;
    if (file) return { type: "sourceFile", filePath: path.join(authRoot, file) };
  }
  return (resolveWithDefault ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
