import { NextResponse } from "next/server";
import { proxy, requireSession } from "@/lib/backend";

export const runtime = "nodejs";
export const maxDuration = 60; // seconds; allows a sleeping Hugging Face Space to wake up

export async function POST(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart/form-data" }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Please upload an image." }, { status: 400 });
  }

  const out = new FormData();
  out.append("file", file, file.name);
  const template = form.get("template");
  if (template instanceof File && template.size > 0) {
    out.append("template", template, template.name);
  }

  return proxy("/predict", { method: "POST", body: out });
}
