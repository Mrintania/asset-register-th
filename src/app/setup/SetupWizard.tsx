"use client";

import { useEffect, useRef, useState } from "react";
import { ActionForm, Field, SubmitButton, type FormResult } from "@/components/ui/ActionForm";
import { NumberPatternEditor } from "@/components/admin/NumberPatternEditor";
import { OrgLogo } from "@/components/ui/OrgLogo";
import { formatNumber, parsePattern } from "@/lib/asset-number";
import { STARTER_CATEGORIES } from "@/lib/starter-categories";
import { TERM_MAX } from "@/lib/terms";
import type { Check } from "@/lib/setup";
import type { WebAddress } from "@/lib/web-address";
import { checkCode, checkStep, finishSetup, saveAddressStep } from "./actions";

const ALL_STEPS = [
  { key: "code", title: "เริ่มต้น" },
  { key: "address", title: "ที่อยู่เว็บ" },
  { key: "org", title: "ข้อมูลหน่วยงาน" },
  { key: "admin", title: "ผู้ดูแลระบบ" },
  { key: "numbers", title: "ทะเบียนและเลขครุภัณฑ์" },
  { key: "portal", title: "หน้าสาธารณะ" },
  { key: "review", title: "ตรวจทาน" },
] as const;

const ADDRESS_OPTIONS = [
  ["domain", "มีโดเมน เปิดใช้ผ่านอินเทอร์เน็ต", "เข้ารหัส HTTPS ให้อัตโนมัติ ต้องชี้โดเมนมาที่เครื่องนี้แล้ว และเปิดพอร์ต 80 กับ 443"],
  ["lan-https", "ใช้ในเครือข่ายภายใน แบบเข้ารหัส", "ต้องติดตั้งใบรับรองที่เครื่องผู้ใช้ มิฉะนั้นเบราว์เซอร์จะเตือน"],
  ["lan-http", "ใช้ในเครือข่ายภายใน ไม่เข้ารหัส", "ง่ายที่สุด แต่คนในเครือข่ายดักอ่านรหัสผ่านได้ และสแกน QR ด้วยกล้องในเว็บไม่ได้"],
  ["proxy", "มี reverse proxy หรือ Cloudflare Tunnel อยู่แล้ว", "ให้ proxy รับ HTTPS แล้วส่งต่อมาที่พอร์ต HTTP ของเครื่องนี้"],
] as const;

const PORTAL_FIELDS = [
  ["publicShowPrice", "ราคาครุภัณฑ์"],
  ["publicShowFunding", "แหล่งเงินงบประมาณ"],
  ["publicShowSerial", "หมายเลขเครื่อง (S/N)"],
  ["publicShowResponsible", "ชื่อผู้รับผิดชอบ"],
] as const;

const CHECK_ICON = { ok: "bi-check-circle-fill text-success", warn: "bi-exclamation-triangle-fill text-warning", fail: "bi-x-circle-fill text-danger" };
const CHECK_TEXT = { ok: "พร้อม", warn: "ควรตรวจ", fail: "ไม่พร้อม" };

/**
 * One form with every step mounted (inactive ones hidden), so going back keeps
 * the answers and the last button posts everything at once.
 */
