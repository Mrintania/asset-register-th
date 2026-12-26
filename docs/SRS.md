# Software Requirements Specification (SRS)
## ระบบบริหารจัดการครุภัณฑ์ (Asset Management Web Application)

> **สำหรับ Claude Code:** เอกสารนี้คือคู่มือการสร้างโปรเจกต์แบบครบวงจร (Production-ready Full-Stack Web Application) กรุณาอ่านข้อกำหนดทั้งหมดและสร้างโค้ดตามโครงสร้างและฟังก์ชันที่ระบุไว้ ห้ามใช้ Google Apps Script โดยเด็ดขาด ให้ใช้ Modern Web Stack ที่ทำงานได้แบบ Standalone

---

## 1. ข้อมูลภาพรวมโครงการ (Project Overview)
ระบบบริหารจัดการครุภัณฑ์สำหรับโรงเรียน สถานศึกษา หน่วยงานราชการ หรือองค์กร ออกแบบตามมาตรฐาน Modern Government Dashboard รองรับ 2 บทบาทหลัก:
1. **Public Portal:** ผู้ใช้งานทั่วไป (ไม่ต้องเข้าสู่ระบบ, สิทธิ์อ่านอย่างเดียว ตรวจสอบและค้นหาครุภัณฑ์)
2. **Admin Portal:** เจ้าหน้าที่/ผู้ดูแล (ยืนยันรหัสผ่านเพื่อเข้าใช้งาน มีสิทธิ์ CRUD, ถ่ายรูป/อัปโหลด, ย้าย/ยืม/คืน, บันทึกการซ่อม, ออกรายงาน PDF/CSV/พิมพ์, ตั้งค่าระบบ)

---

## 2. สถาปัตยกรรมและเทคโนโลยีที่แนะนำ (Recommended Tech Stack)
เพื่อให้ Claude Code สามารถ Setup และ Build ได้อย่างรวดเร็วและมีประสิทธิภาพสูง:
* **Frontend & Backend Framework:** Next.js (App Router) หรือ Node.js (Express/Fastify) + React + Vite
* **Language:** TypeScript
* **Styling:** Tailwind CSS + Lucide Icons (หรือไอคอนเทียบเท่า)
* **Fonts:** Mitr / Noto Sans Thai (Google Fonts)
* **Database & ORM:** SQLite / PostgreSQL พร้อม Prisma หรือ Drizzle ORM
* **File/Image Storage:** Local Storage ภายในเครื่องเซิร์ฟเวอร์ (ไดเรกทอรี `./uploads`) จัดการการเข้าถึงผ่าน Static File Serving
* **Image Processing:** Sharp (สำหรับบีบอัดและปรับขนาดรูปภาพฝั่งเซิร์ฟเวอร์)
* **PDF Generation:** Puppeteer หรือ `@react-pdf/renderer` หรือ jsPDF + html2canvas (รองรับภาษาไทย A4 แนวตั้ง และฝังรูปภาพ)
* **State & Data Policy:** **ห้ามใช้ `localStorage` / `sessionStorage` / `IndexedDB` เป็นฐานข้อมูลหลัก** ข้อมูลและสถานะทุกอย่างต้องบันทึกลงฐานข้อมูลจริงผ่าน API

---

## 3. การตั้งค่าระบบ (Configuration & Environment Variables)
จัดการการตั้งค่าผ่านไฟล์ `.env` ที่จุดเดียว:

```env
PORT=3000
NODE_ENV=production
DATABASE_URL="file:./data/asset_management.db"
UPLOAD_DIR="./uploads"
BASE_URL="http://localhost:3000"
ADMIN_PASSWORD="admin_secure_password"
APP_BUILD_VERSION="1.0.0"
```

---

## 4. โครงสร้างฐานข้อมูล (Database Schema)

### 4.1 ตาราง `AssetSettings`
| Column | Type | Description |
| :--- | :--- | :--- |
| `key` | String (PK) | ชื่อการตั้งค่า เช่น `systemName`, `organizationName`, `fiscalYear`, `logoUrl`, `address`, `phone`, `preparedBy`, `inspectedBy`, `approvedBy`, `footerNote` |
| `value` | Text | ค่าของการตั้งค่า |

