import { NextResponse } from "next/server";
import { BACKEND_URL } from "@/lib/backend";

/** Liveness of the web app plus reachability of the inference service. */
export async function GET() {
  let backend = "down";
  try {
    const res = await fetch(`${BACKEND_URL}/health`, { cache: "no-store", signal: AbortSignal.timeout(3000) });
    backend = res.ok ? "ok" : `http_${res.status}`;
  } catch {
    /* unreachable */
  }
  return NextResponse.json({ status: "ok", backend });
}
