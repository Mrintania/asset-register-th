"use client";

import { useState, useTransition } from "react";
import Modal from "react-bootstrap/Modal";
import { CopyField } from "@/components/ui/CopyField";
import { useToast } from "@/components/ui/ToastProvider";
import { createPasswordLink, type PasswordLink } from "./actions";

export function LinkNote({ hours }: { hours: number }) {
  return (
    <div className="small text-secondary mt-2">
      ใช้ได้ครั้งเดียวภายใน {hours} ชั่วโมง ใครมีลิงก์นี้ก็ตั้งรหัสผ่านได้ จึงควรส่งให้เจ้าของบัญชีโดยตรง ระบบไม่เก็บลิงก์ไว้
      ถ้าทำหายให้สร้างใหม่
    </div>
  );
}

/** Make a set-password link to hand over in person or by chat (no e-mail needed). */
export function PasswordLinkButton({ id, username }: { id: string; username: string }) {
  const [show, setShow] = useState(false);
  const [link, setLink] = useState<PasswordLink | null>(null);
  const [pending, start] = useTransition();
  const toast = useToast();

  const create = () =>
    start(async () => {
      try {
        const r = await createPasswordLink(id);
        if (r.ok) setLink(r.data ?? null);
        else toast(r.message, "danger");
      } catch {
        toast("เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ กรุณาลองใหม่", "danger");
      }
    });
  const close = () => {
    if (pending) return;
    setShow(false);
    setLink(null);
  };
  const title = "คัดลอกลิงก์ตั้งรหัสผ่าน";

  return (
    <>
      <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setShow(true)} aria-label={title} title={title}>
        <i className="bi bi-link-45deg" />
      </button>
      <Modal show={show} onHide={close} centered>
        <Modal.Header closeButton={!pending}>
          <Modal.Title as="h5">ลิงก์ตั้งรหัสผ่านของ {username}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {link ? (
            <>
              <CopyField value={link.url} label={`ลิงก์ตั้งรหัสผ่านของ ${username}`} />
              <LinkNote hours={link.hours} />
            </>
          ) : (
            <>
              สร้างลิงก์ให้ {username} ตั้งรหัสผ่านเอง แล้วส่งให้ทางแชตหรือส่งให้ด้วยตนเอง
              <div className="small text-secondary mt-2">รหัสผ่านเดิมยังใช้ได้จนกว่าจะตั้งใหม่ · ลิงก์เก่าของบัญชีนี้จะใช้ไม่ได้</div>
            </>
          )}
        </Modal.Body>
        <Modal.Footer>
          <button type="button" className="btn btn-light" onClick={close} disabled={pending}>
            {link ? "ปิด" : "ยกเลิก"}
          </button>
          {!link && (
            <button type="button" className="btn btn-primary" onClick={create} disabled={pending}>
              {pending && <span className="spinner-border spinner-border-sm me-2" aria-hidden />}
              สร้างลิงก์
            </button>
          )}
        </Modal.Footer>
      </Modal>
    </>
  );
}