### 4.2 ตาราง `AssetCategories` (หมวดหมู่ครุภัณฑ์)
| Column | Type | Description |
| :--- | :--- | :--- |
| `id` | String (PK) | รหัสหมวดหมู่ (UUID หรือ CUID) |
| `categoryName` | String | ชื่อหมวดหมู่ (เช่น คอมพิวเตอร์, ยานพาหนะ, เฟอร์นิเจอร์) |
| `icon` | String | สัญลักษณ์หรือ Emoji ตัวแทนหมวดหมู่ |
| `color` | String | โค้ดสีประจำหมวด (Hex) |
| `note` | Text? | หมายเหตุ |
| `isDemo` | Boolean | เป็นข้อมูลสาธิตหรือไม่ (Default: false) |
| `createdAt` | DateTime | วันที่สร้าง |
| `updatedAt` | DateTime | วันที่แก้ไข |

### 4.3 ตาราง `AssetLocations` (สถานที่ตั้งครุภัณฑ์)
| Column | Type | Description |
| :--- | :--- | :--- |
| `id` | String (PK) | รหัสสถานที่ |
| `locationName` | String | ชื่อสถานที่ |
| `building` | String? | อาคาร |
| `room` | String? | ห้อง |
| `responsiblePerson`| String? | ผู้ดูแลสถานที่ |
| `note` | Text? | หมายเหตุ |
| `isDemo` | Boolean | เป็นข้อมูลสาธิตหรือไม่ (Default: false) |
| `createdAt` | DateTime | วันที่สร้าง |
| `updatedAt` | DateTime | วันที่แก้ไข |

### 4.4 ตาราง `Assets` (ข้อมูลครุภัณฑ์)
| Column | Type | Description |
| :--- | :--- | :--- |
| `id` | String (PK) | รหัสรายการ |
| `assetCode` | String (Unique)| เลขทะเบียนครุภัณฑ์ |
| `assetName` | String | ชื่อครุภัณฑ์ |
| `categoryId` | String (FK) | อ้างอิง `AssetCategories.id` |
| `brand` | String? | ยี่ห้อ |
| `model` | String? | รุ่น |
| `serialNumber` | String? | หมายเลขเครื่อง (S/N) |
| `acquisitionDate`| String? | วันที่ได้มา (YYYY-MM-DD) |
| `price` | Decimal/Float| ราคาต่อหน่วย (บาท) |
| `fundingSource` | String? | แหล่งเงินงบประมาณ |
| `locationId` | String (FK) | อ้างอิง `AssetLocations.id` |
| `responsiblePerson`| String? | ผู้รับผิดชอบครุภัณฑ์ |
| `status` | String | ใช้งานปกติ / ยืมใช้งาน / อยู่ระหว่างซ่อม / ชำรุด / จำหน่ายแล้ว / สูญหาย |
| `condition` | String | สภาพครุภัณฑ์ (ดีมาก, ดี, พอใช้, ชำรุด) |
| `imageFileName` | String? | ชื่อไฟล์รูปภาพที่จัดเก็บใน Upload directory |
| `imageUrl` | String? | URL พาธสำหรับเข้าถึงรูปภาพ |
| `note` | Text? | หมายเหตุเพิ่มเติม |
| `verificationCode`| String (Unique)| รหัสสำหรับยืนยันตัวตน (สุ่มหรือสร้างตามมาตรฐาน) |
| `isDemo` | Boolean | เป็นข้อมูลสาธิตหรือไม่ (Default: false) |
| `createdAt` | DateTime | วันที่สร้าง |
| `updatedAt` | DateTime | วันที่แก้ไข |

