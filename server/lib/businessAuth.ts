import { NextResponse } from "next/server";
import type { AuthUser } from "./authUser";
import { bearerRejectionResponse, getAuthUserDetailed } from "./getAuthUser";
import { resolveActingBusiness, toBusinessActingUser } from "./businessAccess";
import type { MemberRole } from "@/server/models/BusinessMember.model";

// Business-dashboard routes: one identity check for both the web session cookie and
// the mobile app's bearer token (via getAuthUserDetailed — bearer first, then the
// NextAuth session; both re-read the person and reject blocked/deleted accounts),
// then the business the request acts for, checked through BusinessMember.
//
// Which business:
// - mobile (bearer): the `X-Business-Id` header, else the person's active business
// - web: the business of the session (the website has no switcher; a business-mode
//   session's `session.user.id` is the business)
//
// `auth.user` keeps the shape every business route was written against: the
// business acting as the signed-in user, so `auth.user.id` is the business id.
// `auth.person` is the real person and `auth.business` the Business record.
//
// Web (cookie / no credentials) rejections keep each route's own pre-existing body
// and status, passed in as `webUnauthorized` / `webNotBusiness`. Only the bearer
// path gets the coded `{ [messageKey]: { message, code } }` shape.

type MessageKey = "error" | "message";

export const BUSINESS_HEADER = "x-business-id";
export const NOT_BUSINESS_MESSAGE = "This is only available to business accounts.";
export const NOT_MEMBER_MESSAGE = "You don't have access to this business.";
export const ROLE_NOT_ALLOWED_MESSAGE = "Your role in this business can't do this.";

export type BusinessAuthResult =
  | {
      user: AuthUser;
      person: AuthUser;
      /** null only for a super-admin let through by `allowSuperAdmin`. */
      business: any | null;
      role: MemberRole | null;
      viaBearer: boolean;
      response?: undefined;
    }
  | {
      user: null;
      person?: undefined;
      business?: undefined;
      role?: undefined;
      viaBearer: boolean;
      response: NextResponse;
    };

export interface BusinessAuthOptions {
  /** Top-level key the route already uses for error strings. Default "error". */
  messageKey?: MessageKey;
  /** The route's existing web 401 body. Default `{ [messageKey]: "Unauthorized" }`. */
  webUnauthorized?: Record<string, unknown>;
  /**
   * Body + status for a signed-in non-business account on the web path. Routes that
   * already checked the category keep their old response here (they returned it
   * together with the unauthenticated case). Default 403 `{ [messageKey]: "Forbidden" }`.
   */
  webNotBusiness?: { body: Record<string, unknown>; status: number };
  /** Let super-admin through — only where the web already allows super-admin. */
  allowSuperAdmin?: boolean;
  /** Member roles allowed. Default owner and admin. */
  roles?: MemberRole[];
}

export async function requireBusinessUser(
  req: Request,
  options: BusinessAuthOptions = {},
): Promise<BusinessAuthResult> {
  const key = options.messageKey ?? "error";
  const auth = await getAuthUserDetailed(req);
  const { viaBearer } = auth;

  const webUnauthorized = () =>
    NextResponse.json(options.webUnauthorized ?? { [key]: "Unauthorized" }, { status: 401 });
  const refuse = (code: string, message: string): BusinessAuthResult => ({
    user: null,
    viaBearer,
    response: viaBearer
      ? NextResponse.json({ [key]: { message, code } }, { status: 403 })
      : NextResponse.json(options.webNotBusiness?.body ?? { [key]: "Forbidden" }, {
          status: options.webNotBusiness?.status ?? 403,
        }),
  });

  if (!auth.user) {
    return {
      user: null,
      viaBearer,
      response: viaBearer ? bearerRejectionResponse(auth.reason, key) : webUnauthorized(),
    };
  }
  const person = auth.user;

  if (person.category === "super-admin") {
    if (options.allowSuperAdmin) {
      return { user: person, person, business: null, role: null, viaBearer };
    }
    return refuse("NOT_BUSINESS", NOT_BUSINESS_MESSAGE);
  }

  const requested = viaBearer ? req.headers.get(BUSINESS_HEADER) : auth.sessionBusinessId;
  // A personal web session never acts for a business.
  if (!viaBearer && !requested) return refuse("NOT_BUSINESS", NOT_BUSINESS_MESSAGE);

  const acting = await resolveActingBusiness(
    { id: person.id, category: person.category, active_business_id: person.active_business_id },
    requested,
  );
  if (!acting.ok) {
    return acting.code === "NOT_MEMBER"
      ? refuse("NOT_MEMBER", NOT_MEMBER_MESSAGE)
      : refuse("NOT_BUSINESS", NOT_BUSINESS_MESSAGE);
  }

  // A blocked business is treated like a blocked account, as it always was.
  if (acting.business.isblocked) {
    return {
      user: null,
      viaBearer,
      response: viaBearer ? bearerRejectionResponse("ACCOUNT_BLOCKED", key) : webUnauthorized(),
    };
  }

  const roles = options.roles ?? ["owner", "admin"];
  if (!roles.includes(acting.role)) return refuse("ROLE_NOT_ALLOWED", ROLE_NOT_ALLOWED_MESSAGE);

  return {
    user: toBusinessActingUser(person, acting.business),
    person,
    business: acting.business,
    role: acting.role,
    viaBearer,
  };
}
