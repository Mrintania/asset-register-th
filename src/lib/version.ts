import pkg from "../../package.json";

// Injected at build time (Dockerfile, e.g. "v1.2.3"). Always shown and reported
// with a leading "v" — the installer's health check compares it.
// Untagged builds fall back to package.json's version marked "-dev".
const raw = process.env.NEXT_PUBLIC_APP_VERSION || `${pkg.version}-dev`;
export const APP_VERSION = raw.startsWith("v") ? raw : `v${raw}`;