### 4.5 ตาราง `AssetMovements` (ประวัติการเคลื่อนย้าย/ยืม/คืน)
| Column | Type | Description |
| :--- | :--- | :--- |
| `id` | String (PK) | รหัสบันทึก |
| `assetId` | String (FK) | อ้างอิง `Assets.id` |
| `fromLocationId` | String? | สถานที่เดิม |
| `toLocationId` | String? | สถานที่ปลายทาง |
| `action` | String | การย้าย / การยืม / การคืน / จำหน่าย / สูญหาย |
| `dateTime` | DateTime | วันและเวลาที่ทำรายการ |
| `by` | String | ผู้ดำเนินการ |
| `note` | Text? | รายละเอียดหรือเหตุผล |
| `isDemo` | Boolean | ข้อมูลสาธิตหรือไม่ |
| `createdAt` | DateTime | วันที่บันทึก |

### 4.6 ตาราง `AssetMaintenance` (ประวัติการซ่อมบำรุง)
| Column | Type | Description |
| :--- | :--- | :--- |
| `id` | String (PK) | รหัสบันทึกการซ่อม |
| `assetId` | String (FK) | อ้างอิง `Assets.id` |
| `type` | String | ประเภทงานซ่อม (Preventive / Corrective) |
| `detail` | Text | รายละเอียดอาการและความเสียหาย |
| `cost` | Decimal/Float| ค่าใช้จ่ายในการซ่อม (บาท) |
| `vendor` | String? | ร้านค้า/บริษัทที่ให้บริการ |
| `startDate` | String? | วันที่เริ่มซ่อม |
| `endDate` | String? | วันที่ซ่อมเสร็จ |
| `status` | String | รอดำเนินการ / กำลังซ่อม / ซ่อมเสร็จสิ้น / ไม่สามารถซ่อมได้ |
| `by` | String | ผู้แจ้งซ่อม/ผู้บันทึก |
| `note` | Text? | หมายเหตุ |
| `isDemo` | Boolean | ข้อมูลสาธิตหรือไม่ |
| `createdAt` | DateTime | วันที่บันทึก |
| `updatedAt` | DateTime | วันที่แก้ไข |

### 4.7 ตาราง `AssetAuditLog` (ประวัติการใช้งานระบบ)
| Column | Type | Description |
| :--- | :--- | :--- |
| `id` | String (PK) | รหัส Log |
| `timestamp` | DateTime | วันที่และเวลาที่เกิดเหตุการณ์ |
| `action` | String | เพิ่มครุภัณฑ์ / แก้ไข / ลบ / อัปโหลดภาพ / ย้าย / ยืม-คืน / ซ่อม / สร้าง Demo / ล้าง Demo / ออกรายงาน |
| `entityType` | String | ASSET, CATEGORY, LOCATION, MOVEMENT, MAINTENANCE, SETTINGS |
| `entityId` | String? | รหัสของข้อมูลที่เกี่ยวข้อง |
| `detail` | Text? | รายละเอียดเหตุการณ์ |
| `by` | String | ผู้ใช้งาน (Admin หรือ Public) |
| `isDemo` | Boolean | |

---

## 5. ฟังก์ชันการทำงานและข้อกำหนดแต่ละส่วน (Functional Requirements)

### 5.1 Landing Page
* แสดง UI รูปแบบ **Modern Government Asset Management Dashboard**
* แสดงหัวข้อ: **"ระบบบริหารจัดการครุภัณฑ์"** และคำอธิบายย่อย: **"ระบบบันทึก ตรวจสอบ ติดตาม และบริหารจัดการครุภัณฑ์"**
* แสดงการ์ดขนาดใหญ่ 2 ใบ:
  1. 🔎 **ตรวจสอบครุภัณฑ์ (Public Portal)** - สำหรับผู้ใช้งานทั่วไป
  2. 🔐 **ระบบบริหารจัดการ (Admin Portal)** - สำหรับเจ้าหน้าที่ (แสดง Modal ให้กรอกรหัสผ่าน)
* Layout: บนหน้าจอ Desktop ให้แสดงคู่กัน (Side-by-side) บนมือถือให้แสดงแนวตั้ง (Stacked)
* ด้านล่างของหน้าจอให้แสดง `Build Version` อย่างชัดเจน

