"use client";
/* eslint-disable @next/next/no-img-element -- images are already resized server-side by sharp */

import { useState } from "react";
import Modal from "react-bootstrap/Modal";
import { fileUrl } from "@/lib/storage-url";

/** Large photo with click-to-zoom lightbox; category avatar when no photo. */
export function AssetPhoto({
  imageFileName,
  icon,
  color,
  alt,
}: {
  imageFileName: string | null;
  icon: string;
  color: string;
  alt: string;
}) {
  const [open, setOpen] = useState(false);
  const src = fileUrl(imageFileName);
  if (!src)
    return (
      <div className="asset-hero-avatar" style={{ background: `${color}1a` }} aria-label="ไม่มีรูปภาพ">
        {icon}
      </div>
    );
  return (
    <>
      <img src={src} alt={alt} className="asset-hero-img shadow-sm" onClick={() => setOpen(true)} />
      <div className="small text-secondary mt-1 no-print">
        <i className="bi bi-zoom-in me-1" />
        คลิกที่รูปเพื่อขยาย
      </div>
      <Modal show={open} onHide={() => setOpen(false)} size="xl" centered>
        <Modal.Header closeButton>
          <Modal.Title as="h6">{alt}</Modal.Title>
        </Modal.Header>
        <Modal.Body className="text-center bg-dark p-2">
          <img src={src} alt={alt} style={{ maxWidth: "100%", maxHeight: "80vh", objectFit: "contain" }} />
        </Modal.Body>
      </Modal>
    </>
  );
}
