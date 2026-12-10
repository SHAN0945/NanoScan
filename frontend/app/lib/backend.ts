import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";

/** URL of the FastAPI inference service (the Hugging Face Space in production). */
export const BACKEND_URL = (process.env.BACKEND_URL || "http://localhost:7860").replace(/\/$/, "");

const TIMEOUT_MS = 60_000;

export async function requireSession() {
  const session = await getServerSession(authOptions);
  return session ? null : NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

/** Forward a request to the backend and relay its response (JSON errors normalised to {error}). */
export async function proxy(path: string, init: RequestInit = {}): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${BACKEND_URL}${path}`, {
      ...init,
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    const timeout = e instanceof Error && e.name === "TimeoutError";
    return NextResponse.json(
      { error: timeout ? "Inference timed out" : "Inference service unreachable" },
      { status: timeout ? 504 : 502 }
    );
  }

  const type = res.headers.get("content-type") || "";
  if (type.includes("application/json")) {
    const body = await res.json();
    if (!res.ok) {
      const msg = typeof body?.detail === "string" ? body.detail : body?.error || `Backend error (${res.status})`;
      return NextResponse.json({ error: msg }, { status: res.status });
    }
    return NextResponse.json(body, { status: res.status });
  }
  return new Response(res.body, {
    status: res.status,
    headers: { "content-type": type, "cache-control": res.headers.get("cache-control") || "no-store" },
  });
}
