// CLI for demo data (same code as Settings → ข้อมูลสาธิต):
//   npm run demo -- create | clear
import { PrismaClient } from "@prisma/client";
import { clearDemo, createDemo, demoExists } from "../src/lib/demo";

const prisma = new PrismaClient();
const cmd = process.argv[2];
try {
  if (cmd === "create") {
    if (await demoExists(prisma)) console.log("demo data already exists");
    else console.log("created", await createDemo(prisma));
  } else if (cmd === "clear") {
    const r = await clearDemo(prisma);
    console.log("cleared", r.counts, `(${r.files.length} image files NOT removed — use the web UI to also delete files)`);
  } else {
    console.log("usage: npm run demo -- create|clear");
    process.exitCode = 1;
  }
} finally {
  await prisma.$disconnect();
}
