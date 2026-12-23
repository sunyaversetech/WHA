import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { OWNER_ADMIN, requireMember } from "@/server/lib/mobileBusinessAuth";
import { REPORT_RANGES, REPORT_TABS, buildReport, type ReportRange, type ReportTab } from "@/server/lib/reports";

type Props = { params: Promise<{ id: string }> };

/** GET ?tab=Overview|Sales|Bookings|Team|Deals|Reviews|Page&range=today|7d|30d|year. Owners and admins. */
export async function GET(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id } = await params;
    const access = await requireMember(req, id, { roles: OWNER_ADMIN, allowBlocked: true });
    if (!access.ok) return access.response;
    const url = new URL(req.url);
    const tab = (url.searchParams.get("tab") ?? "Overview") as ReportTab;
    const range = (url.searchParams.get("range") ?? "7d") as ReportRange;
    if (!REPORT_TABS.includes(tab)) return mobileError(`tab must be one of ${REPORT_TABS.join(", ")}`, 400, { field: "tab" }, "VALIDATION_ERROR");
    if (!REPORT_RANGES.includes(range)) return mobileError(`range must be one of ${REPORT_RANGES.join(", ")}`, 400, { field: "range" }, "VALIDATION_ERROR");
    return mobileOk(await buildReport(access.business, tab, range));
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
