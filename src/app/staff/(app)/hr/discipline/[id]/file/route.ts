import { NextResponse } from "next/server";
import { getReadySession } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { can } from "@/lib/perms";
import { signedUrl } from "@/lib/storage";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const answer = (text: string, status: number) => new NextResponse(text, { status, headers: { "Cache-Control": "no-store" } });

// Opens the signed copy of one disciplinary record. The record is read as the user, so the database decides
// who may see it (HR and the boss; never the person's own record). The link to the file works for 60 seconds.
export async function GET(_req: Request, ctx: RouteContext<"/staff/hr/discipline/[id]/file">) {
  const { id } = await ctx.params;
  const s = await getReadySession();
  if (!s || s.area !== "internal") return answer("Please log in.", 401);
  if (!can(s.perms, "hr") || !UUID.test(id)) return answer("Not allowed.", 403);
  const path = await asUser(s, async (tx) => {
    const [r] = await tx`select signed_copy_path from app.hr_discipline where id = ${id} and deleted_at is null`;
    return (r?.signed_copy_path as string | null) ?? null;
  });
  if (!path) return answer("No signed copy for this record.", 404);
  const url = await signedUrl(path, 60);
  if (!url) return answer("The file could not be opened. Please upload the signed copy again.", 404);
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "no-store" } });
}
