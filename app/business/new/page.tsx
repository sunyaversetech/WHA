import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import type { Metadata } from "next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { connectToDb } from "@/lib/db";
import BusinessSignupPage from "@/components/Auth/BusinessSignupPage";
import { businessAllowance } from "@/server/lib/businessPlan";

export const metadata: Metadata = {
  title: "Add a business",
  description: "Add a business to your WHA account.",
  robots: { index: false, follow: false },
};

// Add a business to the signed-in person's account. Signed-out visitors are
// sent to create an account first; someone already at their plan's limit is
// sent to My businesses, which explains it.
export default async function AddBusinessPage() {
  const session = await getServerSession(authOptions);
  const user = session?.user;
  if (!user) redirect("/auth/business/signup");
  if (user.category === "super-admin") redirect("/super-admin");

  const personId = user.person_id ?? user.id;
  await connectToDb();
  // In a business session `category` is "business" for every owner; only an
  // old business account (person and business share one id) needs the
  // legacy check, and that is the case where the two ids are equal.
  const legacy = user.category === "business" && personId === user.id;
  const allowance = await businessAllowance({ id: personId, category: legacy ? "business" : "user" });
  if (!allowance.can_add) redirect("/dashboard/businesses?limit=1");

  return <BusinessSignupPage />;
}
