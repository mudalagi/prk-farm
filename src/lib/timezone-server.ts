import { cookies } from "next/headers";
import { TZ_COOKIE, resolveTimeZone } from "@/lib/timezone";

/** The viewer's IANA time zone from the `tz` cookie, or Asia/Kolkata. */
export async function getViewerTimeZone(): Promise<string> {
  try {
    return resolveTimeZone((await cookies()).get(TZ_COOKIE)?.value);
  } catch {
    // Outside a request (e.g. cron): no cookies.
    return resolveTimeZone(null);
  }
}
