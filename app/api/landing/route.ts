import { connectToDb } from "@/lib/db";
import Business from "@/server/models/Business.model";
import { withPublicVisibility } from "@/server/lib/businessSetup";
import { Deal } from "@/server/models/DealSchema.model";
import Event from "@/server/models/Event.model";
import { Review } from "@/server/models/Review.model";
import { NextRequest, NextResponse } from "next/server";
import {
  PUBLIC_BUSINESS_FIELDS,
  PUBLIC_ORGANIZER_FIELDS,
} from "@/server/lib/publicUserFields";

function escapeRegex(text: string) {
  return text.replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&");
}

export async function GET(request: NextRequest) {
  try {
    await connectToDb();
    const today = new Date();
    const todayISO = today.toISOString();
    const todayDAte = new Date().toISOString().split("T")[0];

    const { searchParams } = new URL(request.url);
    const cityParam = searchParams.get("city") || "";
    const query: any = { category: "business" };

    const city = cityParam.replace(/\?+$/, "").trim();

    if (city) {
      const safeCity = escapeRegex(city);
      query.city = { $regex: safeCity, $options: "i" };
    }

    const business = await Business.find(withPublicVisibility(query))
      .select(PUBLIC_BUSINESS_FIELDS)
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();

    const businessIds = business.map((b) =>
      b.business_name?.toLowerCase().replace(/[^a-z0-9]/g, ""),
    );

    const reviews = await Review.find({
      business_id: { $in: businessIds },
      hidden: { $ne: true },
    })
      .sort({ createdAt: -1 })
      .lean();

    const reviewsBySlug = new Map<string, typeof reviews>();
    for (const review of reviews) {
      const slug = review.business_id as string;
      if (!reviewsBySlug.has(slug)) reviewsBySlug.set(slug, []);
      reviewsBySlug.get(slug)!.push(review);
    }

    const businessesWithReviews = business.map((business: any) => {
      const slug = business.business_name
        ?.toLowerCase()
        .replace(/[^a-z0-9]/g, "");
      return { ...business, reviews: reviewsBySlug.get(slug) ?? [] };
    });
    // const businessesWithReviews = business.map((business) => {
    //   const businessIdStr = business._id?.toString();
    //   return {
    //     ...business,
    //     reviews: reviews.filter((review) => {
    //       const reviewBusinessIdStr = review.business_id?.toString();
    //       return reviewBusinessIdStr === businessIdStr;
    //     }),
    //   };
    // });
    const upcomingevents = await Event.find({
      "dateRange.from": { $gte: todayDAte },
    })
      .populate("user", PUBLIC_ORGANIZER_FIELDS)
      .sort({ "dateRange.from": 1 })
      .limit(5)
      .lean();

    const deals = await Deal.find({ valid_till: { $gte: todayISO } })
      .populate("user", PUBLIC_ORGANIZER_FIELDS)
      .sort({ valid_till: 1 })
      .limit(10);

    const sponserBusiness = business.filter(
      (business) => business.isSponsor === true,
    );
    const sponserEvent = upcomingevents.filter(
      (event) => event.isSponsor === true,
    );

    return NextResponse.json(
      {
        data: {
          upcomingevents,
          deals,
          business: businessesWithReviews,
          sponser: [...sponserEvent, ...sponserBusiness],
        },
        message: "Businesses retrieved successfully",
      },
      { status: 200 },
    );
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
