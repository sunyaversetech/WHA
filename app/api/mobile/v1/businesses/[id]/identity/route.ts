import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import IdentityVerification from "@/server/models/IdentityVerification.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { OWNER_ADMIN, requireMember } from "@/server/lib/mobileBusinessAuth";
import { computeChecklist, latestIdentity } from "@/server/lib/businessSetup";
import { getStripe, STRIPE_API_VERSION, stripeConfigured } from "@/server/lib/stripeClient";
import { identityView, refreshIdentity, stripeFailure, stripeReturnUrl } from "@/server/lib/businessStripe";
import { appReturnTarget, requestOrigin } from "@/server/lib/appLinks";

type Props = { params: Promise<{ id: string }> };

/** The latest owner ID check, brought up to date from Stripe while open. Owner or admin. */
export async function GET(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id } = await params;
    const access = await requireMember(req, id, { roles: OWNER_ADMIN, allowBlocked: true });
    if (!access.ok) return access.response;
    const identity = await refreshIdentity(await latestIdentity(id));
    return mobileOk({ verification: identityView(identity), checklist: computeChecklist(access.business, identity) });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

/**
 * Start the owner's ID check (owner only). Returns a Stripe Identity session:
 * open `session.url` in a browser, or give `session.id` and
 * `session.ephemeral_key_secret` to Stripe's native Identity SDK. A person whose
 * ID was already verified for another of their businesses is not asked again.
 */
export async function POST(req: NextRequest, { params }: Props) {
  let id = "";
  try {
    await connectToDb();
    id = (await params).id;
    const access = await requireMember(req, id, { roles: ["owner"] });
    if (!access.ok) return access.response;
    const { business, person } = access;
    // Optional { return_to }: where the app wants Stripe to send it back, or
    // "web" when the check was started from the website's setup page.
    const wanted = (await req.json().catch(() => null))?.return_to;
    const fromWeb = wanted === "web";
    const returnTo = fromWeb ? null : appReturnTarget(wanted);

    const latest = await refreshIdentity(await latestIdentity(id));
    if (latest?.status === "verified") {
      return mobileError("The owner's ID is already verified", 409, null, "ID_ALREADY_VERIFIED");
    }
    if (latest?.status === "processing") {
      return mobileError("The owner's ID is being checked", 409, null, "ID_PROCESSING");
    }

    const earlier = await IdentityVerification.findOne({ user_id: person.id, status: "verified" })
      .sort({ verified_at: -1 })
      .lean<any>();
    if (earlier) {
      const copy = await IdentityVerification.create({
        business_id: id,
        user_id: person.id,
        provider: earlier.provider,
        status: "verified",
        document_type: earlier.document_type ?? null,
        verified_at: earlier.verified_at ?? new Date(),
      });
      return mobileOk(
        {
          verification: identityView(copy.toObject()),
          session: null,
          reused: true,
          checklist: computeChecklist(business, copy),
        },
        null,
        201,
      );
    }

    if (!stripeConfigured()) {
      return mobileError("ID checks are not available right now", 503, null, "STRIPE_NOT_CONFIGURED");
    }
    const stripe = getStripe();
    // An unfinished earlier session is replaced, so only one is ever open.
    if (latest?.status === "requires_input" && latest.provider_session_id) {
      await stripe.identity.verificationSessions.cancel(latest.provider_session_id).catch(() => null);
      await IdentityVerification.updateOne({ _id: latest._id, status: "requires_input" }, { $set: { status: "canceled" } });
    }
    const session = await stripe.identity.verificationSessions.create({
      type: "document",
      options: { document: { allowed_types: ["driving_license", "passport", "id_card"] } },
      ...(person.email ? { provided_details: { email: person.email } } : {}),
      metadata: { business_id: id, user_id: person.id },
      return_url: fromWeb
        ? `${requestOrigin(req)}/dashboard/setup?id_check=done`
        : stripeReturnUrl("identity", id, "done", { origin: requestOrigin(req), to: returnTo }),
    });
    // Only Stripe's native Identity SDK needs this key, and only accounts with that
    // SDK switched on can make one. The app opens session.url, so carry on without it.
    const key = await stripe.ephemeralKeys
      .create({ verification_session: session.id }, { apiVersion: STRIPE_API_VERSION })
      .catch(() => null);
    const record = await IdentityVerification.create({
      business_id: id,
      user_id: person.id,
      provider: "stripe_identity",
      provider_session_id: session.id,
      status: session.status,
    });
    return mobileOk(
      {
        verification: identityView(record.toObject()),
        session: {
          id: session.id,
          url: session.url,
          client_secret: session.client_secret,
          ephemeral_key_secret: key?.secret ?? null,
        },
        reused: false,
        checklist: computeChecklist(business, record),
      },
      null,
      201,
    );
  } catch (error) {
    return stripeFailure(error, { business: id, route: "identity" });
  }
}
