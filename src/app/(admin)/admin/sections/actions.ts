"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { assertUser, ForbiddenError } from "@/lib/guard";
import { getTerms } from "@/lib/settings";
import type { Terms } from "@/lib/terms";
import { can } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { fail, formToObject, ok, optStr, parseId, reqStr, toActionError, type ActionResult } from "@/lib/action";

const schema = (t: Terms) =>
  z.object({
    locationName: reqStr(`ชื่อ${t.section}`),
    code: optStr(32),
    building: optStr(),
    room: optStr(),
    note: optStr(2000),
  });

// SectionForm sends this marker whenever it renders the "ผู้ดูแลแผนก" checkboxes,
// so "every box unticked" (no `managers` values at all) still means "remove all".
const MANAGERS_FIELD = "managersSubmitted";

const managerIds = z.array(z.string().min(1).max(40)).max(200);

/**
 * Which users look after a section decides which assets they can see, so it
 * is an access-control change: only `user:manage` (ADMIN) may make it, and only
 * SECTION-role users can be linked.
 */
async function readManagers(fd: FormData, t: Terms, user: Awaited<ReturnType<typeof assertUser>>): Promise<string[] | null> {
  if (!fd.has(MANAGERS_FIELD)) return null;
  if (!can(user.role, "user:manage")) {
    await logAudit({
      action: "ปฏิเสธการเข้าถึง",
      entityType: "SECURITY",
      detail: { capability: "user:manage", via: "section managers", role: user.role },
      actor: user,
    });
    throw new ForbiddenError(`เฉพาะผู้ดูแลระบบเท่านั้นที่กำหนดผู้ดูแล${t.section}ได้`);
  }
  const ids = [...new Set(managerIds.parse(fd.getAll("managers").map(String)))];
  const valid = await prisma.user.count({ where: { id: { in: ids }, role: "SECTION" } });
  if (valid !== ids.length)
    throw new z.ZodError([{ code: "custom", path: ["managers"], message: `ผู้ใช้ที่เลือกต้องมีบทบาทเจ้าหน้าที่${t.section}`, input: "" }]);
  return ids;
}

export async function saveSection(id: string | null, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertUser("master:write");
    const t = await getTerms();
    id = id === null ? null : parseId(id);
    const data = schema(t).parse(formToObject(fd));
    const managers = await readManagers(fd, t, user);

    const { row, added, removed } = await prisma.$transaction(async (tx) => {
      const row = id
        ? await tx.assetLocation.update({ where: { id }, data })
        : await tx.assetLocation.create({ data });
      if (!managers) return { row, added: [], removed: [] };

      const before = await tx.user.findMany({ where: { sectionId: row.id }, select: { id: true, username: true } });
      const removed = before.filter((u) => !managers.includes(u.id));
      const addedIds = managers.filter((m) => !before.some((u) => u.id === m));
      if (removed.length)
        await tx.user.updateMany({ where: { id: { in: removed.map((u) => u.id) } }, data: { sectionId: null } });
      // role re-checked here, inside the transaction, not only in readManagers().
      if (addedIds.length)
        await tx.user.updateMany({ where: { id: { in: addedIds }, role: "SECTION" }, data: { sectionId: row.id } });
      const added = await tx.user.findMany({ where: { id: { in: addedIds } }, select: { id: true, username: true } });
      return { row, added, removed };
    });

    await logAudit({
      action: id ? "แก้ไขแผนก" : "เพิ่มแผนก",
      entityType: "LOCATION",
      entityId: row.id,
      detail: { locationName: row.locationName },
      actor: user,
      isDemo: row.isDemo,
    });
    if (added.length || removed.length)
      await logAudit({
        action: "กำหนดผู้ดูแลแผนก",
        entityType: "USER",
        entityId: row.id,
        detail: {
          section: row.locationName,
          added: added.map((u) => u.username),
          removed: removed.map((u) => u.username),
        },
        actor: user,
      });
    revalidatePath("/admin/sections");
    revalidatePath("/admin/users");
    return ok(id ? "บันทึกการแก้ไขแล้ว" : `เพิ่ม${t.section}แล้ว`);
  } catch (e) {
    return toActionError(e);
  }
}

export async function deleteSection(id: string): Promise<ActionResult> {
  try {
    const user = await assertUser("master:write");
    const t = await getTerms();
    id = parseId(id);
    const [used, members] = await Promise.all([
      prisma.asset.count({ where: { locationId: id } }),
      prisma.user.count({ where: { sectionId: id } }),
    ]);
    if (used > 0) return fail(`ลบไม่ได้ มีครุภัณฑ์อยู่ใน${t.section}นี้ ${used} รายการ`);
    // Deleting would silently unlink these accounts; make it an explicit step.
    if (members > 0) return fail(`ลบไม่ได้ มีผู้ดูแล${t.section}ผูกอยู่ ${members} คน — นำผู้ใช้ออกจาก${t.section}ก่อน`);
    const row = await prisma.assetLocation.delete({ where: { id } });
    await logAudit({
      action: "ลบแผนก",
      entityType: "LOCATION",
      entityId: id,
      detail: { locationName: row.locationName },
      actor: user,
      isDemo: row.isDemo,
    });
    revalidatePath("/admin/sections");
    return ok(`ลบ${t.section}แล้ว`);
  } catch (e) {
    return toActionError(e);
  }
}
