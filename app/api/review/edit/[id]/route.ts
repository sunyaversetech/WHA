import { connectToDb } from "@/lib/db";
import { Review } from "@/server/models/Review.model";
import { refreshBusinessRating } from "@/server/lib/businessRating";
import { getAuthUserDetailed, bearerRejectionResponse } from "@/server/lib/getAuthUser";
import { NextRequest, NextResponse } from "next/server";
import { reviewSchema } from "../../route";
import z from "zod";
import Notification from "@/server/models/Notification.model";
import { resolveBusinessBySlugOrId } from "@/lib/resolve-business";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(req: NextRequest, { params }: RouteContext) {
  try {
    await connectToDb();
    const authResult = await getAuthUserDetailed(req);

    if (!authResult.user) {
      if (authResult.viaBearer) return bearerRejectionResponse(authResult.reason);
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const authUser = authResult.user;

    const { id: reviewId } = await params;
    const userId = authUser.id;
    const body = await req.json();

    const validatedData = reviewSchema.partial().parse(body);

    const review = await Review.findById(reviewId);

    if (!review) {
      return NextResponse.json({ error: "Review not found" }, { status: 404 });
    }

    if (review.user.toString() !== userId) {
      return NextResponse.json(
        { error: "You can only edit your own reviews" },
        { status: 403 },
      );
    }

    const updatedReview = await Review.findByIdAndUpdate(
      reviewId,
      { $set: validatedData },
      { new: true, runValidators: true },
    );

    await refreshBusinessRating(review.business_id);

    const business = await resolveBusinessBySlugOrId(review.business_id);
    if (business && updatedReview) {
      await Notification.create({
        business_id: business._id.toString(),
        type: "review",
        title: "Review updated",
        body: `${updatedReview.rating}-star review was updated: "${updatedReview.comment.slice(0, 80)}"`,
        related_id: updatedReview._id,
      });
    }

    return NextResponse.json({
      message: "Review updated successfully",
      data: updatedReview,
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
