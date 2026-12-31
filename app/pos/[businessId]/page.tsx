import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { StaffRegister } from "@/components/Dashboard/v2026/pos/StaffRegister";
import { connectToDb } from "@/lib/db";
import { withNext } from "@/lib/safe-next";
import { isObjectIdString, resolveActingBusiness } from "@/server/lib/businessAccess";
import User from "@/server/models/Auth.model";

export const metadata: Metadata = { title: "Register", robots: { index: false, follow: false } };

type Props = { params: Promise<{ businessId: string }> };

// A business's register for anyone on its team, staff included. It opens only
// the register: the dashboard stays with owners and admins. The POS API checks
// the person's membership and role again on every request.
export default async function StaffRegisterPage({ params }: Props) {
  const { businessId } = await params;
  if (!isObjectIdString(businessId)) notFound();
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect(withNext("/auth/user/login", `/pos/${businessId}`));

  await connectToDb();
  const person: any = await User.findById(session.user.person_id ?? session.user.id).select("category isblocked deletedAt").lean();
  if (!person || person.deletedAt || person.isblocked) notFound();
  const acting = await resolveActingBusiness({ id: String(person._id), category: person.category }, businessId);
  if (!acting.ok || acting.business.isblocked) notFound();

  return (
    <Suspense fallback={null}>
      <StaffRegister businessId={businessId} name={acting.business.business_name} />
    </Suspense>
  );
}