### 5.2 ระบบตรวจสอบครุภัณฑ์ (Public Portal)
* **สิทธิ์:** Read-only ไม่ต้อง Login
* สามารถค้นหาและกรองข้อมูลครุภัณฑ์ได้ (เลขครุภัณฑ์, ชื่อ, ยี่ห้อ, รุ่น, Serial Number, ผู้รับผิดชอบ, สถานะ, หมวดหมู่, สถานที่)
* แสดงรายละเอียดครุภัณฑ์ พร้อมรูปภาพจริง (หรือ Avatar กรณีไม่มีรูป)
* ตรวจสอบด้วย **Verification Code** หรือ **Asset Code** เพื่อแสดงผลข้อมูลรับรองความถูกต้อง
* แสดงสถิติ Dashboard พื้นฐาน (จำนวนทั้งหมด, สถานะต่างๆ, จำนวนหมวด, จำนวนสถานที่)
* **ข้อห้าม:** ห้ามแสดงปุ่มเพิ่ม, แก้ไข, ลบ, อัปโหลด, ย้าย, ยืม-คืน, ซ่อมบำรุง หรือตั้งค่าใดๆ

### 5.3 ระบบเจ้าหน้าที่ (Admin Portal)
* ตรวจสอบรหัสผ่านผ่าน API Server-side เท่านั้น (ห้าม Hard Code หรือนำรหัสผ่านส่งกลับไปยังหน้าบ้าน)
* มีระบบ Session หรือ HttpOnly Cookie / Secure JWT ในการยืนยันตัวตน
* สามารถจัดการข้อมูลได้ครบถ้วน (CRUD: Assets, Categories, Locations, Movements, Maintenance)

### 5.4 ระบบจัดการรูปภาพครุภัณฑ์ (Asset Photos & Media)
* **การเพิ่มรูปภาพ:** รองรับ 2 วิธี:
  1. **ถ่ายภาพจากกล้อง:** ใช้ `<input type="file" accept="image/*" capture="environment">` รองรับกล้องหลังบน Smartphone / Tablet
  2. **เลือกรูปภาพจากเครื่อง:** รองรับไฟล์ `.jpg`, `.jpeg`, `.png`, `.webp`
* **การประมวลผลรูปภาพ (Image Processing):**
  * ฝั่ง Client: บีบอัดภาพด้วย Canvas (ขนาดสูงสุดประมาณ 1280–1600px, JPEG Quality 0.8) ก่อนส่งเพื่อลดการใช้งานเครือข่าย
  * แสดง Preview ชื่อไฟล์ และขนาดไฟล์ พร้อมปุ่มเปลี่ยนรูป/ยกเลิกรูป ก่อนกดยืนยันบันทึก
  * ฝั่ง Server: ใช้ Sharp หรือ Library สำหรับบีบอัดและตั้งชื่อไฟล์ตามรูปแบบที่ปลอดภัย เช่น `ASSET_{assetCode}_{timestamp}.jpg`
* **ระบบความปลอดภัยของไฟล์:**
  * ตรวจสอบ MIME type และ Magic Bytes ต้องเป็นรูปภาพเท่านั้น
  * จำกัดขนาดไฟล์ไม่เกิน 10MB
  * ไม่อนุญาตไฟล์ Executable หรือสคริปต์อันตราย
* **Fallback Avatar:** หากไม่มีรูปภาพจริง ให้แสดง Avatar ตามหมวดหมู่ (เช่น 🖥️ คอมพิวเตอร์, 💻 โน้ตบุ๊ก, 🖨️ เครื่องพิมพ์, 🪑 เฟอร์นิเจอร์, ❄️️ แอร์)
* **Thumbnail & Lightbox:** ในรายการครุภัณฑ์ให้แสดง Thumbnail รูปขนาดสัดส่วนที่สวยงาม (`object-fit: cover`) และเมื่อคลิกให้เปิด Modal/Lightbox ขยายภาพความละเอียดสูง

