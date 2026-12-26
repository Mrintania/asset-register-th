// Idempotent seed: first admin (from env) + base categories.
// Plain JS on purpose — it runs on the server from a release directory, which
// has @prisma/client and @node-rs/argon2 in its node_modules but no TypeScript.
//
//   local:  npm run db:seed
//   server: node --env-file=.env scripts/seed.mjs
import { PrismaClient } from "@prisma/client";
import { hash } from "@node-rs/argon2";

// Keep in sync with src/lib/password.ts ARGON2_OPTIONS (older params would be
// upgraded on first login anyway via needsRehash()).
const ARGON2_OPTIONS = { memoryCost: 65536, timeCost: 3, parallelism: 1, outputLen: 32 };

const CATEGORIES = [
  ["คอมพิวเตอร์", "🖥️", "#1d3f72"],
  ["โน้ตบุ๊ก", "💻", "#2c7fb8"],
  ["เครื่องพิมพ์", "🖨️", "#5b6b82"],
  ["โปรเจกเตอร์/จอภาพ", "📽️", "#7a4fb5"],
  ["เครื่องปรับอากาศ", "❄️", "#1aa3b8"],
  ["เฟอร์นิเจอร์", "🪑", "#a0662b"],
  ["อุปกรณ์เครือข่าย", "📡", "#1f8a5b"],
  ["อุปกรณ์สำนักงาน", "📠", "#d99a1e"],
];

// Restricted: never shown on the public portal. The migration that added
// isPublic also inserts it, so this only matters for databases created before.
const RESTRICTED = { categoryName: "ยุทโธปกรณ์ทางทหาร", icon: "🎖️", color: "#4b5320", note: "ไม่แสดงในหน้า Public Portal", isPublic: false };

const prisma = new PrismaClient();
try {
  const username = (process.env.ADMIN_INITIAL_USERNAME || "admin").trim().toLowerCase();
  const password = process.env.ADMIN_INITIAL_PASSWORD || "";
  if (!(await prisma.user.findUnique({ where: { username } }))) {
    if (password.length < 12) throw new Error("ADMIN_INITIAL_PASSWORD must be set and at least 12 characters");
    if (password.toLowerCase().includes(username)) throw new Error("ADMIN_INITIAL_PASSWORD must not contain the username");
    await prisma.user.create({
      data: { username, displayName: "ผู้ดูแลระบบ", role: "ADMIN", passwordHash: await hash(password, ARGON2_OPTIONS) },
    });
    console.log(`✔ created admin "${username}" — log in, change the password, then remove ADMIN_INITIAL_PASSWORD from .env`);
  } else {
    console.log(`• admin "${username}" already exists — unchanged`);
  }
  if ((await prisma.assetCategory.count({ where: { isDemo: false, isPublic: true } })) === 0) {
    await prisma.assetCategory.createMany({
      data: CATEGORIES.map(([categoryName, icon, color]) => ({ categoryName, icon, color })),
    });
    console.log(`✔ created ${CATEGORIES.length} base categories`);
  }
  if (!(await prisma.assetCategory.findFirst({ where: { categoryName: RESTRICTED.categoryName } }))) {
    await prisma.assetCategory.create({ data: RESTRICTED });
    console.log(`✔ created restricted category "${RESTRICTED.categoryName}"`);
  }
} finally {
  await prisma.$disconnect();
}
