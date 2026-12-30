import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import EmailVerification from "@/server/models/EmailVerification.model";
import bcrypt from "bcryptjs";
import { uploadToS3 } from "@/server/lib/function";

// Creates a personal account from the sign-up form (website and app). A
// business is never created here: a person signs up first and then adds a
// business from their account (see server/lib/businessCreate.ts).

export type CreateAccountResult =
  | { ok: true; userId: string; user: any }
  | { ok: false; status: number; message: string };

export async function createCredentialsAccount(
  category: "user",
  formData: FormData,
): Promise<CreateAccountResult> {
  await connectToDb();

  const name = (formData.get("name") as string)?.trim();
  const email = (formData.get("email") as string)?.trim().toLowerCase();
  const password = formData.get("password") as string;
  const accepted = formData.get("accpetalltermsandcondition") === "true";

  if (!name || !email || !password) {
    return {
      ok: false,
      status: 400,
      message: "Name, email and password are required",
    };
  }
  const exists = await User.findOne({ email, category: "user" });
  if (exists) {
    return {
      ok: false,
      status: 400,
      message: "An account with this email already exists",
    };
  }

  const verification = await EmailVerification.findOne({
    email,
    verified: true,
    expires_at: { $gt: new Date() },
  });
  if (!verification) {
    return {
      ok: false,
      status: 400,
      message: "Please verify your email address before signing up",
    };
  }

  const hashedPassword = await bcrypt.hash(password, 12);

  const coverFile = formData.get("image") as File | null;
  let imageUrl = "";
  if (coverFile && coverFile.size > 0) {
    const buf = Buffer.from(await coverFile.arrayBuffer());
    const res = await uploadToS3(buf, coverFile.name, coverFile.type);
    imageUrl = res?.Location ?? "";
  }

  // The mobile sign-up also sends first/last name and the marketing opt-in.
  const first_name = (formData.get("first_name") as string | null)?.trim() || undefined;
  const last_name = (formData.get("last_name") as string | null)?.trim() || undefined;
  const newUser: any = await User.create({
    name,
    first_name,
    last_name,
    email,
    password: hashedPassword,
    category: "user",
    image: imageUrl || undefined,
    accpetalltermsandcondition: accepted,
    marketing_opt_in: formData.get("marketing_opt_in") === "true",
    provider: "credentials",
    emailVerified: new Date(),
  });

  await EmailVerification.deleteOne({ email });

  return { ok: true, userId: newUser._id.toString(), user: newUser };
}
