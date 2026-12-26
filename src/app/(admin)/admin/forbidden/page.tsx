import Link from "next/link";

export default function Forbidden() {
  return (
    <div className="text-center py-5">
      <div className="display-4 mb-3">⛔</div>
      <h1 className="h4">ไม่มีสิทธิ์เข้าถึงหน้านี้</h1>
      <p className="text-secondary">บทบาทของท่านไม่ได้รับอนุญาตให้ใช้งานส่วนนี้ หากต้องการสิทธิ์เพิ่ม กรุณาติดต่อผู้ดูแลระบบ</p>
      <Link href="/admin" className="btn btn-primary">
        กลับแดชบอร์ด
      </Link>
    </div>
  );
}
