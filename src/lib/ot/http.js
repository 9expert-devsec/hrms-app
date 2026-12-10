import "server-only";
import { NextResponse } from "next/server";
import { OtError } from "./records";

/** OtError → its status and Thai message; anything else → 500 (logged). */
export function otErrorResponse(e, where) {
  if (e instanceof OtError) return NextResponse.json({ ok: false, message: e.message }, { status: e.status });
  console.error(`${where} error:`, e);
  return NextResponse.json({ ok: false, message: "เกิดข้อผิดพลาด" }, { status: 500 });
}
