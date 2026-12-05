import { NextResponse, type NextRequest } from "next/server";
import { ACTIVE_GROUP_COOKIE, safeGroupNext } from "@/lib/workflow";

// The user confirmed switching group on the picker (/groups?switch=…):
// make that group active, then continue to the screen they were opening.
// `next` is limited to that group's own pages. Workflow pages still check
// membership themselves (lib/group-context-server.ts).
export async function GET(request: NextRequest) {
  const groupId = request.nextUrl.searchParams.get("group");
  if (!groupId) return NextResponse.redirect(new URL("/groups", request.url));
  const next = safeGroupNext(groupId, request.nextUrl.searchParams.get("next"));
  const res = NextResponse.redirect(new URL(next, request.url));
  res.cookies.set(ACTIVE_GROUP_COOKIE, groupId, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 30 });
  return res;
}
