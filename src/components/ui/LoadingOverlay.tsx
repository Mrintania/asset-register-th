"use client";

import Spinner from "react-bootstrap/Spinner";

export function LoadingOverlay({ show, text = "กำลังดำเนินการ..." }: { show: boolean; text?: string }) {
  if (!show) return null;
  return (
    <div className="loading-overlay" role="status" aria-live="polite">
      <div className="bg-white rounded-3 shadow px-4 py-3 d-flex align-items-center gap-3">
        <Spinner animation="border" variant="primary" />
        <span>{text}</span>
      </div>
    </div>
  );
}
