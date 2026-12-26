"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="min-vh-100 d-flex align-items-center justify-content-center p-4">
      <div className="text-center">
        <div className="display-3 mb-2">⚠️</div>
        <h1 className="h4">เกิดข้อผิดพลาด</h1>
        <p className="text-secondary">ระบบไม่สามารถแสดงหน้านี้ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง</p>
        <button className="btn btn-primary" onClick={reset}>
          ลองใหม่
        </button>
      </div>
    </main>
  );
}
