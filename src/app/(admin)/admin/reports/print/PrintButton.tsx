"use client";

export function PrintButton() {
  return (
    <button type="button" className="btn btn-primary" onClick={() => window.print()}>
      <i className="bi bi-printer me-1" />
      พิมพ์ (A4 แนวตั้ง)
    </button>
  );
}
