import Link from "next/link";
import { requireUser } from "@/lib/guard";
import { isSectionScoped } from "@/lib/rbac";
import { currentFiscalYearBE } from "@/lib/thai-date";
import { PageHeader } from "@/components/admin/PageHeader";
import { AssetForm } from "../AssetForm";
import { loadFormOptions } from "@/lib/master-data";

export const metadata = { title: "เพิ่มครุภัณฑ์" };

export default async function NewAssetPage() {
  const user = await requireUser("asset:write");
  const { categories, locations } = await loadFormOptions(user);
  return (
    <>
      <PageHeader title="เพิ่มครุภัณฑ์" icon="bi-plus-square" />
      {categories.length === 0 || locations.length === 0 ? (
        <div className="alert alert-warning">
          {isSectionScoped(user.role) && !user.sectionId ? (
            "บัญชีนี้ยังไม่ได้กำหนดแผนก กรุณาติดต่อผู้ดูแลระบบ"
          ) : (
            <>
              ต้องมี{categories.length === 0 && <Link href="/admin/categories"> หมวดหมู่</Link>}
              {locations.length === 0 && <Link href="/admin/sections"> แผนก</Link>} อย่างน้อย 1 รายการก่อนเพิ่มครุภัณฑ์
            </>
          )}
        </div>
      ) : (
        <AssetForm value={null} categories={categories} locations={locations} defaultFiscalYear={currentFiscalYearBE()} />
      )}
    </>
  );
}
