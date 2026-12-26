// Thai display labels for DB enums. Safe to import from client components.
import type {
  AssetCondition,
  AssetStatus,
  MaintenanceStatus,
  MaintenanceType,
  MovementAction,
  Role,
} from "@prisma/client";

export const STATUS_LABEL: Record<AssetStatus, string> = {
  ACTIVE: "ใช้งานปกติ",
  BORROWED: "ยืมใช้งาน",
  IN_REPAIR: "อยู่ระหว่างซ่อม",
  DAMAGED: "ชำรุด",
  DISPOSED: "จำหน่ายแล้ว",
  LOST: "สูญหาย",
};

/** Bootstrap contextual colour per status (used as `bg-${v}` / `text-bg-${v}`). */
export const STATUS_VARIANT: Record<AssetStatus, string> = {
  ACTIVE: "success",
  BORROWED: "info",
  IN_REPAIR: "warning",
  DAMAGED: "danger",
  DISPOSED: "secondary",
  LOST: "dark",
};

export const CONDITION_LABEL: Record<AssetCondition, string> = {
  EXCELLENT: "ดีมาก",
  GOOD: "ดี",
  FAIR: "พอใช้",
  POOR: "ชำรุด",
};

export const MOVEMENT_LABEL: Record<MovementAction, string> = {
  TRANSFER: "ย้าย",
  BORROW: "ยืม",
  RETURN: "คืน",
  DISPOSE: "จำหน่าย",
  LOST: "สูญหาย",
};

export const MAINTENANCE_TYPE_LABEL: Record<MaintenanceType, string> = {
  PREVENTIVE: "บำรุงรักษาเชิงป้องกัน",
  CORRECTIVE: "ซ่อมแก้ไข",
};

export const MAINTENANCE_STATUS_LABEL: Record<MaintenanceStatus, string> = {
  PENDING: "รอดำเนินการ",
  IN_PROGRESS: "กำลังซ่อม",
  COMPLETED: "ซ่อมเสร็จสิ้น",
  UNREPAIRABLE: "ไม่สามารถซ่อมได้",
};

export const MAINTENANCE_STATUS_VARIANT: Record<MaintenanceStatus, string> = {
  PENDING: "secondary",
  IN_PROGRESS: "warning",
  COMPLETED: "success",
  UNREPAIRABLE: "danger",
};

export const ROLE_LABEL: Record<Role, string> = {
  ADMIN: "ผู้ดูแลระบบ",
  STAFF: "เจ้าหน้าที่พัสดุ",
  AUDITOR: "ผู้ตรวจสอบ",
  SECTION: "เจ้าหน้าที่แผนก",
};

/** "ยศ ชื่อ สกุล" as shown in lists. */
export const personName = (u: { rank: string | null; displayName: string }) =>
  [u.rank, u.displayName].filter(Boolean).join(" ");

export const ASSET_STATUSES = Object.keys(STATUS_LABEL) as AssetStatus[];
export const ASSET_CONDITIONS = Object.keys(CONDITION_LABEL) as AssetCondition[];
export const MOVEMENT_ACTIONS = Object.keys(MOVEMENT_LABEL) as MovementAction[];
export const MAINTENANCE_TYPES = Object.keys(MAINTENANCE_TYPE_LABEL) as MaintenanceType[];
export const MAINTENANCE_STATUSES = Object.keys(MAINTENANCE_STATUS_LABEL) as MaintenanceStatus[];
export const ROLES = Object.keys(ROLE_LABEL) as Role[];
