import { proxy, requireSession } from "@/lib/backend";

export async function GET() {
  const denied = await requireSession();
  if (denied) return denied;
  return proxy("/samples");
}
