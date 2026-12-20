import { NextRequest, NextResponse } from "next/server";
import { requireBusinessUser } from "@/server/lib/businessAuth";
import { connectToDb } from "@/lib/db";
import { Deal } from "@/server/models/DealSchema.model";
import { Redemption } from "@/server/models/CouponCodeRedemtion.model";

import { uploadToS3 } from "@/server/lib/function";
import { generateSlug } from "@/server/lib/slug";

export async function POST(req: NextRequest) {
  try {
    await connectToDb();

    const auth = await requireBusinessUser(req);
    if (!auth.user) return auth.response;

    const formData = await req.formData();

    const title = formData.get("title") as string;
    const valid_till = formData.get("valid_till") as string;
    const description = formData.get("description") as string;
    const terms_for_the_deal = formData.get("terms_for_the_deal") as string;
    const category = formData.get("category") as string;
    const max_redemptions = formData.get("max_redemptions") as string;
    // City is optional: without one the deal takes its business's city, so the
    // city filter on the deals page still finds it.
    const city =
      ((formData.get("city") as string | null) ?? "").trim() ||
      auth.business?.city ||
      auth.business?.city_name ||
      undefined;
    const file = formData.get("image") as File | null;
    const price = formData.get("price") as string;
    const discount_percentage = formData.get("discount_percentage") as string;

    if (
      !title ||
      !valid_till ||
      !description ||
      !terms_for_the_deal ||
      !category ||
      !file ||
      !price ||
      !discount_percentage
    ) {
      return NextResponse.json(
        { error: "Missing required fields or image" },
        { status: 400 },
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const uploadResult = await uploadToS3(buffer, file.name, file.type);

    const newDeal = await Deal.create({
      title,
      slug: generateSlug(title),
      valid_till: new Date(valid_till),
      category,
      discount_percentage,
      price,
      user: auth.user.id,
      description,
      terms_for_the_deal,
      max_redemptions: max_redemptions ? parseInt(max_redemptions) : undefined,
      city,
      image: uploadResult.Location,
    });

    return NextResponse.json(newDeal, { status: 201 });
  } catch (error: any) {
    console.error("Deal Creation Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function GET(req: Request) {
  try {
    await connectToDb();
    const auth = await requireBusinessUser(req);
    if (!auth.user) return auth.response;

    const deals = await Deal.find({ user: auth.user.id })
      .populate({
        path: "user",
        select: "-password -emailVerified -isblocked -updatedAt -verified -_id",
      })
      .sort({ createdAt: -1 })
      .lean();

    const dealsWithCounts = await Promise.all(
      deals.map(async (deal) => {
        const verifiedCount = await Redemption.countDocuments({
          deal: deal._id,
          status: "verified",
        });

        return {
          ...deal,
          verifiedRedemptions: verifiedCount,
        };
      }),
    );

    return NextResponse.json({ message: "", data: dealsWithCounts });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
