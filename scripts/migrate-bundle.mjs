// Installs the Prisma CLI that ships to the server (bundle/migrate), where
// deploy.sh runs `prisma migrate deploy`. Versions come from the root lockfile,
// so package.json `overrides` apply and the server gets what CI audited and
// tested — a bare `npm i prisma@x` would resolve its own tree without them.
//
//   node scripts/migrate-bundle.mjs <outdir>
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const writeJson = (path, data) => writeFileSync(path, JSON.stringify(data, null, 2) + "\n");

if (!process.argv[2]) throw new Error("usage: node scripts/migrate-bundle.mjs <outdir>");
const out = resolve(process.argv[2]);
// The two files below would overwrite the project's own manifest and lockfile.
if (out === root) throw new Error("outdir must not be the project root");

const manifest = readJson(join(root, "package.json"));
const lock = readJson(join(root, "package-lock.json"));
const locked = structuredClone(lock.packages);

const version = locked["node_modules/prisma"].version;
// "$name" overrides point at a root dependency, which this manifest lacks.
const overrides = Object.fromEntries(
  Object.entries(manifest.overrides ?? {}).filter(([, v]) => !(typeof v === "string" && v.startsWith("$"))),
);
// Optional peer of prisma, not needed by `migrate deploy`.
delete lock.packages["node_modules/typescript"];

mkdirSync(out, { recursive: true });
writeJson(join(out, "package.json"), { name: "migrate", private: true, dependencies: { prisma: version }, overrides });
writeJson(join(out, "package-lock.json"), { ...lock, name: "migrate", version: undefined });

const npm = (...args) => execFileSync("npm", [...args, "--no-audit", "--no-fund"], { cwd: out, stdio: "inherit" });
// Prunes the copied lockfile down to what prisma needs, keeping locked versions.
npm("install", "--package-lock-only", "--ignore-scripts");

// npm would quietly resolve anything it could not reuse; refuse to ship that.
const drifted = Object.entries(readJson(join(out, "package-lock.json")).packages)
  .filter(([path, pkg]) => path && (locked[path]?.version !== pkg.version || locked[path]?.integrity !== pkg.integrity))
  .map(([path, pkg]) => `  ${path}: ${pkg.version} (root lockfile: ${locked[path]?.version ?? "absent"})`);
if (drifted.length) throw new Error(`migrate bundle differs from package-lock.json:\n${drifted.join("\n")}`);

npm("ci");
