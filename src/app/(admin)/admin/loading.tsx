/** Skeleton shown while an admin page streams in — mirrors the header + cards + table layout. */
export default function Loading() {
  return (
    <div role="status" aria-label="กำลังโหลดข้อมูล" className="placeholder-glow">
      <div className="d-flex align-items-center gap-3 mb-4">
        <span className="placeholder rounded-3" style={{ width: 48, height: 48 }} />
        <div className="flex-grow-1">
          <span className="placeholder col-6 col-md-3 d-block mb-2" style={{ height: 22 }} />
          <span className="placeholder col-8 col-md-4 d-block placeholder-sm" />
        </div>
      </div>
      <div className="row g-3 mb-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="col-6 col-xl-3">
            <div className="card">
              <div className="card-body">
                <span className="placeholder col-5 d-block mb-3 placeholder-sm" />
                <span className="placeholder col-7 d-block" style={{ height: 28 }} />
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="card">
        <div className="card-body d-grid gap-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <span key={i} className="placeholder col-12" style={{ height: 18 }} />
          ))}
        </div>
      </div>
      <span className="visually-hidden">กำลังโหลดข้อมูล...</span>
    </div>
  );
}
