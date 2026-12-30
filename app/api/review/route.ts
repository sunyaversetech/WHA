import { connectToDb } from "@/lib/db";
import { Review } from "@/server/models/Review.model";
import Booking from "@/server/models/Booking.model";
import { awardReviewPoints } from "@/server/lib/points";
import { refreshBusinessRating } from "@/server/lib/businessRating";
import { NextRequest, NextResponse } from "next/server";

import * as z from "zod";
import { getAuthUserDetailed, bearerRejectionResponse } from "@/server/lib/getAuthUser";

import "@/server/models/Auth.model";
import mongoose from "mongoose";
import Notification from "@/server/models/Notification.model";
import { resolveBusinessBySlugOrId } from "@/lib/resolve-business";
import { PUBLIC_USER_SUMMARY_FIELDS } from "@/server/lib/publicUserFields";
import { REVIEWS_CLOSED_MESSAGE, reviewsOpen } from "@/server/lib/featureSwitches";

export const reviewSchema = z.object({
  business_id: z.string().min(1, "Business ID is required"),
  rating: z
    .number()
    .int()
    .min(1, "Minimum 1 star required")
    .max(5, "Maximum 5 stars allowed"),
  comment: z
    .string()
    .min(10, "Comment must be at least 10 characters long")
    .max(500, "Comment is too long (max 500 characters)"),
});

export type ReviewFormValues = z.infer<typeof reviewSchema>;

export async function POST(req: NextRequest) {
  try {
    await connectToDb();

    const authResult = await getAuthUserDetailed(req);
    if (!authResult.user) {
      if (authResult.viaBearer) return bearerRejectionResponse(authResult.reason);
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const authUser = authResult.user;

    // Platform settings → "New reviews" (admin console).
    if (!(await reviewsOpen())) {
      return NextResponse.json({ error: REVIEWS_CLOSED_MESSAGE, message: REVIEWS_CLOSED_MESSAGE, code: "REVIEWS_CLOSED" }, { status: 403 });
    }

    const userId = authUser.id;

    const body = await req.json();
    const parsed = reviewSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          message: "Invalid review data",
          error: parsed.error.flatten().fieldErrors,
        },
        { status: 400 },
      );
    }
    const { business_id, rating, comment } = parsed.data;
    const searchRegex = business_id.split("").join("\\s*");

    const existingReview = await Review.findOne({
      business_id: searchRegex,
      user: new mongoose.Types.ObjectId(userId),
    });

    if (existingReview) {
      return NextResponse.json(
        { message: "You have already reviewed this business." },
        { status: 409 },
      );
    }

    // business_id from the client may be a slug or a raw id (either is
    // accepted elsewhere on the site) — resolve it once up front so the
    // eligibility check below and the notification further down are both
    // matching against the business's real _id, not whatever string shape
    // happened to be submitted.
    const business = await resolveBusinessBySlugOrId(business_id);
    if (!business) {
      return NextResponse.json(
        { message: "Business not found" },
        { status: 404 },
      );
    }

    // Reviews are only for people who've actually used the business —
    // require at least one completed booking with them.
    const hasCompletedBooking = await Booking.exists({
      user_id: userId,
      business_id: business._id.toString(),
      status: "completed",
    });
    if (!hasCompletedBooking) {
      return NextResponse.json(
        {
          message:
            "You can only review a business after completing a booking with them.",
        },
        { status: 403 },
      );
    }

    const newReview = await Review.create({
      business_id: business_id,
      user: userId,
      rating,
      comment,
    });

    await Notification.create({
      business_id: business._id.toString(),
      type: "review",
      title: "New review",
      body: `${rating}-star review: "${comment.slice(0, 80)}"`,
      related_id: newReview._id,
    });

    await refreshBusinessRating(business._id.toString());

    // 50 points for a first review of a place they've been to (app rewards).
    const points_awarded = await awardReviewPoints(String(userId), business._id.toString(), business.business_name);

    return NextResponse.json(
      {
        message: "Review submitted successfully",
        data: newReview,
        points_awarded,
      },
      { status: 201 },
    );
  } catch (error: any) {
    if (error.code === 11000) {
      return NextResponse.json(
        { message: "You have already reviewed this business." },
        { status: 409 },
      );
    }

    console.error("Review API Error:", error);
    return NextResponse.json(
      { message: "Internal Server Error", error: error.message },
      { status: 500 },
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    await connectToDb();

    const { searchParams } = new URL(req.url);
    const rawBusinessId = searchParams.get("business_id") || "";

    const businessId = rawBusinessId.replace(/\?+$/, "").trim();
    if (!businessId) {
      return NextResponse.json(
        { message: "business_id is required" },
        { status: 400 },
      );
    }

    const reviews = await Review.find({ business_id: businessId, hidden: { $ne: true } })
      .populate("user", PUBLIC_USER_SUMMARY_FIELDS)
      .sort({ created_at: -1 });

    return NextResponse.json({
      message: "Success",
      count: reviews.length,
      data: reviews,
    });
  } catch (error: any) {
    console.error("Review API Error:", error);
    return NextResponse.json(
      { message: "Internal Server Error", error: error.message },
      { status: 500 },
    );
  }
}
