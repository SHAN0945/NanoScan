import { NextResponse } from "next/server";
import { proxy, requireSession } from "@/lib/backend";

export const maxDuration = 60; // seconds; allows a sleeping Hugging Face Space to wake up

const ID_RE = /^[a-z0-9_-]{1,32}$/i;

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireSession();
  if (denied) return denied;

  const { id } = await params;
  if (!ID_RE.test(id)) return NextResponse.json({ error: "Invalid sample id" }, { status: 400 });
  return proxy(`/samples/${id}/predict`, { method: "POST" });
}
