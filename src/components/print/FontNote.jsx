"use client";

import { useEffect, useState } from "react";
import { hasAngsana } from "./fit";

/**
 * The on-screen-only note shown when Angsana New is not installed (the forms
 * then render in the fallback font). Shared by the off-site and leave forms;
 * `.no-print` keeps it out of print, and @media print hides it too.
 */
export default function FontMissingNote() {
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    setMissing(!hasAngsana());
  }, []);
  if (!missing) return null;
  return (
    <p className="no-print pf-font-note" role="status">
      เครื่องนี้ไม่มีฟอนต์ Angsana New เอกสารจะแสดงด้วยฟอนต์สำรอง
    </p>
  );
}
