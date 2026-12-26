import "server-only";
import { prisma } from "@/lib/db";
import { requestContext } from "@/lib/request-context";

export type EntityType =
  | "ASSET"
  | "CATEGORY"
  | "LOCATION"
  | "MOVEMENT"
  | "MAINTENANCE"
  | "SETTINGS"
  | "USER"
  | "AUTH"
  | "REPORT"
  | "DEMO"
  | "BACKUP"
  | "SECURITY"; // access denied, rate-limit blocks — the rows to watch for attacks

export const ENTITY_TYPES: readonly EntityType[] = [
  "ASSET",
  "CATEGORY",
  "LOCATION",
  "MOVEMENT",
  "MAINTENANCE",
  "SETTINGS",
  "USER",
  "AUTH",
  "REPORT",
  "DEMO",
  "BACKUP",
  "SECURITY",
];

export interface Actor {
  id: string | null;
  displayName: string;
}

/**
 * Append an audit row. Best-effort: an audit failure is logged to stderr but
 * never fails the user's action (the action itself has already committed).
 */
export async function logAudit(entry: {
  action: string;
  entityType: EntityType;
  entityId?: string | null;
  detail?: string | Record<string, unknown> | null;
  actor: Actor | null;
  isDemo?: boolean;
}): Promise<void> {
  try {
    const { ip, userAgent } = await requestContext().catch(() => ({ ip: null, userAgent: null }));
    await prisma.auditLog.create({
      data: {
        action: entry.action.slice(0, 64),
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        detail:
          entry.detail == null
            ? null
            : typeof entry.detail === "string"
              ? entry.detail
              : JSON.stringify(entry.detail),
        by: entry.actor?.displayName ?? "Public",
        userId: entry.actor?.id ?? null,
        ip,
        userAgent,
        isDemo: entry.isDemo ?? false,
      },
    });
  } catch (err) {
    console.error("[audit] failed to write audit log", err);
  }
}
