import { NextResponse } from "next/server";
import { proxy, requireSession } from "@/lib/backend";

const ID_RE = /^[a-z0-9_-]{1,32}$/i;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string; kind: string }> }) {
  const denied = await requireSession();
  if (denied) return denied;

  const { id, kind } = await params;
  if (!ID_RE.test(id) || (kind !== "test" && kind !== "template")) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return proxy(`/samples/${id}/${kind}`);
}
