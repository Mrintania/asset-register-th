import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/db";
import { sectionScope, type ScopeUser } from "@/lib/scope";

const loadCategories = cache(() =>
  prisma.assetCategory.findMany({
    orderBy: { categoryName: "asc" },
    select: { id: true, categoryName: true, icon: true, isPublic: true },
  }),
);

// Keyed by primitives so React's per-request cache() can match repeat calls.
const loadSections = cache((role: ScopeUser["role"], sectionId: string | null) =>
  prisma.assetLocation.findMany({
    where: sectionScope({ role, sectionId }),
    orderBy: [{ building: "asc" }, { locationName: "asc" }],
    select: { id: true, locationName: true, building: true, room: true },
  }),
);

/**
 * Category + section pick-lists for forms and filter bars. A section officer
 * is offered only their own section. Cached per request.
 */
export async function loadFormOptions(user: ScopeUser) {
  const [categories, locations] = await Promise.all([loadCategories(), loadSections(user.role, user.sectionId)]);
  return { categories, locations };
}
