import { NextRequest, NextResponse } from "next/server";
import { getAuthUserDetailed } from "@/server/lib/getAuthUser";
import { listPersonBusinesses } from "@/server/lib/businessViews";
import { businessAllowance } from "@/server/lib/businessPlan";

/**
 * The signed-in person's businesses and how many more they may add, for the
 * website's "My businesses" page. `acting_business_id` is the business the
 * current session is acting for (business mode), or null.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await getAuthUserDetailed(req);
    if (!auth.user) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    const person = auth.user;
    if (person.category === "super-admin") {
      return NextResponse.json({ message: "Admin accounts cannot own businesses" }, { status: 403 });
    }
    const [businesses, allowance] = await Promise.all([listPersonBusinesses(person), businessAllowance(person)]);
    return NextResponse.json({
      businesses,
      allowance,
      acting_business_id: auth.sessionBusinessId,
      // A legacy business account is its business: it has no personal side.
      has_personal_account: person.category === "user",
    });
  } catch (error: any) {
    return NextResponse.json({ message: error.message || "Internal Server Error" }, { status: 500 });
  }
}
