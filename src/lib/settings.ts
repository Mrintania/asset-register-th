import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/db";
import { LruCache } from "@/lib/lru-cache";

export const SETTING_DEFAULTS = {
  systemName: "ระบบบริหารจัดการครุภัณฑ์",
  organizationName: "กองการศึกษา โรงเรียนทหารสื่อสาร กรมการทหารสื่อสาร",
  fiscalYear: "",
  logoUrl: "",
  address: "",
  phone: "",
  // Shown on /privacy, /cookies, /terms, /disclaimer as the contact point.
  contactEmail: "",
  privacyOfficer: "",
  preparedBy: "",
  preparedByPosition: "",
  inspectedBy: "",
  inspectedByPosition: "",
  approvedBy: "",
  approvedByPosition: "",
  footerNote: "",
  // What anonymous visitors may see
  publicShowPrice: "false",
  publicShowFunding: "false",
  publicShowSerial: "true",
  publicShowResponsible: "true",
} as const;

export type SettingKey = keyof typeof SETTING_DEFAULTS;
export type Settings = Record<SettingKey, string>;
export const SETTING_KEYS = Object.keys(SETTING_DEFAULTS) as SettingKey[];

// Read by every public page (layout) but changed a few times a year, so it is
// also kept across requests. saveSettings() calls invalidateSettings(); the
// TTL only bounds staleness if a row is edited outside the app.
const store = new LruCache<Settings>(1, 5 * 60_000);

async function loadSettings(): Promise<Settings> {
  const rows = await prisma.assetSetting.findMany();
  const out: Settings = { ...SETTING_DEFAULTS };
  for (const r of rows) {
    if ((SETTING_KEYS as string[]).includes(r.key)) out[r.key as SettingKey] = r.value;
  }
  return out;
}

/** All settings merged over defaults. Cached per process (TTL) and per request. */
export const getSettings = cache((): Promise<Settings> => store.getOrSet("all", loadSettings));

export function invalidateSettings(): void {
  store.clear();
}

export const flag = (v: string) => v === "true";
