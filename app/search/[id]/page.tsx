import { permanentRedirect } from "next/navigation";
import { connectToDb } from "@/lib/db";
import { resolveBusinessBySlugOrId } from "@/lib/resolve-business";

type Props = { params: Promise<{ id: string }> };

// This route duplicated /businesses/[id] (same component, same content) —
// now just a 308 to the canonical URL instead of indexable duplicate
// content. Falls back to the requested id (not notFound()) when the
// business genuinely doesn't exist, since /businesses/[id] already handles
// that case properly (including its own notFound()).
export default async function Page({ params }: Props) {
  const { id } = await params;

  let business;
  try {
    await connectToDb();
    business = await resolveBusinessBySlugOrId(id);
  } catch {
    business = undefined;
  }

  permanentRedirect(`/businesses/${business?.slug || id}`);
}
