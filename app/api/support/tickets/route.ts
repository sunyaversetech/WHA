import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import logger from "@/lib/logger";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { getAuthUserDetailed } from "@/server/lib/getAuthUser";
import { resolveActingBusiness } from "@/server/lib/businessAccess";
import { notifyAdmins } from "@/server/lib/adminNotify";
import {
  allowGuestEmail,
  allowNewTicket,
  cleanEmail,
  createTicket,
  displayName,
  parseGuestName,
  parseNewTicket,
  readJsonObject,
  sendTicketReceivedEmail,
  underDailyCap,
} from "@/server/lib/support";

// Open a support ticket. Works signed in (website cookie or app bearer token)
// and signed out.
//
// POST {
//   subject (3-140), category ("booking"|"payment"|"account"|"business_listing"|"other"),
//   message (2-4000),
//   related?: { type: "booking"|"ticket_order"|"business"|"event", id }   signed in only
//   business_id?   signed in with a bearer token: the business you are writing for
//   name, email    signed out only (ignored when signed in)
// }
// 201 { data: { ticket: { id, number } }, error: null, meta: null }
//   id is null for someone who is not signed in.
//
// The answer is the same whether or not the email belongs to an account, and a
// signed-out request is never attached to an account.

const TOO_MANY = "You've sent a lot of requests. Please try again later.";

export async function POST(req: NextRequest) {
  try {
    const body = await readJsonObject(req);
    if (!body) return mobileError("We couldn't read that. Check the form and try again.", 400, null, "VALIDATION_ERROR");

    // A field people never see or fill in. Only a script does.
    if (typeof body.website === "string" && body.website.trim() !== "") {
      return mobileError("We couldn't send that. Please try again.", 400, null, "VALIDATION_ERROR");
    }

    const fields = parseNewTicket(body);
    if (!fields.ok) return mobileError(fields.error.message, 400, { field: fields.error.field }, "VALIDATION_ERROR");

    await connectToDb();
    const auth = await getAuthUserDetailed(req);
    // An app token that has expired: say so, so the app can refresh it. With no
    // sign-in at all (or a blocked account) the person writes as a guest.
    if (!auth.user && auth.viaBearer && auth.reason === "TOKEN_INVALID") {
      return mobileError("Unauthorized", 401, null, auth.reason);
    }
    const person = auth.user;

    let name: string;
    let email: string;
    let who: "customer" | "business" = "customer";
    let businessId: string | null = null;

    if (person) {
      const own = cleanEmail(person.email);
      if (!own) return mobileError("Your account has no email address we can reply to", 400, null, "VALIDATION_ERROR");
      email = own;
      name = displayName(person) || "WHA member";

      const asked = auth.viaBearer ? body.business_id : auth.sessionBusinessId;
      if (asked != null && asked !== "") {
        if (typeof asked !== "string") return mobileError("business_id must be a business id", 400, { field: "business_id" }, "VALIDATION_ERROR");
        const acting = await resolveActingBusiness(
          { id: person.id, category: person.category, active_business_id: person.active_business_id ?? null },
          asked,
        );
        if (acting.ok) {
          who = "business";
          businessId = String(acting.business._id);
        } else if (auth.viaBearer) {
          return mobileError("You are not a member of this business", 403, { field: "business_id" }, "NOT_MEMBER");
        }
        // On the website a stale business session just writes as the person.
      }
    } else {
      const guestName = parseGuestName(body.name);
      if (!guestName) return mobileError("Add your name", 400, { field: "name" }, "VALIDATION_ERROR");
      const guestEmail = cleanEmail(body.email);
      if (!guestEmail) return mobileError("Add a valid email address", 400, { field: "email" }, "VALIDATION_ERROR");
      name = guestName;
      email = guestEmail;
    }

    const userId = person?.id ?? null;
    if (!(await allowNewTicket(req, userId))) return mobileError(TOO_MANY, 429, null, "RATE_LIMITED");
    if (!userId && !(await allowGuestEmail(email))) return mobileError(TOO_MANY, 429, null, "RATE_LIMITED");
    if (!(await underDailyCap({ userId, email }))) return mobileError(TOO_MANY, 429, null, "RATE_LIMITED");

    const ticket = await createTicket({
      ...fields.value,
      // What a signed-out person says it is about can't be checked, so it isn't kept.
      related: person ? fields.value.related : null,
      user_id: userId,
      name,
      email,
      who,
      business_id: businessId,
    });
    const id = String(ticket._id);

    // Neither of these can fail the request: both log and carry on.
    await notifyAdmins({
      kind: "support_ticket",
      title: `New support ticket ${ticket.number}`,
      body: `${name}: ${fields.value.subject}`,
      business_id: businessId,
      href: `/super-admin/support?ticket=${id}`,
      dedupe_key: `support_ticket:${id}`,
    });
    await sendTicketReceivedEmail({ number: ticket.number, email, user_id: userId });

    return mobileOk({ ticket: { id: person ? id : null, number: ticket.number as string } }, null, 201);
  } catch (err) {
    logger.error({ err }, "Could not open a support ticket");
    return mobileError("Something went wrong. Please try again.", 500);
  }
}