export function SetupWizard({
  fiscalYear,
  defaultLogo,
  address,
}: {
  fiscalYear: number;
  defaultLogo: string;
  /** Null when the address isn't managed here (not the Docker install). */
  address: { saved: WebAddress | null } | null;
}) {
  const steps = address ? ALL_STEPS : ALL_STEPS.filter((s) => s.key !== "address");
  const last = steps.length - 1;
  const [mode, setMode] = useState<string>(address?.saved?.mode ?? "domain");
  const [movingTo, setMovingTo] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [org, setOrg] = useState({ name: "", short: "" });
  const [logo, setLogo] = useState<string | null>(null);
  const [terms, setTerms] = useState({ code: "เลขครุภัณฑ์", section: "แผนก" });
  const [portal, setPortal] = useState(false);
  const [review, setReview] = useState<[string, string][]>([]);
  const title = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const { key } = steps[step];

  useEffect(() => {
    if (moved.current) title.current?.focus();
    moved.current = true;
  }, [step]);
  useEffect(() => () => void (logo && URL.revokeObjectURL(logo)), [logo]);

  const submit = async (fd: FormData): Promise<FormResult> => {
    if (step === last) return finishSetup(fd);
    fd.delete("logo"); // sent once, at the end
    if (key === "address") return saveAddressStep(fd);
    if (key === "code") {
      const r = await checkCode(fd);
      if (r.ok) {
        const first = checks === null;
        setChecks(r.data ?? []);
        // Show the results once before moving on; stay while something is broken.
        if (first || r.data?.some((c) => c.state === "fail")) return { ok: true, message: "", data: "stay" };
      }
      return r;
    }
    const r = await checkStep(key, fd);
    if (r.ok && step === last - 1) setReview(summary(fd));
    return r;
  };

  const summary = (fd: FormData): [string, string][] => {
    const v = (n: string) => String(fd.get(n) ?? "").trim();
    const pattern = parsePattern(v("assetNumberPattern"));
    const shown = PORTAL_FIELDS.filter(([n]) => fd.get(n) === "on").map(([, label]) => label);
    const cats = STARTER_CATEGORIES.map((c, i) => ({ name: c.name, code: v(`categoryCode-${i}`), on: fd.get(`category-${i}`) === "on" })).filter((c) => c.on);
    return [
      ["ชื่อหน่วยงาน", v("organizationName") + (v("organizationShort") && ` (${v("organizationShort")})`)],
      ["ที่อยู่", v("address")],
      ["โทรศัพท์", v("phone")],
      ["อีเมลติดต่อ", v("contactEmail")],
      ["ผู้ดูแลระบบ", `${v("displayName")} (ชื่อผู้ใช้ ${v("username").toLowerCase()})`],
      ["คำเรียก", `${terms.code} · ${terms.section}`],
      [
        terms.code,
        v("assetNumberMode") === "auto" && pattern
          ? `ออกให้อัตโนมัติ เช่น ${formatNumber(pattern, { category: cats[0]?.code || "01", section: "01", year: fiscalYear }, 1)}`
          : "พิมพ์เองทุกครั้ง",
      ],
      ["หมวดหมู่เริ่มต้น", cats.map((c) => c.name).join(", ")],
      ["หน้าสาธารณะ", fd.get("publicPortal") === "on" ? `เปิด · แสดง${shown.length ? shown.join(", ") : "เฉพาะข้อมูลพื้นฐาน"}` : "ปิด"],
    ];
  };

  const input = (name: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <input id={name} name={name} className="form-control" maxLength={191} {...props} />
  );
  const pane = (k: (typeof ALL_STEPS)[number]["key"]) => ({ className: k === key ? "" : "d-none" });

  if (movingTo)
    return (
      <div className="card border-0 shadow-sm">
        <div className="card-body p-4 text-center" role="status">
          <div className="spinner-border text-primary mb-3" aria-hidden />
          <h1 className="h4">กำลังเปลี่ยนที่อยู่เว็บ</h1>
          <p>อีกสักครู่จะพาไปที่ที่อยู่ใหม่ แล้วกรอกรหัสติดตั้งอีกครั้งเพื่อตั้งค่าต่อ</p>
          <p>
            <a href={movingTo}>{movingTo}</a>
          </p>
          <p className="small text-secondary mb-0">
            ถ้าเปิดไม่ได้ ให้รอ 1 นาทีแล้วลองอีกครั้ง ถ้ายังไม่ได้ แสดงว่าที่อยู่ไม่ถูกต้อง ให้แก้ที่เครื่องเซิร์ฟเวอร์ด้วย <code>./manage.sh set-address</code>
          </p>
        </div>
      </div>
    );

  return (
    <div className="card border-0 shadow-sm">
      <div className="card-body p-3 p-md-4">
        <div className="d-flex justify-content-between small text-secondary mb-1">
          <span>ตั้งค่าครั้งแรก</span>
          <span>
            ขั้นที่ {step + 1} จาก {steps.length}
          </span>
        </div>
        <div className="progress mb-4" style={{ height: 6 }} role="progressbar" aria-label="ความคืบหน้า" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={step + 1}>
          <div className="progress-bar" style={{ width: `${((step + 1) / steps.length) * 100}%` }} />
        </div>
        <h1 className="h4 mb-3" ref={title} tabIndex={-1} style={{ outline: "none" }}>
          {steps[step].title}
        </h1>

        <ActionForm
          action={submit}
          onSuccess={(r) => {
            if (!r.ok || r.data === "stay") return;
            // Full load: every page now has different names, emblem and access.
            const next = (r.data as { next?: string } | undefined)?.next;
            if (step === last) window.location.assign(next!);
            else if (next) {
              setMovingTo(next);
              // The app restarts and, with a domain, gets its certificate.
              setTimeout(() => window.location.assign(next), 15_000);
            } else setStep(step + 1);
          }}
        >
          <div {...pane("code")}>
            <p>ระบบทะเบียนครุภัณฑ์พร้อมติดตั้งแล้ว ใช้เวลาตั้งค่าประมาณ 5 นาที แก้ไขภายหลังได้ทุกข้อที่หน้าตั้งค่า</p>
            <Field name="setupCode" label="รหัสติดตั้ง" required hint="แสดงบนหน้าจอเครื่องเซิร์ฟเวอร์เมื่อติดตั้งเสร็จ เช่น ABCD-EFGH-JKLM">
              {input("setupCode", { autoComplete: "off", autoCapitalize: "characters", spellCheck: false, className: "form-control form-control-lg font-monospace" })}
            </Field>
            {checks && (
              <div className="mb-3" aria-live="polite">
                <h2 className="h6">ความพร้อมของเครื่อง</h2>
                <ul className="list-group">
                  {checks.map((c) => (
                    <li className="list-group-item d-flex gap-2" key={c.label}>
                      <i className={`bi ${CHECK_ICON[c.state]}`} aria-hidden />
                      <div>
                        {c.label} <span className="small text-secondary">— {CHECK_TEXT[c.state]}</span>
                        {c.hint && <div className="small text-secondary">{c.hint}</div>}
                      </div>
                    </li>
                  ))}
                </ul>
                {checks.some((c) => c.state === "fail") && <div className="text-danger small mt-2">แก้ข้อที่ไม่พร้อมก่อน แล้วกดตรวจอีกครั้ง</div>}
              </div>
            )}
          </div>

          {address && (
            <div {...pane("address")}>
              <p>ผู้ใช้จะเปิดระบบนี้อย่างไร ขั้นนี้มีผลทันที และแก้ภายหลังที่เครื่องเซิร์ฟเวอร์</p>
              <fieldset className="mb-3">
                <legend className="visually-hidden">รูปแบบการเข้าใช้งาน</legend>
                {ADDRESS_OPTIONS.map(([value, label, hint]) => (
                  <div className="form-check mb-2" key={value}>
                    <input className="form-check-input" type="radio" name="addressMode" id={`address-${value}`} value={value} checked={mode === value} onChange={() => setMode(value)} />
                    <label className="form-check-label" htmlFor={`address-${value}`}>
                      {label}
                      <span className="d-block small text-secondary">{hint}</span>
                    </label>
                  </div>
                ))}
              </fieldset>
              {mode === "lan-http" && (
                <div className="alert alert-warning small">รหัสผ่านและข้อมูลทั้งหมดส่งแบบไม่เข้ารหัส ใช้เฉพาะเครือข่ายที่ไว้ใจได้</div>
              )}
              <Field
                name="addressHost"
                label={mode.startsWith("lan") ? "IP หรือชื่อเครื่อง" : "ชื่อโดเมน"}
                required
                hint={mode.startsWith("lan") ? "เช่น 192.168.1.10 — ควรเป็น IP ที่ไม่เปลี่ยน" : "เช่น asset.example.go.th"}
              >
                {input("addressHost", { defaultValue: address.saved?.host, autoCapitalize: "none", spellCheck: false, inputMode: "url" })}
              </Field>
            </div>
          )}

          <div {...pane("org")}>
            <div className="rounded border bg-light d-flex align-items-center gap-3 p-3 mb-3">
              <OrgLogo src={logo ?? defaultLogo} size={56} />
              <div className="text-break">
                <div className="small text-secondary">ตัวอย่างหัวเว็บ</div>
                <div className="fw-medium">ระบบบริหารจัดการครุภัณฑ์</div>
                <div className="small">{org.name || "ชื่อหน่วยงานของท่าน"}</div>
              </div>
            </div>
            <div className="row gx-3">
              <Field name="organizationName" label="ชื่อหน่วยงาน" required hint="เช่น เทศบาลตำบลตัวอย่าง" className="col-md-8">
                {input("organizationName", { value: org.name, onChange: (e) => setOrg({ ...org, name: e.target.value }) })}
              </Field>
              <Field name="organizationShort" label="ชื่อย่อ" hint="เช่น ทต.ตัวอย่าง" className="col-md-4">
                {input("organizationShort", { maxLength: 40, value: org.short, onChange: (e) => setOrg({ ...org, short: e.target.value }) })}
              </Field>
              <Field name="logo" label="ตราหน่วยงาน" hint="JPG, PNG หรือ WEBP ไม่เกิน 10 MB — ไม่มีก็ข้ามได้" className="col-12">
                {input("logo", {
                  type: "file",
                  accept: "image/png,image/jpeg,image/webp",
                  onChange: (e) => setLogo(e.target.files?.[0] ? URL.createObjectURL(e.target.files[0]) : null),
                })}
              </Field>
              <Field name="address" label="ที่อยู่" hint="แสดงในหน้านโยบาย" className="col-12">
                {input("address", { maxLength: 500 })}
              </Field>
              <Field name="phone" label="โทรศัพท์" hint="เช่น 0 2123 4567" className="col-md-6">
                {input("phone", { type: "tel", maxLength: 64 })}
              </Field>
              <Field name="contactEmail" label="อีเมลติดต่อ" hint="เช่น saraban@example.go.th" className="col-md-6">
                {input("contactEmail", { type: "email" })}
              </Field>
            </div>
          </div>

          <div {...pane("admin")}>
            <p className="text-secondary">บัญชีแรกของระบบ ทำได้ทุกอย่าง และเพิ่มผู้ใช้คนอื่นได้ภายหลัง</p>
            <div className="row gx-3">
              <Field name="displayName" label="ชื่อที่แสดง" required hint="เช่น สมชาย ใจดี" className="col-md-6">
                {input("displayName", { autoComplete: "name" })}
              </Field>
              <Field name="username" label="ชื่อผู้ใช้" required hint="a-z 0-9 . _ - อย่างน้อย 3 ตัว เช่น somchai.j" className="col-md-6">
                {input("username", { autoComplete: "username", autoCapitalize: "none", spellCheck: false, maxLength: 64 })}
              </Field>
              <Field name="password" label="รหัสผ่าน" required hint="อย่างน้อย 12 ตัวอักษร ไม่มีชื่อหรือชื่อผู้ใช้อยู่ในนั้น" className="col-md-6">
                {input("password", { type: "password", autoComplete: "new-password", maxLength: 128 })}
              </Field>
              <Field name="passwordConfirm" label="ยืนยันรหัสผ่าน" required className="col-md-6">
                {input("passwordConfirm", { type: "password", autoComplete: "new-password", maxLength: 128 })}
              </Field>
            </div>
            <div className="alert alert-info small">จดรหัสผ่านเก็บไว้ในที่ปลอดภัย ระบบไม่แสดงรหัสผ่านให้ดูอีก</div>
          </div>

          <div {...pane("numbers")}>
            <div className="row gx-3">
              <Field name="termAssetCode" label="เลขประจำครุภัณฑ์ เรียกว่า" hint="เช่น เลขครุภัณฑ์, หมายเลขพัสดุ" className="col-md-6">
                {input("termAssetCode", { maxLength: TERM_MAX, value: terms.code, onChange: (e) => setTerms({ ...terms, code: e.target.value }) })}
              </Field>
              <Field name="termSection" label="หน่วยย่อยที่ถือครุภัณฑ์ เรียกว่า" hint="เช่น แผนก, ฝ่าย, กลุ่มงาน, สาขา" className="col-md-6">
                {input("termSection", { maxLength: TERM_MAX, value: terms.section, onChange: (e) => setTerms({ ...terms, section: e.target.value }) })}
              </Field>
            </div>
            <h2 className="h6">หมวดหมู่เริ่มต้น</h2>
            <p className="small text-secondary mb-2">เลือกที่ใช้ และแก้รหัสให้ตรงกับที่หน่วยใช้ (เช่น 7440) เพิ่มหมวดอื่นได้ภายหลัง</p>
            <div className="row g-2 mb-4">
              {STARTER_CATEGORIES.map((c, i) => (
                <div className="col-md-6 d-flex align-items-center gap-2" key={c.name}>
                  <div className="form-check flex-grow-1 mb-0">
                    <input className="form-check-input" type="checkbox" id={`category-${i}`} name={`category-${i}`} defaultChecked />
                    <label className="form-check-label" htmlFor={`category-${i}`}>
                      {c.icon} {c.name}
                    </label>
                  </div>
                  <input
                    className="form-control form-control-sm"
                    style={{ width: 96 }}
                    name={`categoryCode-${i}`}
                    aria-label={`รหัส${c.name}`}
                    placeholder="รหัส"
                    defaultValue={c.code}
                    maxLength={32}
                  />
                </div>
              ))}
            </div>
            <h2 className="h6">รูปแบบ{terms.code || "เลขครุภัณฑ์"}</h2>
            <NumberPatternEditor mode="auto" pattern="" fiscalYear={fiscalYear} sectionTerm={terms.section} codeTerm={terms.code} />
          </div>

          <div {...pane("portal")}>
            <p>หน้าสาธารณะให้บุคคลทั่วไปค้นหาครุภัณฑ์และสแกน QR ตรวจสอบได้โดยไม่ต้องเข้าสู่ระบบ ถ้าไม่แน่ใจให้ปิดไว้ก่อน</p>
            <div className="form-check form-switch mb-3">
              <input className="form-check-input" type="checkbox" role="switch" id="publicPortal" name="publicPortal" checked={portal} onChange={(e) => setPortal(e.target.checked)} />
              <label className="form-check-label fw-medium" htmlFor="publicPortal">
                เปิดหน้าสาธารณะ
              </label>
            </div>
            <fieldset disabled={!portal} className={portal ? "" : "opacity-50"}>
              <legend className="fs-6">ข้อมูลที่ยอมให้บุคคลทั่วไปเห็นเพิ่ม</legend>
              {PORTAL_FIELDS.map(([name, label]) => (
                <div className="form-check mb-2" key={name}>
                  <input className="form-check-input" type="checkbox" id={name} name={name} />
                  <label className="form-check-label" htmlFor={name}>
                    {label}
                  </label>
                </div>
              ))}
              <div className="form-text">ชื่อผู้รับผิดชอบเป็นข้อมูลส่วนบุคคล ควรปิดไว้ถ้าไม่จำเป็น</div>
            </fieldset>
          </div>

          <div {...pane("review")}>
            <p>ตรวจทานก่อนเริ่มใช้งาน กด “ย้อนกลับ” เพื่อแก้ไข</p>
            <dl className="row mb-0">
              {review.map(([label, value]) => (
                <div className="col-12 row mx-0 px-0 border-bottom py-2" key={label}>
                  <dt className="col-sm-4 fw-normal text-secondary">{label}</dt>
                  <dd className="col-sm-8 mb-0 text-break">{value || "—"}</dd>
                </div>
              ))}
              <div className="col-12 row mx-0 px-0 py-2 align-items-center">
                <dt className="col-sm-4 fw-normal text-secondary">ตราหน่วยงาน</dt>
                <dd className="col-sm-8 mb-0">{logo ? <OrgLogo src={logo} size={64} /> : "ใช้ไอคอนกลาง"}</dd>
              </div>
            </dl>
          </div>

          <div className="d-flex justify-content-between mt-4">
            <button type="button" className={`btn btn-outline-secondary ${step === 0 ? "invisible" : ""}`} onClick={() => setStep(step - 1)}>
              ย้อนกลับ
            </button>
            <SubmitButton>{step === last ? "เริ่มใช้งาน" : step === 0 && (!checks || checks.some((c) => c.state === "fail")) ? "ตรวจความพร้อม" : "ถัดไป"}</SubmitButton>
          </div>
        </ActionForm>
      </div>
    </div>
  );
}