### 5.5 ระบบพิมพ์และออกรายงาน (Exporting & Reporting)
1. **รายงาน PDF ขนาด A4 แนวตั้ง (Portrait):**
   * จัดรูปแบบหัวเรื่องตามหนังสือราชการ ("บัญชีรายการครุภัณฑ์") พร้อมชื่อหน่วยงาน ปีงบประมาณ วันที่จัดพิมพ์ และเงื่อนไขที่กรอง (Filters)
   * ตารางแสดง: ลำดับ, รูปภาพจริง (Thumbnail 40–60px หากไม่มีให้ใส่ Placeholder), เลขครุภัณฑ์, รายการ, ยี่ห้อ/รุ่น, วันที่ได้มา, ราคา, สถานที่, สถานะ
   * ข้อความยาวต้องตัดบรรทัด (Text-wrapping) ความกว้างตารางไม่ล้นหน้ากระดาษ A4
   * สรุปท้ายรายงาน: จำนวนรายการรวม และมูลค่ารวม (บาท)
   * ส่วนท้ายมีช่องลงนาม 3 ตำแหน่ง: **ผู้จัดทำ**, **ผู้ตรวจสอบ**, **ผู้อนุมัติ**
2. **รายงาน CSV:**
   * เข้ารหัสแบบ **UTF-8 พร้อม BOM (`\uFEFF`)** เพื่อให้เปิดใน Microsoft Excel ภาษาไทยได้ถูกต้องโดยไม่เป็นภาษาต่างดาว
   * ส่งออกตาม Filter ปัจจุบัน มีคอลัมน์อ้างอิง URL รูปภาพ
3. **ระบบการพิมพ์ (Print Stylesheet):**
   * ใช้ CSS `@media print` ตั้งค่าขนาดหน้ากระดาษเป็น A4 Portrait
   * ซ่อน UI ส่วนควบคุมที่ไม่เกี่ยวข้องทั้งหมด (Navbar, Sidebar, ปุ่มกด, ฟิลเตอร์ค้นหา, Modals)

### 5.6 ระบบข้อมูลสาธิต (Demo Data System)
* **สร้างข้อมูล Demo:** สร้างหมวดหมู่ สถานที่ และครุภัณฑ์ตัวอย่างอย่างน้อย 12–15 รายการ (พร้อมประวัติการย้าย การยืม-คืน และการซ่อม)
* ข้อมูล Demo ทุกเรคคอร์ดต้องมีฟิลด์ `isDemo: true` และรหัสขึ้นต้นด้วย `DEMO-`
* **ล้างข้อมูล Demo อย่างปลอดภัย:** ฟังก์ชันล้างข้อมูลจะต้องเลือก `DELETE ... WHERE isDemo = true` เท่านั้น **ห้ามลบข้อมูลจริงที่ `isDemo = false` เด็ดขาด** พร้อมทั้งลบไฟล์ภาพที่ผูกกับข้อมูล Demo ออกจาก Storage

---

## 6. ข้อกำหนดด้าน UI/UX (Design & Interaction)
* **ดีไซน์ภาพรวม:** Modern Government Style เรียบหรู สะอาดตา น่าเชื่อถือ เข้าถึงง่าย (Card-based, Soft Shadow, Rounded Corners, Subtle Gradients)
* **Typography:** ใช้ฟอนต์ Mitr หรือ Noto Sans Thai
* **Responsive:** รองรับ Desktop, Tablet, และ Mobile (โดยเฉพาะการถ่ายภาพและการตรวจนับหน้างาน)
* **Feedback:**
  * มี Loading State และ Overlay เมื่อมีการโหลดข้อมูลหรืออัปโหลดรูปภาพ
  * มี Toast Notifications แจ้งเตือนสถานะความสำเร็จ หรือข้อผิดพลาด (ห้ามกดแล้วเงียบ)
  * จัดการปุ่มกด (Disable ปุ่มระหว่างกำลังส่งข้อมูลเพื่อป้องกัน Double Submit)
