import { connectToDb } from "@/lib/db";
import { Review } from "@/server/models/Review.model";
import { deleteReview } from "@/server/lib/moderation";
import { getAuthUserDetailed, bearerRejectionResponse } from "@/server/lib/getAuthUser";
import { recordAudit } from "@/server/lib/audit";
import { NextRequest, NextResponse } from "next/server";

type RouteContext = {
  params: Promise<{ id: string }>;
};
export async function POST(req: NextRequest, { params }: RouteContext) {
  try {
    await connectToDb();

    const authResult = await getAuthUserDetailed(req);
    if (!authResult.user) {
      if (authResult.viaBearer) return bearerRejectionResponse(authResult.reason);
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const authUser = authResult.user;

    const { id: reviewId } = await params;
    const currentUserId = authUser.id;
    const review = await Review.findById(reviewId);

    if (!review) {
      return NextResponse.json({ error: "Review not found" }, { status: 404 });
    }

    if (
      review.user.toString() !== currentUserId &&
      authUser.category !== "super-admin"
    ) {
      return NextResponse.json(
        { error: "You are not authorized to delete this review" },
        { status: 403 },
      );
    }

    // Shared with the admin console's "Remove" (server/lib/moderation.ts).
    await deleteReview(review);
    // An admin removing someone else's review goes in the audit log.
    if (authUser.category === "super-admin" && review.user.toString() !== currentUserId) {
      await recordAudit(
        { adminId: authUser.id, name: authUser.name, email: authUser.email },
        {
          area: "content",
          action: "review.delete",
          target: { type: "review", id: String(review._id) },
          summary: "Deleted a customer review",
          details: {
            business_id: review.business_id ? String(review.business_id) : null,
            author_id: String(review.user),
          },
        },
      );
    }

    return NextResponse.json({ message: "Review deleted successfully" });
  } catch (error: any) {
    console.error("Delete Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
