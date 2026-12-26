import Link from "next/link";

export default function NotFound() {
  return (
    <main className="min-vh-100 d-flex align-items-center justify-content-center p-4">
      <div className="text-center">
        <div className="display-3 mb-2">🔍</div>
        <h1 className="h4">ไม่พบหน้าที่ต้องการ</h1>
        <p className="text-secondary">ลิงก์อาจไม่ถูกต้อง หรือข้อมูลถูกลบไปแล้ว</p>
        <Link href="/" className="btn btn-primary">
          กลับหน้าหลัก
        </Link>
      </div>
    </main>
  );
}