* **ข้อกำหนดตาราง:** ห้ามใช้ Fixed/Sticky Header ที่บดบังเนื้อหาหรือทำให้การเลื่อนดูบนอุปกรณ์มือถือผิดปกติ

---

## 7. โครงสร้างโปรเจกต์ที่แนะนำ (Project Structure)

```text
├── package.json
├── tsconfig.json
├── .env.example
├── prisma/
│   └── schema.prisma          # Data Models
├── public/
│   └── fonts/
├── uploads/                   # Image storage directory
├── src/
│   ├── app/ (หรือ pages/)
│   │   ├── api/
│   │   │   ├── auth/          # Login / Verify Admin
│   │   │   ├── assets/        # CRUD assets, upload image
│   │   │   ├── categories/
│   │   │   ├── locations/
│   │   │   ├── movements/
│   │   │   ├── maintenance/
│   │   │   ├── reports/       # PDF & CSV generation
│   │   │   ├── demo/          # Create & clear demo data
│   │   │   └── settings/
│   │   ├── (public)/          # Landing & Public Search
│   │   └── (admin)/           # Admin Dashboard & Management
│   ├── components/
│   │   ├── ui/                # Buttons, Modal, Toast, Card
│   │   ├── assets/            # AssetCard, ImageCapture, Lightbox
│   │   ├── dashboard/         # StatCards, RecentList
│   │   └── print/             # Printable Report Layout
│   └── lib/
│       ├── db.ts              # Database connection
│       ├── storage.ts         # Local file storage & image resize
│       ├── pdf.ts             # PDF generator
│       └── utils.ts
```

---

## 8. แผนการดำเนินงานสำหรับ Claude Code (Implementation Checklist)

1. [ ] **Initialize Project:** ติดตั้ง Framework (เช่น Next.js App Router + TypeScript + Tailwind CSS)
2. [ ] **Setup Database:** สร้าง Schema ตามหัวข้อที่ 4 และทำ Migration
3. [ ] **Setup File Storage:** สร้างโมดูลบันทึกไฟล์ จัดการไดเรกทอรี `./uploads` พร้อม API ให้บริการรูปภาพและระบบบีบอัดรูปภาพ
4. [ ] **Authentication API:** สร้างระบบล็อกอินสำหรับผู้ดูแล (ตรวจสอบกับ `ADMIN_PASSWORD` ใน `.env`)
5. [ ] **Public Portal Views:**
   * หน้า Landing Page พร้อม 2 การ์ดหลัก
   * หน้ารายการและค้นหาครุภัณฑ์แบบ Read-only
   * หน้าตรวจสอบด้วย Verification Code
6. [ ] **Admin Portal Views:**
   * หน้า Dashboard สรุปสถิติและมูลค่ารวม
   * ฟอร์มเพิ่ม/แก้ไขครุภัณฑ์ พร้อมระบบถ่ายภาพจากกล้องมือถือและเลือกไฟล์
   * โมดูลจัดการหมวดหมู่และสถานที่
   * โมดูลบันทึกการเคลื่อนย้าย (ยืม/คืน/โอนย้าย) และงานซ่อมบำรุง
   * โมดูลตั้งค่าระบบและ Audit Log
7. [ ] **Reports & Print Module:**
   * ระบบสร้าง PDF A4 แนวตั้ง (พร้อมรูปภาพครุภัณฑ์และช่องลงนาม)
   * ระบบดาวน์โหลด CSV UTF-8 BOM
   * ระบบพิมพ์ผ่านเบราว์เซอร์ (`@media print`)
8. [ ] **Demo Data Management:** ทำระบบสร้างและล้างข้อมูล Demo (จัดการเฉพาะ `isDemo = true`)
9. [ ] **Testing & Quality Assurance:**
   * ตรวจสอบให้แน่ใจว่าไม่มีการใช้ `localStorage` เก็บข้อมูลหลัก
   * ทดสอบการทำงานของปุ่ม ถ่ายภาพ และการอัปโหลดบนอุปกรณ์พกพา
   * ตรวจสอบความถูกต้องของภาษาไทยในเอกสาร PDF และ CSV