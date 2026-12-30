import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import { uploadToS3 } from "@/server/lib/function";

export async function POST(req: NextRequest) {
  try {
    await connectToDb();

    const formData = await req.formData();

    // ── Common fields ─────────────────────────────────────────────────────────
    const name = (formData.get("name") as string)?.trim();
    const email = (formData.get("email") as string)?.trim().toLowerCase();
    const password = formData.get("password") as string;
    const category = (formData.get("category") as string) || "user";
    const accpetalltermsandcondition =
      formData.get("accpetalltermsandcondition") === "true";

    // A business is no longer its own login. A person signs up first, then
    // adds a business from their account (POST /api/auth/business/signup).
    if (category === "business") {
      return NextResponse.json(
        {
          message: "Create a personal account first, then add your business from your account.",
          code: "ACCOUNT_REQUIRED",
        },
        { status: 400 },
      );
    }

    // ── Basic validation ──────────────────────────────────────────────────────
    if (!name || !email || !password) {
      return NextResponse.json(
        { message: "Name, email and password are required" },
        { status: 400 },
      );
    }

    // ── Duplicate email check ─────────────────────────────────────────────────
    const existingEmail = await User.findOne({ email });
    if (existingEmail) {
      return NextResponse.json(
        { message: "An account with this email already exists" },
        { status: 400 },
      );
    }

    // ── Password hash ─────────────────────────────────────────────────────────
    const hashedPassword = await bcrypt.hash(password, 12);

    // ── Cover image upload ────────────────────────────────────────────────────
    const coverFile = formData.get("image") as File | null;
    let imageUrl = "";
    if (coverFile && coverFile.size > 0) {
      const buffer = Buffer.from(await coverFile.arrayBuffer());
      const result = await uploadToS3(buffer, coverFile.name, coverFile.type);
      imageUrl = result?.Location ?? "";
    }

    // ── Regular user signup ───────────────────────────────────────────────────
    const newUser = await User.create({
      name,
      email,
      password: hashedPassword,
      category: "user",
      image: imageUrl || undefined,
      accpetalltermsandcondition,
      provider: "credentials",
    });

    return NextResponse.json(
      {
        message: "Account created successfully",
        success: true,
        userId: newUser._id,
      },
      { status: 201 },
    );
  } catch (error: any) {
    console.error("SIGNUP_ERROR:", error);
    return NextResponse.json(
      { message: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}
