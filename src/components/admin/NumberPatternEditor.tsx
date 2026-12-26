"use client";

import { useState } from "react";
import { useTerms } from "@/components/ui/TermsProvider";
import {
  DEFAULT_PATTERN,
  formatNumber,
  MAX_DIGITS,
  MAX_PARTS,
  parsePattern,
  patternError,
  resetOptions,
  SEPARATORS,
  type NumberPart,
  type NumberPattern,
  type PartType,
  type ResetBy,
} from "@/lib/asset-number";

const SEP_LABEL: Record<string, string> = { "-": "ขีด ( - )", "/": "ทับ ( / )", ".": "จุด ( . )", "": "ไม่มีตัวคั่น" };

/**
 * Build the number pattern from parts, with a live example. Posts two hidden
 * fields: assetNumberMode ("auto" | "manual") and assetNumberPattern (JSON).
 */
export function NumberPatternEditor({
  mode: initialMode,
  pattern: json,
  fiscalYear,
  sectionTerm,
  codeTerm,
}: {
  mode: string;
  pattern: string;
  fiscalYear: number;
  /** The setup wizard passes words that aren't saved yet. */
  sectionTerm?: string;
  codeTerm?: string;
}) {
  const saved = useTerms();
  const section = sectionTerm || saved.section;
  const code = codeTerm || saved.assetCode;
  const [auto, setAuto] = useState(initialMode === "auto");
  const [p, setP] = useState<NumberPattern>(() => parsePattern(json) ?? DEFAULT_PATTERN);

  const PART_LABEL: Record<PartType, string> = {
    text: "ข้อความ (พิมพ์เอง)",
    category: "รหัสหมวดหมู่",
    section: `รหัส${section}`,
    year2: "ปีงบประมาณ 2 หลัก",
    year4: "ปีงบประมาณ 4 หลัก",
    seq: "เลขลำดับ",
  };
  const RESET_LABEL: Record<ResetBy, string> = { year: "ทุกปีงบประมาณ", category: "ทุกหมวดหมู่", section: `ทุก${section}` };

  const change = (next: Partial<NumberPattern>) =>
    setP((old) => {
      const merged = { ...old, ...next };
      return { ...merged, resetBy: merged.resetBy.filter((r) => resetOptions(merged).includes(r)) };
    });
  const setPart = (i: number, part: NumberPart) => change({ parts: p.parts.map((x, k) => (k === i ? part : x)) });
  const move = (i: number, d: -1 | 1) => {
    const parts = [...p.parts];
    [parts[i], parts[i + d]] = [parts[i + d], parts[i]];
    change({ parts });
  };

  const error = patternError(p);
  const sample = { category: "7440", section: "01", year: fiscalYear };

  return (
    <div>
      <input type="hidden" name="assetNumberMode" value={auto ? "auto" : "manual"} />
      <input type="hidden" name="assetNumberPattern" value={JSON.stringify(p)} />
      <div className="mb-3">
        {(
          [
            [true, "ระบบออกเลขให้อัตโนมัติ", "พิมพ์เลขเองแทนได้ทุกครั้งที่เพิ่มครุภัณฑ์"],
            [false, "พิมพ์เลขเองทุกครั้ง", ""],
          ] as const
        ).map(([v, label, hint]) => (
          <div className="form-check" key={String(v)}>
            <input className="form-check-input" type="radio" id={`num-${v}`} checked={auto === v} onChange={() => setAuto(v)} />
            <label className="form-check-label" htmlFor={`num-${v}`}>
              {label}
              {hint && <span className="d-block small text-secondary">{hint}</span>}
            </label>
          </div>
        ))}
      </div>

      {auto && (
        <>
          <div className={`rounded border p-3 mb-3 text-center ${error ? "border-danger" : "bg-light"}`} aria-live="polite">
            <div className="small text-secondary">ตัวอย่าง{code}</div>
            {error ? (
              <div className="text-danger small mt-1">{error}</div>
            ) : (
              <div className="fs-4 fw-medium font-monospace text-break">{formatNumber(p, sample, 1)}</div>
            )}
          </div>

          <div className="form-label">ส่วนประกอบของเลข (เรียงจากซ้ายไปขวา)</div>
          {p.parts.map((x, i) => (
            <div className="d-flex gap-1 mb-2" key={i}>
              <select
                className="form-select"
                aria-label={`ส่วนที่ ${i + 1}`}
                value={x.type}
                onChange={(e) => {
                  const type = e.target.value as PartType;
                  setPart(i, type === "text" ? { type, text: "" } : { type });
                }}
              >
                {(Object.keys(PART_LABEL) as PartType[]).map((t) => (
                  <option key={t} value={t}>
                    {PART_LABEL[t]}
                  </option>
                ))}
              </select>
              {x.type === "text" && (
                <input
                  className="form-control"
                  aria-label={`ข้อความส่วนที่ ${i + 1}`}
                  placeholder="เช่น กษ หรือ IT"
                  maxLength={20}
                  value={x.text}
                  onChange={(e) => setPart(i, { type: "text", text: e.target.value.trim() })}
                />
              )}
              <button type="button" className="btn btn-light" disabled={i === 0} onClick={() => move(i, -1)} aria-label="เลื่อนไปซ้าย">
                <i className="bi bi-arrow-up" />
              </button>
              <button type="button" className="btn btn-light" disabled={i === p.parts.length - 1} onClick={() => move(i, 1)} aria-label="เลื่อนไปขวา">
                <i className="bi bi-arrow-down" />
              </button>
              <button
                type="button"
                className="btn btn-light text-danger"
                disabled={p.parts.length === 1}
                onClick={() => change({ parts: p.parts.filter((_, k) => k !== i) })}
                aria-label="ลบส่วนนี้"
              >
                <i className="bi bi-x-lg" />
              </button>
            </div>
          ))}
          <button
            type="button"
            className="btn btn-sm btn-outline-primary mb-3"
            disabled={p.parts.length >= MAX_PARTS}
            onClick={() => change({ parts: [{ type: "text", text: "" }, ...p.parts] })}
          >
            <i className="bi bi-plus-lg me-1" />
            เพิ่มส่วน
          </button>

          <div className="row g-2 mb-3">
            <div className="col-6">
              <label className="form-label" htmlFor="num-sep">
                ตัวคั่น
              </label>
              <select id="num-sep" className="form-select" value={p.separator} onChange={(e) => change({ separator: e.target.value })}>
                {SEPARATORS.map((v) => (
                  <option key={v} value={v}>
                    {SEP_LABEL[v]}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-6">
              <label className="form-label" htmlFor="num-digits">
                จำนวนหลักของเลขลำดับ
              </label>
              <select id="num-digits" className="form-select" value={p.digits} onChange={(e) => change({ digits: Number(e.target.value) })}>
                {Array.from({ length: MAX_DIGITS }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {resetOptions(p).length > 0 && (
            <fieldset className="mb-2">
              <legend className="form-label fs-6 mb-1">เริ่มนับ 1 ใหม่</legend>
              {resetOptions(p).map((r) => (
                <div className="form-check form-check-inline" key={r}>
                  <input
                    className="form-check-input"
                    type="checkbox"
                    id={`num-reset-${r}`}
                    checked={p.resetBy.includes(r)}
                    onChange={(e) => change({ resetBy: e.target.checked ? [...p.resetBy, r] : p.resetBy.filter((y) => y !== r) })}
                  />
                  <label className="form-check-label" htmlFor={`num-reset-${r}`}>
                    {RESET_LABEL[r]}
                  </label>
                </div>
              ))}
            </fieldset>
          )}
          <div className="form-text">เปลี่ยนรูปแบบแล้วมีผลเฉพาะรายการใหม่ เลขเดิมไม่เปลี่ยน · ถ้าใช้รหัสหมวดหมู่หรือรหัส{section} ต้องกรอกรหัสไว้ก่อน</div>
        </>
      )}
    </div>
  );
}
