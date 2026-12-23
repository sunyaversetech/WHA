import { NextRequest } from "next/server";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import { EmployeeTimeOff } from "@/server/models/EmployeeTimeOff.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { OWNER_ADMIN, requireMember } from "@/server/lib/mobileBusinessAuth";

type Props = { params: Promise<{ id: string; blockId: string }> };

/** Remove a block (every team member in it). Owners and admins. */
export async function DELETE(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id, blockId } = await params;
    const access = await requireMember(req, id, { roles: OWNER_ADMIN });
    if (!access.ok) return access.response;
    const businessId = String(access.business._id);
    const which = mongoose.isValidObjectId(blockId) ? { $or: [{ block_group: blockId }, { _id: blockId }] } : { block_group: blockId };
    const res = await EmployeeTimeOff.deleteMany({ business_id: businessId, type: "Blocked", ...which });
    if (!res.deletedCount) return mobileError("Block not found", 404, null, "BLOCK_NOT_FOUND");
    return mobileOk({ removed: true });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
