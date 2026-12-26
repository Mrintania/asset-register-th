import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/guard";
import { backupDir, listBackups, type BackupLabel } from "@/lib/backup";
import { addressManaged } from "@/lib/web-address";
import { getSchedule } from "@/lib/backup-schedule";
import { thaiDateTime } from "@/lib/thai-date";
import { PageHeader } from "@/components/admin/PageHeader";
import { ConfirmAction } from "@/components/ui/ConfirmAction";
import { EmptyRow } from "@/components/ui/EmptyRow";
import { CreateBackupForm, ScheduleForm, UploadBackupForm } from "./BackupForms";
import { deleteBackupAction, restoreBackupAction } from "./actions";

export const metadata = { title: "สำรองข้อมูล" };

const LABEL: Record<BackupLabel, { text: string; cls: string }> = {
  manual: { text: "สร้างเอง", cls: "text-bg-primary" },
  auto: { text: "อัตโนมัติ", cls: "text-bg-light border" },
  "pre-restore": { text: "ก่อนกู้คืน", cls: "text-bg-warning" },
  upload: { text: "อัปโหลด", cls: "text-bg-info" },
};

function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

const RESTORE_PHRASE = "กู้คืนข้อมูล";

export default async function BackupPage() {
  await requireUser("backup:manage");
  let dir: string | null = null;
  try {
    dir = backupDir();
  } catch {}
  const [backups, schedule] = await Promise.all([dir ? listBackups(dir) : [], getSchedule(prisma)]);
  const total = backups.reduce((n, b) => n + b.size, 0);
  const maxMb = Number(process.env.BACKUP_MAX_UPLOAD_MB) || 1024;

  return (
    <>
      <PageHeader
        title="สำรองข้อมูล"
        icon="bi-database-down"
        subtitle={`${backups.length} ไฟล์ · ${bytes(total)}${dir ? ` · เก็บที่ ${dir}` : ""}`}
      />
      {!dir && (
        <div className="alert alert-danger">ยังไม่ได้ตั้งค่า UPLOAD_DIR หรือ BACKUP_DIR บนเซิร์ฟเวอร์ — สำรองข้อมูลไม่ได้</div>
      )}
      <div className="row g-4">
        <div className="col-xl-8">
          <div className="card">
            <div className="table-responsive">
              <table className="table table-hover align-middle">
                <thead className="table-light">
                  <tr>
                    <th>ไฟล์สำรอง</th>
                    <th className="d-none d-md-table-cell">ข้อมูล</th>
                    <th className="text-end">ขนาด</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {backups.length === 0 && <EmptyRow colSpan={4} icon="bi-database">ยังไม่มีไฟล์สำรอง</EmptyRow>}
                  {backups.map((b) => {
                    const m = b.manifest;
                    return (
                      <tr key={b.name}>
                        <td>
                          <div className="fw-medium">
                            {thaiDateTime(m?.createdAt ?? b.createdAt)}
                            <span className={`badge ${LABEL[b.label].cls} ms-2`}>{LABEL[b.label].text}</span>
                            {!m && <span className="badge text-bg-danger ms-1">ไฟล์เสียหาย</span>}
                          </div>
                          <div className="small text-secondary text-break">{b.name}</div>
                        </td>
                        <td className="d-none d-md-table-cell small text-secondary">
                          {m && (
                            <>
                              ครุภัณฑ์ {m.counts.Asset ?? 0} · ผู้ใช้ {m.counts.User ?? 0}
                              <br />
                              {m.includesFiles ? `รูป ${m.files} ไฟล์` : "ไม่รวมรูป"} · {m.appVersion}
                            </>
                          )}
                        </td>
                        <td className="text-end small text-nowrap">{bytes(b.size)}</td>
                        <td className="text-end text-nowrap">
                          <a
                            href={`/api/backups/download/${b.name}`}
                            className="btn btn-sm btn-outline-primary"
                            download
                            aria-label="ดาวน์โหลด"
                            title="ดาวน์โหลด (Export)"
                          >
                            <i className="bi bi-download" />
                          </a>{" "}
                          {m && (
                            <>
                              <ConfirmAction
                                action={restoreBackupAction.bind(null, b.name)}
                                icon="bi-arrow-counterclockwise"
                                variant="outline-warning"
                                confirmVariant="danger"
                                confirmLabel="กู้คืน"
                                ariaLabel="กู้คืน"
                                title="กู้คืนข้อมูลจากไฟล์สำรอง"
                                typePhrase={RESTORE_PHRASE}
                                redirectTo="/login"
                                body={
                                  <>
                                    <p>
                                      แทนที่ข้อมูล<strong>ทั้งหมด</strong>ในระบบด้วยข้อมูล ณ{" "}
                                      <strong>{thaiDateTime(m.createdAt)}</strong> (ครุภัณฑ์ {m.counts.Asset ?? 0} รายการ ·
                                      ผู้ใช้ {m.counts.User ?? 0} บัญชี)
                                    </p>
                                    <ul className="small mb-0">
                                      <li>ข้อมูลที่บันทึกหลังจากนั้นจะหายไป — ระบบจะสำรองข้อมูลปัจจุบันไว้ก่อนให้อัตโนมัติ (ประเภท “ก่อนกู้คืน”)</li>
                                      <li>บัญชีผู้ใช้และรหัสผ่านกลับเป็นตามไฟล์สำรอง ทุกคนรวมถึงคุณต้องเข้าสู่ระบบใหม่</li>
                                      {m.includesFiles && <li>รูปภาพในไฟล์สำรองจะถูกเพิ่มกลับ (รูปที่มีอยู่ไม่ถูกลบ)</li>}
                                    </ul>
                                  </>
                                }
                              />{" "}
                            </>
                          )}
                          <ConfirmAction
                            action={deleteBackupAction.bind(null, b.name)}
                            icon="bi-trash3"
                            ariaLabel="ลบ"
                            title="ลบไฟล์สำรอง"
                            body={
                              <>
                                ลบไฟล์ <code className="text-break">{b.name}</code> ออกจากเซิร์ฟเวอร์ถาวร ใช่หรือไม่?
                              </>
                            }
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          <div className="small text-secondary mt-3">
            ไฟล์สำรองมีข้อมูลทุกตาราง รวมถึงบัญชีผู้ใช้ (รหัสผ่านแบบเข้ารหัสทางเดียว) และประวัติการใช้งาน — เก็บไฟล์ที่ดาวน์โหลดไว้ในที่ปลอดภัย
            และควรคัดลอกออกนอกเซิร์ฟเวอร์อย่างสม่ำเสมอ · ไฟล์ประเภท “อัตโนมัติ” และ “ก่อนกู้คืน” ที่เก่ากว่า {schedule.keepDays} วันจะถูกลบเอง
            ส่วน “สร้างเอง” และ “อัปโหลด” เก็บไว้จนกว่าจะลบ
          </div>
        </div>
        <div className="col-xl-4 d-flex flex-column gap-4">
          <div className="card">
            <div className="card-header fw-medium">
              <i className="bi bi-database-down me-2" />
              สร้างไฟล์สำรอง (Export)
            </div>
            <div className="card-body">
              <CreateBackupForm />
            </div>
          </div>
          <div className="card">
            <div className="card-header fw-medium">
              <i className="bi bi-database-up me-2" />
              นำเข้าไฟล์สำรอง (Import)
            </div>
            <div className="card-body">
              <UploadBackupForm maxMb={maxMb} />
              <div className="small text-secondary mt-3">
                ไฟล์ใหญ่ (เกินขนาดที่พร็อกซีหน้าเว็บยอมรับ เช่น ~100 MB เมื่อใช้ Cloudflare): {" "}
                {addressManaged() ? (
                  <>
                    คัดลอกไฟล์ไปที่เครื่องเซิร์ฟเวอร์ รัน <code>./manage.sh import &lt;ไฟล์&gt;</code>
                  </>
                ) : (
                  <>
                    คัดลอกไฟล์ขึ้นเซิร์ฟเวอร์ไปที่โฟลเดอร์ด้านบนโดยตรง ตั้งชื่อเป็น <code>edu-logmis-YYYY-MM-DD-HHMMSS-upload.tar.gz</code>
                  </>
                )}{" "}
                แล้วรีเฟรชหน้านี้
              </div>
            </div>
          </div>
          <div className="card">
            <div className="card-header fw-medium">
              <i className="bi bi-clock-history me-2" />
              สำรองอัตโนมัติ
            </div>
            <div className="card-body">
              <ScheduleForm s={schedule} />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
