# API Reference

**Base URL**: relative to the site origin — see `00-README.md`. All request/response
shapes below are transcribed from the actual route handlers and the `services/*.ts`
callers; fields not directly observed in a route body are marked `⚠️ inferred` (taken
from the client-side type in `services/*.ts` rather than confirmed server-side).

**Auth column key**: 🔒 = requires a NextAuth session (`getServerSession(authOptions)`
returns non-null) or the route 401s; — = no auth check found; 🔒role = session required
AND a specific `category` is checked server-side.

**Standard envelope**: most routes return
`ApiResponseType<T> = { status, message, error, data: T, pagination? }`
(`services/apitypes.ts:1-20`) but this is **not universal** — many routes (bookings,
tickets, deals-redeem, auth) return their own ad hoc `{ success, data/message/error }`
shape instead. There is **no single standard response envelope** across this API — see
the "Inconsistent conventions" item in `12-mobile-gap-report.md`.

---

## Shared TypeScript interfaces (data models)

```ts
// User / Auth — server/models/Auth.model.ts
interface User {
  _id: string;
  name?: string;
  category?: "user" | "business" | "super-admin";
  email: string; // unique, lowercased
  city?: string;
  longitude?: number;
  latitude?: number;
  geo?: { type: "Point"; coordinates: [number, number] }; // [lng, lat]
  city_name?: string;
  location?: string;
  community: string[];
  image?: string;
  venue_images: string[];
  portfolio_images: string[];
  accpetalltermsandcondition: boolean;
  emailVerified?: Date | null;
  provider: "credentials" | "google" | "guest";
  googleId?: string;
  business_name?: string;       // unique when present
  business_type?: "employee_based" | "item_based" | null;
  phone_number?: string;
  business_category?: string;
  is24_7: boolean;
  schedule?: Record<string, { open: boolean; slots: { from: string; to: string }[] }> | null;
  isblocked: boolean;
  abn_number?: string;
  seo_keywords: string[];       // max 10
  seo_description?: string;     // max 200 chars
  verified: boolean;
  isSponsor: boolean;
  createdAt: string; updatedAt: string;
}

// Event — server/models/Event.model.ts (fields per services/event.service.ts:9-86, cross-checked against route usage this session)
interface EventOption {
  _id?: string; name?: string; release_date?: string | null; close_date?: string | null;
  price?: number | null; capacity?: number | null; sold?: number | null; held?: number | null; // held = actively-reserved-but-unpaid count
}
interface EventPromoCode {
  _id?: string; code?: string; discount_percentage?: number | null; limit?: number | null;
  used?: number | null; applicable_options?: string[]; // option names this code discounts; empty = applies to all
}
interface Event {
  _id: string; title: string; description: string;
  dateRange?: { from: string; to: string };
  user: { _id: string; email: string; name: string; business_name: string; city: string; location: string; image: string }; // the organizing business
  location: string; location_tba?: boolean;
  event_rules?: string; refund_policy?: string; host_name?: string; support_details?: string;
  category_name: string; email: string; phone_number: string; website_link: string;
  price_category: "registration" | "paid" | "external"; // free-with-registration / paid ticketed / external ticket link
  registration_capacity?: number | null; registration_sold?: number | null;
  max_tickets_per_request?: number | null; // default 10
  show_remaining_tickets?: boolean;         // default true
  community_name: string; city: string; community: string;
  startTime: string; endTime: string; // "HH:mm"
  venue: string; category: string; image: string;
  latitude: number; longitude: number; isSponsor: boolean;
  geo?: { type: string; coordinates: [number, number] };
  distance?: number; // metres, only when a geo query is active
  ticket_link: string | null; // for price_category "external"
  options?: EventOption[]; promo_codes?: EventPromoCode[];
  slug?: string; archived?: boolean; createdAt?: string; updatedAt?: string;
}

// EventTicketPurchase — server/models/EventTicketPurchase.model.ts
interface EventTicketLineItem { optionId: string; optionName: string; quantity: number; unitPrice: number; uniqueKeys: string[]; }
interface EventTicketPurchase {
  _id: string; event: string | Event; user: string | User; business: string;
  items: EventTicketLineItem[]; uniqueKeys: string[]; verifiedKeys: string[];
  verifiedTimestamps: { key: string; verifiedAt: Date }[]; // per-ticket check-in time
  promoCode?: string; invoiceNumber: string;
  ticketTotal: number; serviceFee: number; surcharge: number; totalAmount: number;
  paymentIntentId: string; status: "pending" | "verified"; verifiedAt?: Date;
}

// Deal — server/models/DealSchema.model.ts (fields per services/deal.service.ts:9-26)
interface Deal {
  _id: string; title: string; current_redemptions: number; max_redemptions: number;
  discount_percentage: number; price: number; valid_till: string; deals_for: string;
  category?: string; city?: string; image?: string; description: string; user: User;
  terms_for_the_deal: string; deal_code: string; verifiedRedemptions: number;
}

// Service / Employee / Booking — server/models/{Service,Employee,Booking}.model.ts (per services/booking.service.ts:7-66)
interface Service {
  _id: string; business_id: string; name: string; description?: string; category: string;
  base_price: number; base_duration: number; // minutes
  service_type?: "employee_based" | "resource_based" | "group_session";
  require_employee_selection: boolean; assigned_employees: Employee[]; is_active: boolean;
  buffer_time?: number; availability_type?: "always" | "specific";
  max_concurrent_bookings?: number; allow_multiple_bookings?: boolean;
  max_bookings_per_slot?: number; is_one_time_booking?: boolean;
}
interface Employee {
  _id: string; business_id: string; full_name: string; email?: string; phone_number?: string;
  bio?: string; is_active: boolean; employee_photo?: string;
}
interface Booking {
  _id: string; business_id: string; user_id: string; service_id: Service | string;
  employee_id: Employee | string | null; start_time: string; end_time: string;
  duration: number; total_price: number; currency: string;
  payment_status: "unpaid" | "pending" | "paid" | "refunded" | "failed";
  status: "pending" | "confirmed" | "rescheduled" | "arrived" | "completed" | "cancelled" | "no_show" | "refunded";
  notes?: string; idempotency_key?: string | null; created_at: string; updated_at: string;
}
```

---

## Auth

See `05-auth-and-user.md` for full detail. Table form:

| Purpose | Method | Path | Auth | Request | Response |
|---|---|---|---|---|---|
| NextAuth handler (session, providers, callback) | GET/POST | `/api/auth/[...nextauth]` | varies | NextAuth internal | NextAuth internal — do not call directly from the app |
| Send pre-signup code | POST | `/api/auth/send-verification-code` | — | `{ email }` | `{ message, success }` |
| Verify pre-signup code | POST | `/api/auth/verify-signup-code` | — | `{ email, code }` | `{ message, success }` |
| User signup | POST | `/api/auth/user/signup` | — | `FormData{ name, email, password, accpetalltermsandcondition, image? }` | 201 `{ message, success, userId }` |
| Business signup | POST | `/api/auth/business/signup` | — | `FormData{ name, email, password, business_name, business_type?, business_category, phone_number?, city, location, is24_7, latitude?, longitude?, community(json), schedule(json), accpetalltermsandcondition, image?, venue_image_0..8? }` | 201 `{ message, success, userId }` |
| Forgot password (send code) | POST | `/api/reset-password` | — | `{ email }` | `{ message }` / 404 |
| Verify reset code | POST | `/api/auth/verify-code` | — | `{ email, code }` | `{ message }` |
| Set new password | POST | `/api/auth/update-password` | — | `{ email, code, password }` | `{ message }` |
| Send "verify my email" link | POST | `/api/send-email-verification` | — | `{ email }` | `{ success }` |
| Consume verify-email link | GET | `/api/verify-email?token=` | — | — | `{ message }` |

### Mobile Auth (`/api/mobile/v1/*`) — implemented, Phase 1 + Phase A

New, parallel bearer-token auth namespace — see `05-auth-and-user.md` and
`12-mobile-gap-report.md` for the design rationale. All routes below share one
response envelope: `{ data, error: {message,code?}|null, meta }`. `authOptions` /
`app/api/auth/[...nextauth]/route.ts` was never modified to build this — every route
either reuses extracted shared logic (`server/lib/accountCreation.ts`,
`server/lib/passwordReset.ts`, `server/lib/guestAuth.ts`) or, for Google sign-in, a
deliberate duplicate of the NextAuth callback's find-or-create block
(`server/lib/googleAuth.ts` — see that file's comment for why).

| Purpose | Method | Path | Auth | Request | Response (`data`) |
|---|---|---|---|---|---|
| Send sign-up code | POST | `/auth/email-code` | — (rate-limited: 10/10min/IP) | `{email}` | `{sent:true}`. Errors (`error.code`): `INVALID_EMAIL`, `EMAIL_TAKEN`. Same logic as the web `/api/auth/send-verification-code` (`server/lib/signupEmailCode.ts`). |
| Verify sign-up code | POST | `/auth/email-code/verify` | — (rate-limited: 10/10min/IP) | `{email,code}` | `{verified:true}`; the email may then register for 30 minutes. Errors: `CODE_REQUIRED`, `NO_CODE`, `CODE_EXPIRED`, `TOO_MANY_ATTEMPTS`, `CODE_INCORRECT`. |
| Login | POST | `/auth/login` | — | `{email,password,deviceId?,platform?}` (no `category`: one account per person; emails are unique, and a `category` sent by an older client is ignored) | `{accessToken,refreshToken,expiresIn,user,businesses}`. `businesses` is `BusinessSummary[]` (see below). |
| Register | POST | `/auth/register` | — (rate-limited: 10/10min/IP) | JSON (or `FormData` when sending a profile `image`): `{first_name,last_name,email,password,marketing_opt_in?,accept_terms?,deviceId?,platform?}` (`name` may be sent instead of first/last). The email must be verified first with `/auth/email-code` + `/auth/email-code/verify`. A person only: `category:"business"` is refused with `BUSINESS_SIGNUP_REMOVED` (businesses are added from inside the account, `POST /businesses`). | 201 `{accessToken,refreshToken,expiresIn,user,businesses:[]}`. Checks `MOBILE_JWT_SECRET` is configured *before* creating the account (500 config error, nothing created, if not). If the account is created but token issuance then fails for some other reason, still 201 — `{user,tokens:null}` with `meta:{message:"Account created, please log in"}` — the account is never deleted or treated as a failed registration once it exists; the client should fall back to `/auth/login`. |
| Refresh | POST | `/auth/refresh` | — | `{refreshToken,deviceId?,platform?}` | `{accessToken,refreshToken,expiresIn}` (rotated — see below). On rejection, returns the same `error.code` values as `/me` (see Error codes below) — `ACCOUNT_BLOCKED` (403), `ACCOUNT_NOT_FOUND` (401), or `TOKEN_INVALID` (401, dead/reused/malformed refresh token). |
| Logout | POST | `/auth/logout` | — | `{refreshToken}` | `{success:true}` |
| Forgot password | POST | `/auth/forgot-password` | — | `{email}` | `{message}` (reuses `/api/reset-password`'s logic) |
| Verify reset code | POST | `/auth/verify-reset-code` | — | `{email,code}` | `{message}` (new in Phase A — thin wrapper over the same `verifyResetCode` the web `/api/auth/verify-code` calls; the web route is untouched) |
| Reset password | POST | `/auth/reset-password` | — | `{email,code,password}` (password min length 6, enforced same as signup) | `{message}` (reuses `/api/auth/verify-code` + `/api/auth/update-password`'s logic in one call) |
| Social sign-in | POST | `/auth/social` | — | `{idToken,provider:"google"\|"apple",name?,deviceId?,platform?}` | `{accessToken,refreshToken,expiresIn,user,businesses}` — `name` only matters for Apple (its id_token never carries a name; the client sends it separately on first authorization) |
| Guest checkout identity | POST | `/auth/guest` | — (rate-limited: 10/10min/IP) | `{name,email,phone,deviceId?,platform?}` | `{accessToken,refreshToken,expiresIn,user}`, or 409 if that email already belongs to a password-protected account (never auto-signs into an account it doesn't own) |
| Current user | GET | `/me` | bearer | — | `{user,businesses}` — `businesses`: the person's active memberships (closed businesses left out), owners first. |
| Update profile | PATCH | `/me` | bearer | `{first_name?,last_name?,phone_number?,marketing_opt_in?,active_business_id?}` — `active_business_id` must be a business the person is an active member of (403 `NOT_MEMBER`), or `null` for their personal side; the account switcher sets it, and business routes without `X-Business-Id` use it. `name` is rebuilt from first/last. | `{user,businesses}` |
| Delete account | DELETE | `/me` | bearer | — | `{success:true}` — anonymizes in place (email → `deleted+<id>@invalid`, PII wiped, googleId/appleId/password unset, `deletedAt` set); the `User` document and its `_id` are kept so existing Booking/EventTicketPurchase/Review references never dangle |

**Note on password reset email normalization** (Phase A): `sendResetCode`,
`verifyResetCode`, and `setNewPassword` (`server/lib/passwordReset.ts`) now all
`.trim().toLowerCase()` the email consistently at every step, for both the web
(`/api/reset-password`, `/api/auth/verify-code`, `/api/auth/update-password`) and
mobile callers that share this logic — previously `setNewPassword` did neither,
which could cause a reset to silently fail to match the account if the client sent
the email with different casing/whitespace than the earlier steps.

**`AuthUser` shape** (`server/lib/authUser.ts`) — this is what every `user` field
above actually contains. Field names deliberately mirror the web session's
`session.user` shape (verified against `authOptions`'s `session` callback directly):

```ts
type AuthUser = {
  id: string;
  email: string;
  name?: string;
  first_name?: string;
  last_name?: string;
  marketing_opt_in?: boolean;
  image?: string;
  category: "user" | "business" | "super-admin";
  business_name?: string;
  business_category?: string;
  business_type?: "employee_based" | "item_based" | null;
  city_name?: string;
  community_name?: string;
  location?: string;
  phone_number?: string;
  emailVerified?: Date | null;
  isblocked: boolean;
  verified: boolean;
  googleId?: string | null;
  appleId?: string | null;
  active_business_id?: string | null; // business last acted for
};

// One per business the person belongs to (login, register, social, /me).
type BusinessSummary = {
  id: string;
  name: string;            // the business's name
  slug: string | null;
  image: string | null;
  role: "owner" | "admin" | "staff";
  status: "draft" | "in_review" | "live" | "rejected";
  mode: "venue" | "mobile";
  booking_model: "book" | "listed"; // takes bookings in WHA, or list only
  city: string | null;
  categories: string[];
  legacy: boolean;         // carried over from an old business account
};
```
The account switcher's subtitle follows from these: `status` other than `live` → "Setup in progress"; live + `book` → "Takes bookings on WHA"; live + `listed` → "List only".

**Token design**: access tokens are short-lived (15 min) HS256 JWTs signed with
`MOBILE_JWT_SECRET` (a new secret, deliberately separate from `NEXT_AUTH_SECRET`),
verified via `server/lib/mobileJwt.ts` — the only file `proxy.ts` imports from, kept
free of any Mongoose dependency so it stays Edge-runtime-safe. Refresh tokens are
opaque random strings (30-day lifetime), stored server-side only as a sha256 hash
(`server/models/RefreshToken.model.ts`) — the raw value is never persisted.

**Refresh rotation**: each successful `/auth/refresh` call atomically revokes the
presented token and issues a new pair (a single `findOneAndUpdate` guarded on
`revokedAt:null`, so two simultaneous calls can never both win). Presenting an
already-revoked token within a 30-second grace window of its own revocation — the
signature of a racing duplicate call, not theft — issues a fresh **sibling** pair
without touching the token's real successor; both remain valid. Presenting a dead
token outside that window (or with no valid successor) is treated as a replayed/stolen
token: every other active refresh token for that user is revoked immediately, forcing
re-login on every device.

**`getAuthUser(req)`** (`server/lib/getAuthUser.ts`) is the one identity check both
the web session cookie and the mobile bearer token go through. It tries the existing
NextAuth session first, falling back to `Authorization: Bearer`; either path does a
*fresh* Mongo read and rejects if the account is `isblocked` or has `deletedAt` set —
this is applied consumer-side to `event/ticket/purchase`, `event/ticket/hold`,
`event/ticket/hold/release` (all still guest-allowed — `getAuthUser` returning `null`
is handled identically to a missing session before), `tickets`, `favroite`, `review`,
`review/edit/[id]`, `review/delete/[id]`, `event/redeem`, `user/profile`,
`user/update`. **Business-only routes (event create/edit/delete/archive, event
verify*, event/redeem/get-business, send-invoice) are explicitly NOT swapped in this
phase** — v1 is consumer-only.

⚠️ **Behavior change on the web path, not just additive**: those 10-11 routes now
reject a blocked (`isblocked`) or deleted user even on an existing, still-valid web
session cookie — previously a stale JWT session could keep working against these
specific routes until it naturally refreshed. This also adds one extra DB read per
authenticated request to those routes.

Rate limiting: `proxy.ts`'s global 20-req/10s-per-IP limiter now keys by
`user:<id>` when a valid bearer token is present (verified Edge-side via
`mobileJwt.ts`, no DB call), falling back to `ip:<ip>` exactly as before — the limit
itself is unchanged. `/auth/register` and `/auth/guest` additionally have their own
stricter 10-req/10min-per-IP limiter (`server/lib/mobileRateLimit.ts`) on top of that,
since they're the two endpoints that can create an account/identity with no password
guess required.

### Mobile businesses (`/api/mobile/v1/businesses`)

A business belongs to people through memberships (`owner`, `admin`, `staff`).
A person adds businesses from inside their account. Every route needs a bearer
token (or web session); `:id` routes also need an active membership of that
business. Envelope as above.

| Purpose | Method | Path | Who | Request | Response (`data`) |
|---|---|---|---|---|---|
| My businesses | GET | `/businesses` | signed in | — | `{businesses: BusinessSummary[]}` (same as `/me`) |
| Add a business | POST | `/businesses` | signed in, verified email, not a guest or super-admin; at most 10 open businesses owned | `{name, mode:"venue"\|"mobile", address? (venue: required), city? (mobile: required), latitude?, longitude?, categories: string[1..5]}` | 201 `{business: BusinessDetail, checklist}`. Starts as `draft` (only members can see it). The person's first business becomes their `active_business_id`. Name is unique across Australia, ignoring case (409 `NAME_TAKEN`). |
| One business | GET | `/businesses/:id` | any member | — | `{business: BusinessDetail, checklist}`. Staff get it without `abn` and `payouts`. Works while blocked (`blocked: true`). |
| Edit details and settings | PATCH | `/businesses/:id` | owner, admin | Any of: `name, about, phone, email, website, instagram, abn, address, parking_note, city, base_city, latitude+longitude, categories, mode, booking_model ("book"\|"listed"), booking_link, booking_rules{min_notice_minutes 0–10080, book_ahead_days 1–365 or null (no limit), slot_interval_minutes 5/10/15/20/30/60, auto_confirm, customers_pick_member, walk_ins_welcome}, cancellation_policy{free_until_hours 0–168, late_fee_percent 0–100, no_show_fee_percent 0–100, text}, service_area{travel_radius_km 1–200\|null, travel_fee{kind:"free"\|"flat"\|"per_km", amount}}, gst_registered, pause, payout_schedule (owner only: "daily"\|"weekly"\|"monthly")`. Unknown keys: 400 `UNKNOWN_FIELD`. | `{business, checklist}`. Errors carry `meta.field`. `abn` must pass the ABN check sum (`INVALID_ABN`). Renaming a draft also moves its URL slug; once public the slug stays. |
| Pause / resume bookings | PATCH | `/businesses/:id` | owner, admin | `pause: {kind:"today"\|"tomorrow"}` (that day, Sydney time, unless `from`/`to` sent), `{kind:"custom", from, to}`, `{kind:"indef"}` (until resumed), or `pause: null` to resume | as above |
| Photos | PATCH | `/api/business/settings` (shared dashboard route) | owner, admin, with `X-Business-Id` | multipart: `existing_images` (JSON list of kept URLs) + `venue_image_0..9` files; `existing_portfolio` + `portfolio_image_0..19`; `image` (cover) | `{message, data}` (dashboard shape, not the mobile envelope) |
| Request verification | POST | `/businesses/:id/submit` | owner, admin | — | `{business, checklist}`, status `in_review`. 409 `SETUP_INCOMPLETE` (with `meta.checklist`) until every required item is done; 409 `NOT_SUBMITTABLE` unless the status is `draft` or `rejected`. |
| Close the business | POST | `/businesses/:id/close` | owner | `{confirm: true, cancel_bookings?: true, cancel_events?: true}` | `{closed: true, bookings_cancelled, events_cancelled, refund_failed (ticket order ids)}`. Page comes off WHA, records kept, it leaves everyone's list. With `cancel_bookings: true`, upcoming bookings are cancelled and refunded in full; with `cancel_events: true`, upcoming events with tickets or registrations are cancelled and everyone refunded (as the event `cancel` action). Customers are told ("The business has closed"). 409 `HAS_UPCOMING` (with counts in `meta`) when there are upcoming bookings or such events and the matching flag isn't set. |
| Owner ID check: state | GET | `/businesses/:id/identity` | owner, admin | — | `{verification: IdentityCheck \| null, checklist}`. An open check is read back from Stripe first. |
| Owner ID check: start | POST | `/businesses/:id/identity` | owner | — | 201 `{verification, session: {id, url, client_secret, ephemeral_key_secret} \| null, reused, checklist}`. Open `session.url` in a browser, or pass `session.id` and `session.ephemeral_key_secret` to Stripe's native Identity SDK. When the person's ID was already verified for another of their businesses, `reused: true`, `session: null` and the check is done. An unfinished earlier session is cancelled. 409 `ID_PROCESSING` while Stripe is checking, 409 `ID_ALREADY_VERIFIED` once passed. |
| Payouts: state | GET | `/businesses/:id/payouts` | owner, admin | — | `{payouts: PayoutState, checklist}`. Read from Stripe when an account exists; if Stripe can't be reached, the stored state with `meta.stale: true`. |
| Payouts: set up | POST | `/businesses/:id/payouts/onboarding` | owner | — | `{url, expires_at}`: a single-use Stripe page where the owner adds a bank account and answers Stripe's questions. Creates the business's Stripe Connect Express account the first time. Ask for a new link each time. |
| Payouts: Stripe dashboard | POST | `/businesses/:id/payouts/dashboard` | owner | — | `{url}`: a one-time sign-in link to the Stripe Express dashboard (bank details, payouts, tax). 409 `PAYOUTS_NOT_SET_UP` until onboarding is finished. |
| Team | GET | `/businesses/:id/members` | any member | — | `{members: Member[]}`: owners, admins, staff, then open invites. Staff get active members only, without emails. |
| Invite someone | POST | `/businesses/:id/members` | owner (admin or staff), admin (staff only) | `{email, role: "admin"\|"staff", name?, employee_id?}` | 201 `{member}` (status `invited`). The invitee gets an email with a link, and a push if they already use WHA. 409 `ALREADY_MEMBER`, 409 `ALREADY_INVITED` (with `meta.member_id`; an expired invite is replaced instead), 409 `TOO_MANY_INVITES` (50 open), 400 `INVALID_EMAIL` / `INVALID_ROLE`, 404 `EMPLOYEE_NOT_FOUND`, 409 `EMPLOYEE_LINKED`. |
| Change a member | PATCH | `/businesses/:id/members/:memberId` | owner, admin (staff only) | `{role?: "admin"\|"staff", employee_id?: string \| null}` | `{member}`. Owners can't be changed (403 `OWNER_PROTECTED`). Works on open invites too. |
| Remove a member, cancel an invite, or leave | DELETE | `/businesses/:id/members/:memberId` | owner, admin (staff only); anyone for their own membership | — | `{removed: true}`. Owners can't be removed (403 `OWNER_PROTECTED`). The person's `active_business_id` is cleared if it pointed here. |
| Send an invite again | POST | `/businesses/:id/members/:memberId/resend` | owner, admin (staff invites only) | — | `{member}`: new link, expiry 14 days from now. 429 `RESEND_TOO_SOON` (with `meta.retry_after_seconds`) within 10 minutes of the last send. |

**Invites (the invitee's side).** These live outside `/businesses`, because
the invitee isn't a member yet:

| Purpose | Method | Path | Who | Request | Response (`data`) |
|---|---|---|---|---|---|
| My invites | GET | `/invites` | signed in | — | `{invites: [{id, role, business: {id, name, slug, image, city, mode}, invited_by, sent_at, expires_at}]}`: open invites sent to the account's email |
| Accept | POST | `/invites/:id/accept` | signed in, verified email, not a guest or super-admin | `{token?}` | `{business: BusinessSummary, businesses: BusinessSummary[]}`. Without `token`, the invite must have been sent to the account's email; with the token from the email link, any account may accept (the link proves the email reached them). The first business becomes `active_business_id`. 404 `INVITE_NOT_FOUND`, 410 `INVITE_EXPIRED`, 409 `ALREADY_MEMBER`. |
| Decline | POST | `/invites/:id/decline` | signed in | `{token?}` | `{declined: true}` (expired invites can be cleared too) |

The email link is `GET /api/mobile/v1/invites/open?id=…&token=…`, which
redirects to `whamobile://invite?id=…&token=…`. Open it in the app; if the
person isn't signed in, sign in or sign up first, then accept with the token.
Invites expire after 14 days.

```ts
type Member = {
  id: string; user_id: string | null; name: string | null;
  email?: string | null;              // not shown to staff
  image: string | null; role: "owner" | "admin" | "staff"; status: "active" | "invited";
  invite_sent_at: string | null; invite_expires_at: string | null; expired: boolean;
  joined_at: string | null; employee_id: string | null; is_you: boolean;
};
```

`employee_id` links a member to their bookable profile (services, shifts) from
the existing employee routes (`/api/employees` with `X-Business-Id`). The app's
Team screen creates the profile there, then invites with its id.

**Statuses**: `draft` → (submit) → `in_review` → `live` or `rejected` (with
`verification.rejection_reason`; fix and submit again). `closed` is final.
Public pages and lists show `live` businesses only, plus legacy businesses
that were never verified (they were always public on the web).

**Checklist** (`checklist.items[]`, worked out by the server on every read):

| key | required | done when |
|---|---|---|
| `basic` | yes | name, a category, and an address (venue) or city (mobile) |
| `contact` | yes | phone, email and a valid ABN |
| `photos` | yes | at least 3 photos and an `about` text |
| `payout` | no | Stripe payouts onboarding finished (needed for paid bookings) |
| `id` | no | owner ID check submitted or passed (Stripe Identity). Optional: a business can be submitted without it. |

Each item has `missing: string[]` (field names still needed). `can_submit` is
true when every required item is done and the status allows submitting.

**Owner ID and payouts (Stripe).** WHA never stores ID images or bank
details: Stripe Identity checks the owner's ID, and each business has its own
Stripe Connect Express account for payouts. Both flows leave the app for a
Stripe page and come back through
`GET /api/mobile/v1/stripe/return?flow=identity|payouts&business=<id>&result=done|refresh`,
which redirects to `whamobile://stripe-return?flow=…&business=…&result=…`
(scheme from `MOBILE_APP_SCHEME`). Open the Stripe page with
`WebBrowser.openAuthSessionAsync(url, "whamobile://stripe-return")`, then read
the outcome from `GET /identity` or `GET /payouts`: the return address carries
no result itself. `result=refresh` means the payouts link expired; ask for a
new one. Stripe webhooks keep the stored state current
(`identity.verification_session.*`, `account.updated`). When the ID check
fails after submitting, the owner gets a push. A changed `payout_schedule` is
sent to Stripe first (weekly pays on Mondays, monthly on the 1st); if Stripe
refuses, nothing is saved (502 `STRIPE_ERROR`). Without Stripe keys these
routes answer 503 `STRIPE_NOT_CONFIGURED`.

```ts
type IdentityCheck = {
  id: string;
  status: "requires_input" | "processing" | "verified" | "canceled";
  document_type: string | null; last_error_code: string | null;
  verified_at: string | null; created_at: string;
};
type PayoutState = {
  connected: boolean; details_submitted: boolean; charges_enabled: boolean; payouts_enabled: boolean;
  schedule: "daily" | "weekly" | "monthly";
  action_required: boolean | null;   // Stripe needs more from the owner (null: not read from Stripe)
  disabled_reason: string | null;
  bank: { bank_name: string | null; last4: string } | null;
};
```

```ts
type BusinessDetail = BusinessSummary & {
  about: string; phone: string | null; email: string | null; website: string | null;
  instagram: string | null; abn?: string | null; address: string | null; parking_note: string | null;
  base_city: string | null; latitude: number | null; longitude: number | null;
  photos: string[]; portfolio: string[]; booking_link: string | null;
  booking_rules: {...}; cancellation_policy: {...}; service_area: {...};
  pause: { kind: "today" | "tomorrow" | "custom" | "indef"; from: string; to: string | null } | null;
  gst_registered: boolean;
  payouts?: { connected: boolean; charges_enabled: boolean; payouts_enabled: boolean; details_submitted: boolean; schedule: string };
  verification: { submitted_at: string | null; reviewed_at: string | null; rejection_reason: string | null };
  went_live_at: string | null; rating_avg: number | null; review_count: number; created_at: string;
};
```

**Super-admin review** (web): `POST /api/super-admin/business/update-verify/[id]`
still takes `{id, verified}` from the web table, and also
`{id, action: "approve" | "reject", reason}` (reason required to reject, up to
500 characters). Owners of businesses created in the app get a push and an
email with the decision.

**Dashboard routes** (`/api/services`, `/api/bookings`, …) act for the business
in the `X-Business-Id` header, or the person's `active_business_id` when the
header is absent. Owners and admins by default; refusals carry `error.code`
`NOT_BUSINESS`, `NOT_MEMBER`, `ROLE_NOT_ALLOWED` or `ACCOUNT_BLOCKED`.

### What's On (`/api/mobile/v1/whats-on`)

The Explore feed. Public (no sign-in), envelope as above, built from live data
near a place and cached for 60 seconds (Upstash Redis; built fresh when Redis
is not set up). "Services" in the app are business listings: one card per
business, linking to its page.

| Purpose | Method | Path | Response (`data`) |
|---|---|---|---|
| The feed | GET | `/whats-on` | `{blocks: FeedBlock[], total, shown, curated, fallback}` |
| More of a list | GET | `/whats-on/more` | Pages past a filtered feed's caps (60 events, 40 services, 60 in a sorted list). Same parameters as the feed, plus `list` (`events` or `services` when sort is `rec`; `sorted` otherwise; defaults to the right one), `offset`, `limit` (1–50, default 20). `{items: Card[], total, next_offset}` in the feed's own order (null `next_offset` at the end). 400 `INVALID_PARAM` for the curated page (no filters), which has no lists to page. |
| One collection, every item | GET | `/whats-on/collections/:key` | `{collection: CollectionTile, items: Card[]}` (ranked collections number their items). 404 `COLLECTION_NOT_FOUND`. Same location parameters as the feed; filters are ignored. |
| Categories | GET | `/categories` | `{categories: [{key, label}]}`: the 12 categories shared by events and businesses |

**Parameters** (query string):

| Name | Values | Default |
|---|---|---|
| `lat` + `lng`, or `city` | a point in Australia, or a city name (Canberra, Sydney, Melbourne, Brisbane, Newcastle, Adelaide, Perth, Hobart, Darwin, Gold Coast, Wollongong, Geelong). With a point, `city` may be sent too; it places items that have no map pin. | required: 400 `LOCATION_REQUIRED`, `UNKNOWN_CITY` (lists the cities in `meta.cities`), `LOCATION_OUTSIDE_AU`, `INVALID_LOCATION` |
| `tz` | the viewer's IANA time zone, for "today", "this weekend" and day headings | the zone of the point |
| `radius_km` | 1–200 | 50 |
| `tab` | `all` (What's On), `events`, `services` | `all` |
| `lens` | `today`, `weekend` (the coming Saturday and Sunday, or what is left of the current one), `any` (the next 180 days) | `any` |
| `sort` | `rec`, `soon`, `near`, `rate` | `rec` |
| `cats` | comma-separated category keys or labels | none |
| `free` | `true`: free events only (no services) | `false` |
| `in_app` | `true`: tickets or booking in WHA only | `false` |
| `q` | search words (all must match; up to 80 characters) | none |

Other bad values: 400 `INVALID_PARAM` or `UNKNOWN_CATEGORY`, with `meta.field`.
`meta` carries `{location: {city, lat, lng}, timezone, radius_km, generated_at,
cached, max_age_seconds}`. The point is rounded to about 1 km. Every card carries `saved` (true when the signed-in viewer saved it; send the bearer token to get it; signed out, always false). Collection items and Ask WHA picks carry it too.

**With no filters** (`tab=all`, `lens=any`, `sort=rec`, nothing else) the page
is curated (`curated: true`), in this order, each block left out when empty:

1. `featured`: up to 5 cards with `tag` ("Featured", "New on WHA", "Sponsored",
   "App deal"), `tag_code` and `pitch`. Hand-picked placements come first; the
   rest is filled from sponsored events and businesses (the web's sponsor flag),
   businesses live for under 30 days, and businesses with a live deal.
2. `collections`: tiles (`CollectionTile`), with item counts near the viewer.
3. `rail` `weekend`: "This weekend".
4. `top` for each ranked collection ("Top 10 places to eat"): the first 5,
   numbered, with `count` and the `collection` key for "See all".
5. `deals`: "Top deals", biggest discount first.
6. `rail` `trending` (`ranked`): events most saved (×3) and booked this week.
7. `rail` `new`: businesses that went live in the last 60 days.

**With filters** (`curated: false`): events grouped into `day` blocks (key
`day:YYYY-MM-DD`, title "Today"/"Tonight"/"Tomorrow"/a weekday/"Sat 12 Dec"),
a services `rail` second (or a `day` block when on the Services tab or there
are no events), and "Deals near you" third. Any `sort` but `rec` gives one
`day` block in that order instead ("Highest rated": rated services first, then
events). Lists are capped (60 events, 40 services); `total` counts every match
and `shown` the ones included. When nothing matches, `fallback: true` and one
"Popular near you" block holds the nearest picks.

```ts
type Signal = { kind: "live" | "hot" | "info"; code: string; text: string };
type EventCard = {
  kind: "event"; id: string; slug: string | null; title: string; image: string | null;
  category: string; category_label: string; type: string;     // type: "Concert", "Comedy"
  starts_at: string; ends_at: string; timezone: string;        // the venue's zone
  local_date: string; local_time: string | null; end_date: string; all_day: boolean; time_text: string;
  place: string | null; area: string | null; location_tba: boolean;
  lat: number | null; lng: number | null; distance_km: number | null;   // null: no map pin, matched by city
  ticketing: "paid" | "registration" | "external" | "free"; price_from: number | null; free: boolean;
  in_app: boolean; ticket_link: string | null;                 // ticket_link for external tickets only
  organiser: { id: string; name: string; slug: string | null } | null; sponsored: boolean;
  stats: { going: number | null; tickets_left: number | null; saves_week: number; sold_week: number };
  signal: Signal; signal2: { code: string; text: string } | null;
};
type ServiceCard = {
  kind: "service"; id: string; slug: string | null; title: string; image: string | null;  // id: the business
  category: string; category_label: string; categories: string[]; type: string; meta: string;
  area: string | null; mode: "venue" | "mobile"; comes_to_you: boolean;
  lat: number | null; lng: number | null; distance_km: number | null;
  rating: number | null; reviews: number; price_from: number | null;
  listed: boolean; booking_link: string | null; in_app: boolean; paused: boolean;
  is_new: boolean; went_live_at: string | null; sponsored: boolean;
  deal: { id: string; title: string; text: string; discount_percentage: number | null; ends_at: string } | null;
  stats: { bookings_today: number; saves_week: number };
  signal: Signal; signal2: { code: string; text: string } | null;
};
type DealCard = {
  kind: "deal"; id: string; slug: string | null; title: string; image: string | null;
  business: { id: string; name: string; slug: string | null; image: string | null };
  area: string | null; distance_km: number | null; discount_percentage: number | null; price: number | null;
  big: string; small: string;                 // "20%" "off"
  valid_till: string; ends_text: string;      // "Ends in 5h", "Ends Sun", "12 left"
  remaining: number;
};
type CollectionTile = { key: string; title: string; subtitle: string; image: string | null;
  icon: string | null; color: string | null; ranked: boolean; count: number };
type Card = EventCard | ServiceCard;
type FeedBlock =
  | { type: "featured"; key: string; title: string; items: (Card & { tag: string; tag_code: string; pitch: string })[] }
  | { type: "collections"; key: string; title: string; sub: string; items: CollectionTile[] }
  | { type: "rail"; key: string; title: string; sub: string; items: (Card & { rank?: number })[]; ranked?: boolean }
  | { type: "day"; key: string; title: string; sub: string; items: Card[] }
  | { type: "deals"; key: string; title: string; items: DealCard[] }
  | { type: "top"; key: string; collection: string; eyebrow: string; title: string; count: number; items: (Card & { rank: number })[] };
```

**Signals** (`signal` first that applies; all from real activity):

- Events: `happening_now`, `starts_soon` (within 3 hours), `sold_out`, `few_left`
  (10 or fewer, when the organiser shows remaining tickets), `going` (5 or more),
  `just_announced` (posted this week), `free_registration`, `free`,
  `tickets_elsewhere`, `on_sale`. `signal2`: `on_until`, `saved_week` (3 or more
  saves), `selling_fast` (10 or more tickets this week), `going`,
  `free_registration`.
- Services: listed businesses get `deal`, `top_rated` (3 or more reviews),
  `saved_week` or `listing`, with `signal2` `listed` ("Books on their
  website"). Others: `deal` (with "ends in Nh" inside 48 hours), `paused`,
  `booked_today` (2 or more today), `new`, `top_rated`, `saved_week`,
  `book_in_app`, `listing`; `signal2` `comes_to_you`, `price_from` or
  `book_in_app`.

Only public businesses appear (see Statuses above), never blocked or deleted
ones, and no events of hidden organisers. Archived and finished events are left
out. Event times come from each venue's own time zone (worked out from its map
pin). Ratings count reviews stored under the business id or its old name slug.

**Categories** (`key`: label): `music` Music & nightlife, `arts` Arts & culture,
`food` Food & drink, `family` Family & kids, `sports` Sports & fitness,
`festivals` Festivals & celebrations, `community` Community, `beauty` Beauty &
wellness, `home` Home & cleaning, `lessons` Lessons & classes, `photography`
Photography, `religious` Religious & spiritual. Events, businesses and the
app's add-business list keep their own wording; the server maps each to one of
these (`other` when nothing fits).

**Managing the feed** (super-admin web session; not the mobile envelope):

| Purpose | Method | Path | Body |
|---|---|---|---|
| Placements | GET, POST | `/api/super-admin/feed/placements` | `{tag: "featured"\|"new"\|"sponsored"\|"app_deal", kind: "event"\|"service", item_id, pitch? (≤80), cities? (empty: everywhere), starts_at?, ends_at?, position?, active?}` |
| One placement | PATCH, DELETE | `/api/super-admin/feed/placements/:id` | any of the above |
| Collections | GET, POST | `/api/super-admin/feed/collections` | `{key, title, subtitle?, image? (https), icon?, color?, kind: "rule"\|"manual", rule?: {kinds?, categories?, free_only?, in_app_only?, sort?: "soon"\|"rating"\|"near"\|"new"\|"popular"}, items?: [{kind, id, note?}] (manual), limit? (1–50, default 20), ranked?, cities?, position?, active?}` |
| One collection | PATCH, DELETE | `/api/super-admin/feed/collections/:id` | any of the above (a new `rule` replaces the old one) |

Errors are `{message, field}` with 400, 401, 404 or 409 (key taken). A
placement aimed at a city shows there even when its item is further away; one
without cities shows only to viewers in range of its item. `node
scripts/seed-feed.js --apply` adds the six starting collections (eat, free,
date, kids, music, treat) and leaves existing ones alone.

### Notifications (`/api/mobile/v1/notifications`)

Every notice lands in an inbox and is pushed to the person's devices (Expo).
A person's inbox is their own; a business's inbox is shared by its team and
also shows the website's business notices (new appointments, new reviews).
Staff see only the booking, deal, review and ticket kinds of their business's
inbox. Push settings decide which notices reach the phone; the inbox gets them
all.

| Purpose | Method | Path | Request / response (`data`) |
|---|---|---|---|
| Inbox | GET | `/notifications` | `?business_id=` (a business's inbox; members only), `?cursor=`, `?limit=` (1–50, default 30). `{items: Notification[]}`; `meta: {next_cursor, unread_count}` |
| Mark read | POST | `/notifications/read` | `{ids: string[] (1–100)}` or `{all: true}`, plus `business_id` for a business's inbox. `{unread_count}` |
| Unread counts | GET | `/notifications/summary` | `{personal, businesses: [{business_id, name, unread}]}` for the account switcher |
| Push settings | GET, PATCH | `/me/notification-settings` | PATCH any of `{booking_updates, reminders, messages, saved_updates, weekly_picks, offers}` (booleans). `{settings}` with every key. Defaults: on, on, on, on, off; `offers` is the account's `marketing_opt_in`. |

`Notification` is `{id, kind, icon, title, body, href, related_id, created_at,
read}`. `icon` is an app icon name; `href` is the app route to open (for example
`/booking/<id>`, `/event/<id>`, `/to-review`, `/bookings`). Group "Today" and
"Earlier" on the device from `created_at`. A push carries `data: {type: kind,
related_id, href, notification_id}` (and `business_id` for a business's).

Kinds for a person, with the setting that controls their push:
`booking_confirmed`, `booking_requested`, `booking_declined`, `booking_moved`,
`booking_cancelled`, `event_changed`, `points_landed` (booking_updates); `booking_reminder`,
`event_reminder`, `tickets_on_sale`, `review_prompt`, `deal_ending`
(reminders); `business_message`, `review_reply` (messages); `waitlist_open`,
`new_event_followed`, `saved_update` (saved_updates); `weekly_picks`; `offer`
(offers). For a business: `new_booking`, `booking_request`,
`customer_cancelled`, `customer_moved`, `deal_redeemed`, `new_review`,
`tickets_sold` (staff see these), `payout_sent`, `page_stats`, `setup_prompt`,
`business_review`, `team`.

**Scheduled notices.** `POST /api/cron/notifications` with `Authorization:
Bearer <CRON_SECRET>` (the server's environment; at least 16 characters) sends
what is due: "your booking is tomorrow" (live bookings starting within 24 hours
that were made at least 12 hours ahead; marks the booking's
`is_reminder_sent`), event reminders to ticket holders and registered guests,
and review prompts 2 to 48 hours after a booking ends (unless the person has
reviewed the business since). It also cancels booking requests the business
never answered once their start time arrives, and tells the customer. Run it
every 15 minutes; repeats send nothing twice. 503 when `CRON_SECRET` is not
set, 401 for a wrong secret.

### Bookings for customers (`/api/mobile/v1/bookings`)

Booking a service uses the website's routes, which accept the app's bearer
token: hold a time with `POST /api/bookings/lock` `{service_id, start_time,
timezone, employee_id?}` → `{success, lock_id, employee_id}`, then book with
`POST /api/bookings` `{lock_id, service_id, start_time, idempotency_key?}` →
201 `{success, message, data: Booking}`. Their errors keep the website's shape
`{success: false, code, message}`; a rejected bearer token gives `code`
`TOKEN_INVALID`, `ACCOUNT_NOT_FOUND` or `ACCOUNT_BLOCKED`.

A business whose `booking_rules.auto_confirm` is false gets a **request**:
the booking is `status: "pending"`, `is_request: true`, the message is
"Booking requested", and the time stays held while the business decides.
Unanswered requests are cancelled at their start time. The customer gets an
inbox notice and push for every outcome (`booking_confirmed`,
`booking_requested`, `booking_declined`, `booking_moved`,
`booking_cancelled`).

| Purpose | Method | Path | Request / response (`data`) |
|---|---|---|---|
| My bookings | GET | `/bookings` | `?when=upcoming` (live and not yet ended, soonest first; the default) or `past` (ended or cancelled, latest first), `?cursor=`, `?limit=` (1–50, default 20). `{items: BookingCard[]}`; `meta.next_cursor` |
| One booking | GET | `/bookings/:id` | `{booking: BookingPass}`. 404 `BOOKING_NOT_FOUND` (also for someone else's) |
| Cancel | POST | `/bookings/:id/cancel` | `{reason?}` (≤300). `{booking, fee: {percent, amount, charged}}` |
| Move | POST | `/bookings/:id/reschedule` | `{lock_id}`: hold the new time first (same service). `{booking}`. The hold is used up. |
| Answer a suggested time | POST | `/bookings/:id/proposal` | `{accept: boolean}`. Accepting moves the booking (a request becomes confirmed); declining keeps the original time. `{booking}`. 409 `NO_PROPOSAL`, `TIME_TAKEN` (the time filled up; the suggestion is dropped), `ALREADY_STARTED` |

`BookingCard` is `{id, ref ("WHA-1A2B3C"), status, status_label (Requested,
Confirmed, Checked in, Completed, Cancelled, No-show, Refunded), service_name,
business: {id, name, slug, image}, start_time, end_time, timezone, date,
date_text ("Thursday, 3 December"), time_text ("9:00 – 11:00 am"), total,
currency}`. `BookingPass` adds `{duration_minutes, duration_text,
team_member: {id, name, job_title} | null, where: {label, sub, lat?, lng?},
business_phone, items: [{name, sub, price}], payment_status, paid_in_app,
notes, policy: {text, free_until, can_cancel, cancel_fee_percent, can_move},
cancellation: {by, at, reason, late, fee_percent, fee_amount} | null}`.

**Terms.** A business set up in the app has a cancellation policy: free until
`free_until_hours` before the start, later cancellations cost
`late_fee_percent`. A business carried over from the website keeps its
per-service setting: free until N hours before, then no cancelling. A service
marked "can't be cancelled" can't be cancelled anywhere. Moving is allowed only
inside the free window. A request can always be withdrawn or moved before it
starts. Nothing is charged for a booking that wasn't paid in the app: the fee
is recorded with the cancellation (`fee.charged` is false). Refusals are 409
with `code` `ALREADY_STARTED`, `CANCEL_NOT_ALLOWED`, `TOO_LATE_TO_CHANGE` or
`NOT_CHANGEABLE`; the business's own refusals (`BOOKINGS_PAUSED`, `TOO_SOON`,
`TOO_FAR_AHEAD`, `BUSINESS_UNAVAILABLE`) when the new time breaks its rules;
410 `LOCK_EXPIRED` when the hold ran out. A new time that overlaps the current
one with the same team member can't be held (the current booking still counts).
`BookingPass.proposal` is `{start_time, end_time, date_text, time_text, note}`
when the business has suggested a new time, else null.

### Paying for bookings in the app

Each service chooses how customers pay with `payment_mode`: `venue` (the
default, and the only way on the website), `app`, `app_or_venue`, or `deposit`
(`deposit_percent`, default 20, paid in the app; the rest at the venue). Set
them with the dashboard service routes (`POST /api/services`, `POST
/api/services/single/:id`); bad values answer 400.

1. Hold a time: `POST /api/bookings/lock`.
2. `POST /api/mobile/v1/bookings/checkout` `{lock_id, service_id, start_time,
   items?, employee_id?, method: "card" | "venue", use_points?, promo_code?}` →
   201 `{checkout: {id, expires_at}, method ("card", or "free" when points
   cover it), request, amounts: {total, promo_discount, deposit, pay_now,
   points_used, points_value, amount_due, due_at_venue}, payment:
   {client_secret, payment_intent_id, customer_id, ephemeral_key,
   publishable_key} | null}`. `method: "venue"` answers 200 with
   `checkout: null` and the amounts: book without a checkout.
3. Present the payment sheet with `payment`; then book with `POST
   /api/bookings` `{lock_id, service_id, start_time, checkout_id}`. The booking
   answers with `payment_status` `paid`, or `authorized` for a request.

The hold is kept for the 20 minutes the checkout lasts. A deal code must be one
of the person's claimed codes for this business with a percentage off (409
`PROMO_INVALID`, `PROMO_OTHER_BUSINESS`, `PROMO_USED`, `PROMO_EXPIRED`,
`PROMO_NOT_APPLICABLE` for deals redeemed at the counter); it comes off the
price before any deposit. Points cover as much as the balance allows but leave
at least A$0.50 on the card when a card is needed. Starting checkout again for
the same hold replaces the old one. Other refusals: 409 `METHOD_NOT_ALLOWED`,
`AMOUNT_TOO_SMALL`, `POINTS_CHANGED`; 410 `LOCK_EXPIRED`; 503
`PAYMENTS_UNAVAILABLE`. `POST /api/bookings` answers 402 `PAYMENT_REQUIRED`
when the app books a service paid in the app without a checkout, 402
`PAYMENT_NOT_COMPLETED` before the payment has gone through, 409
`CHECKOUT_CLOSED` for a used or expired checkout. If booking fails after
paying, the money and points go back straight away; a paid checkout never
turned into a booking is refunded by the scheduled job once it expires.

**Requests.** A business that approves bookings gets a card hold
(`authorized`), charged when it accepts (in the app or on the website; 402
`PAYMENT_FAILED` if the card can't be charged) and released when it declines or
the request expires. Holds last 7 days at Stripe, so unanswered requests
expire after 6 days at the latest.

**Refunds** follow the terms: a customer's cancellation refunds the card and
points minus the late fee (`fee.charged` is true when a fee was kept; `refund:
{amount, points}`); a business's cancellation or decline refunds everything;
a no-show keeps the no-show fee. Cancellations and status changes on the
website settle the same way. The deal code becomes usable again after a full
refund. Points earned on a cancelled booking are taken back. A refund Stripe
refuses is recorded on the booking (`payment.refund_error`).

`BookingPass.payment` and `BizBooking.payment` show how it was paid
(`method`, `amount_paid`, `due_at_venue`, `deposit`, deal, points, refunds).

### Earnings and payouts

Every Monday each business with a Stripe payout account (set up in the app)
gets one Stripe Connect transfer for: bookings paid in the app that are over
(their price after the deal, less refunds; points count, WHA pays for them),
and ticket sales (`ticketTotal`, without the buyer's fees) for events that have
ended, on the app or the website. WHA keeps 5% of each. Only sales from
`PAYOUTS_START_DATE` count. A payout tells the business (`payout_sent`).

`GET /api/mobile/v1/businesses/:id/earnings` (owners and admins) →
`{payouts_set_up, payouts_on, fee_percent, note, week: {start, total, days:
[{date, amount}], bookings_today}, next_payout: {date, amount}, pending,
transactions: [{title, sub, amount, tone ("in", "out", "payout"), at}],
payouts: [{id, week, amount, gross, fee, status, paid_at}]}`. `next_payout` is
what's owed now (after the fee); `pending` is paid but not over yet.

### Page activity and reports

`POST /api/mobile/v1/track` `{business_id, event: "view" | "website" | "call" |
"directions" | "book_tap", source?: "explore" | "ask" | "deals" | "search" |
"saved" | "link" | "other"}` — sign-in optional. Send `view` when a business
page opens and the others when someone taps those buttons. Each person (or, signed
out, network and device) counts once per day per kind; the business's own team
never counts. `{counted}`.

`GET /api/mobile/v1/businesses/:id/reports?tab=&range=` (owners and admins).
`tab`: `Overview`, `Sales`, `Bookings`, `Team`, `Deals`, `Reviews`, `Page`
(businesses listed only, not taking bookings, use Overview, Page, Deals,
Reviews: see `tabs`). `range`: `today` (24 hourly bars), `7d` (days), `30d`
(5 weeks), `year` (months). → `{tab, range, timezone, from, to, tabs, kpis:
[{label, value, text, delta_pct (on the period before; null when there's
nothing to compare), up}], chart: {title, total, bars: [{label, full, value,
text}]}, lists: [{title, note, rows: [{k, sub, v, pct}]}]}`. Sales are
bookings paid in the app (after the deal, less refunds), bookings paid at the
venue once they happened, and ticket sales; "After WHA fees" takes 5% off the
app and ticket sales.

### Ask WHA (`/api/mobile/v1/ask`)

`POST /ask` `{question (2–300 characters), lat + lng or city, tz?, radius_km?,
area? (the suburb to name, e.g. "Kaleen"), context?, filters?}` — sign-in
optional. For a follow-up ("under $50", "free ones"), send the previous
answer's `filters` as `context`. To search again with a filter taken off, send
the changed filters as `filters`: they are used as they are and the question
isn't read. Location errors are the feed's (`LOCATION_REQUIRED`, …); 429
`RATE_LIMITED` past 20 questions in 10 minutes (per account, or per network
when signed out; needs Upstash).

→ `{question, understood, steps: [4 progress lines], filters, picks: [{card,
why}], summary, follow_ups (up to 3), relaxed}`. `card` is a What's On card
(event, service or deal). `relaxed` is true when nothing matched exactly and
the search was loosened (search words dropped, then the day; last of all,
popular picks nearby).

`filters`: `{understood, tab, lens: today|weekend|any, dates: {from, to,
label} | null (local dates, both included; set for days the lens can't say,
like "tomorrow" or "next week"), categories, free_only, in_app_only,
deals_only, max_price, sort: rec|soon|near|rate|cheap, keywords}`.

How it works, with no language model (`server/lib/askParse.ts`,
`listingSearch.ts`, `askWha.ts`):

1. Rules read the question. chrono-node finds the day ("tomorrow", "next
   Friday", "12 Jan", "in March") in the person's time zone; set words give
   free, deals, a top price ("under $30") and the sort ("closest", "cheapest",
   "best"); the words left, minus filler, are the search words. A word that
   names a category ("kids", "barber", "yoga") also picks it. A question with
   search words starts a new search; one with none changes the `context`.
2. The search words go to MongoDB Atlas Search over events, businesses and
   services: typo tolerance, word endings, synonyms and relevance.
3. The feed is searched near the person with the filters; a listing matches
   when Atlas Search found it or it is in a picked category. Best word matches
   come first. `why` is built from the listing's own facts.

Atlas Search needs its three indexes and the synonym list: run
`node --env-file=.env scripts/setup-atlas-search.mjs` once per database
(definitions in `ATLAS_SEARCH_INDEX.json`; the free tier's limit is three
indexes). Without them (a local MongoDB, or before setup) plain word matching
stands in: every search word that doesn't name a category must appear in the
listing.

`GET /search/suggest?q=…&tz=…` → `{suggestions: [{text, kind: "event" |
"service"}]}`: up to six names of upcoming events and live businesses that
start like what's typed (Atlas Search autocomplete; a prefix lookup without
it). Under two characters gives none.

### A business's bookings (`/api/mobile/v1/businesses/:id/bookings`)

For the business's team. Times are in the business's time zone (from its map
pin; Sydney when it has none). Any member may read; the role each action needs
is listed.

| Purpose | Method | Path | Request / response (`data`) |
|---|---|---|---|
| Calendar | GET | `/businesses/:id/bookings` | `?from=YYYY-MM-DD` (default today), `?days=` (1–14, default 7), `?employee_id=`. `{timezone, days: [{date, booked}], items: BizBooking[], requests: BizBooking[]}` (`booked` leaves out cancelled ones; `requests` are open requests from now on) |
| One booking | GET | `/businesses/:id/bookings/:bookingId` | `{booking: BizBooking, client: {visits, no_shows, history: [{id, date, service_name, status, price}]}}` (the customer's other bookings here) |
| Add a booking | POST | `/businesses/:id/bookings` | `{service_id, start_time: "now" \| ISO, employee_id?, client: {customer_id} \| {name, phone?, email?}, note?, source?: "walk_in" \| "phone"}`. Any member. 201 `{booking}`. Opening hours and notice rules don't apply; the time must be free (409 `TIME_TAKEN`, `MEMBER_NOT_ON_SERVICE`). Without `employee_id` the first free team member is chosen. A "now" booking is a walk-in that starts checked in. `customer_id` must be someone who has booked here before (404 `CUSTOMER_NOT_FOUND`); they are told. A client by name gets no account: the booking shows in nobody's own bookings, and the website's lists show them as "Unknown". |
| Act on a booking | POST | `/businesses/:id/bookings/:bookingId/:action` | see below. `{booking}` plus the extras noted |

Actions:

| Action | Body | Who | What happens |
|---|---|---|---|
| `accept` | — | owner, admin | a request becomes confirmed; the customer is told (409 `NOT_A_REQUEST`, `ALREADY_STARTED`) |
| `decline` | `{reason?}` | owner, admin | a request is cancelled; the customer is told, with the reason |
| `cancel` | `{reason?}` | owner, admin | cancelled by the business; both sides emailed, the customer told in the app with the reason |
| `move` | `{start_time, employee_id?, note?}` | owner, admin | a customer with an account is offered the new time (`proposed: true`, tag `moved`) and answers in the app; a walk-in moves straight away (`proposed: false`). The time must be free. |
| `check-in` | — | any member | from 3 hours before the start (409 `TOO_EARLY`) |
| `no-show` | — | any member | after the start; records the no-show fee from the business's terms: `fee: {percent, amount, charged: false}`; the customer is told |
| `complete` | — | any member | after the start |
| `message` | `{text}` (≤300) | any member | sent to the customer's inbox and phone as `business_message` from the business; 20 per booking (429 `TOO_MANY_MESSAGES`); 409 `NO_ACCOUNT` for walk-ins |

Other refusals: 409 `NOT_CHANGEABLE` when the booking's status doesn't allow
the action (or it just changed), 404 `BOOKING_NOT_FOUND`, 403 `ROLE_NOT_ALLOWED`.

`BizBooking` is `{id, ref, date, start_time, end_time, time_text, len_text,
customer: {id, name ("Liam T."), phone, has_account}, service: {id, name},
team_member: {id, name} | null, price, currency, status, tag, is_request,
source ("online", "walk_in", "phone"), note, paid_in_app, proposal: {start_time,
end_time, time_text, date, team_member, note} | null, cancellation: {by,
reason, fee_percent} | null}`. `tag` is what the app's pill shows: `request`,
`moved` (time change sent), `in` (checked in), `next` (the next one today),
`ok`, `done`, `cancel` (by the customer), `bcancel` (by the business), `noshow`.

**Blocked time** stops team members being booked. It is stored as the
website's time off (type "Blocked"), so the website's calendar and the booking
engine respect it; bookings already in the time are not cancelled.

| Purpose | Method | Path | Request / response (`data`) |
|---|---|---|---|
| Blocks | GET | `/businesses/:id/blocks` | `?from=`, `?days=` (1–31). `{blocks: Block[]}` (any member) |
| Block time | POST | `/businesses/:id/blocks` | `{start_time, end_time, employee_ids? (default: the whole team), reason?}`; up to 31 days. Owners and admins. 201 `{block, bookings_in_block}`. 409 `NO_TEAM_MEMBERS` for a business without a team (pause bookings instead). |
| Remove | DELETE | `/businesses/:id/blocks/:blockId` | owners and admins; 404 `BLOCK_NOT_FOUND` |

`Block` is `{id, start_time, end_time, reason, team_members: [{id, name}]}`.

### Deals and the scanner

Claimed deals use the website's codes (`WHA-DEAL-…`), so a code claimed in
the app can be checked on the website and the other way round.

| Purpose | Method | Path | Request / response (`data`) |
|---|---|---|---|
| Claim a deal | POST | `/deals/:id/claim` | 201 `{deal: MyDeal, already_claimed: false}`, or 200 with the same code when already claimed (one per person). The code is emailed too. 409 `DEAL_EXPIRED`, `DEAL_SOLD_OUT`, `PAYMENT_REQUIRED` (a deal with a price is bought, not claimed: not in the app yet); 404 `DEAL_NOT_FOUND` (also when the business isn't live) |
| My deals | GET | `/deals/mine` | `?status=active\|used\|expired` (default all). `{items: MyDeal[]}`, `meta.counts: {active, used, expired}` |
| Scan a code | POST | `/businesses/:id/scan` | `{code, redeem?: boolean}`. Any member. `{scan: Scan, done: {status, sub} \| null}`. 404 `CODE_NOT_FOUND`. |

`MyDeal` is `{id, deal_id, status ("active", "used", "expired"), big ("20%",
"A$45", "FREE"), small ("off", "deal", or the deal's "for" text), title, terms,
business: {id, name, slug, image}, image, note ("Ends 31 Dec", "Redeemed 28
Nov", "Expired 30 Nov"), ends_at, ends_soon (within 48 hours), code, codes,
redeemed_at}`. A reminder (`deal_ending`) goes out once, two days before a
claimed, unused deal ends.

**Scanning.** Without `redeem` the scanner only shows what the code is; with
`redeem: true` it redeems the deal or checks the ticket in, then shows the new
state and `done`. The code may be typed in any case or sit in a link
(`…?code=…`). A ticket's own code admits one guest; the order number
(`invoiceNumber`) admits everyone on the order not yet in. Registrations
(`WHA-EVT-…`) work too. Check-ins use the website's `verifiedKeys` and
`verifiedTimestamps`; a deal redeemed in the app also records who scanned it.
Redeeming a deal tells the business's inbox (`deal_redeemed`).

`Scan` is `{kind ("deal", "ticket", "registration"), result, ok, title, status,
status_sub, rows: [label, value][], action}`. `result` is `deal` or `ticket`
(can be redeemed: `ok` true and `action` says what the button does, e.g. "Check
in 2 guests"), `used` (deal already redeemed: when and by whom), `tused` (ticket
already checked in), `expired`, or `other` (it belongs to another business:
only the deal or event is shown, not the customer).

The organiser's inbox also gets `tickets_sold` when tickets are bought (app or
website). Refunded orders and cancelled registrations scan as `refunded`, and
the website's check-in refuses them too.

### An organiser's events (`/api/mobile/v1/businesses/:id/events`)

| Purpose | Method | Path | Request / response (`data`) |
|---|---|---|---|
| Events | GET | `/businesses/:id/events` | `?when=upcoming` (default) or `past` (over, cancelled or taken down). Any member. `{items: [{id, title, image, date, when ("Sat 12 Dec · 6:00 pm"), starts_at, ticketing, sales_paused, cancelled, archived, sold, capacity (null: unlimited), checked_in, revenue}]}`. Refunds don't count. |
| Guest list | GET | `/businesses/:id/events/:eventId/guests` | Any member. `{event: {…stats}, guests: [{id, kind ("order", "registration"), name ("Priya S."), tickets ("GA × 2"), quantity, checked_in, status ("not_yet", "partly_in", "in", "refunded"), order, paid, can_refund}]}` |
| Act on an event | POST | `/businesses/:id/events/:eventId/:action` | see below |

| Action | Body | Who | What happens |
|---|---|---|---|
| `message` | `{text}` (≤300) | any member | every guest gets it in their inbox and on their phone (`business_message`); 20 per event (429 `TOO_MANY_MESSAGES`). `{sent}` |
| `pause` / `resume` | — | owner, admin | stops or restarts new ticket sales and registrations, in the app and on the website; tickets sold stay valid. `{sales_paused}` |
| `move` | `{date: YYYY-MM-DD, start_time?: HH:mm, end_time?: HH:mm}` | owner, admin | a new date (a multi-day event keeps its length); guests are told (`event_changed`) and reminded again before the new date. 400 when the new date isn't ahead. `{when, date, told}` |
| `refund` | `{guest_id}` | owner, admin | one order refunded in full (fees included) or one registration cancelled; the places go back on sale, points from it are taken back, and the guest is told. 409 `CHECKED_IN`, `ALREADY_REFUNDED`; 502 `REFUND_FAILED` |
| `cancel` | `{reason?}` | owner, admin | every order refunded in full, open registrations cancelled, the event taken off WHA, guests told with the reason. `{refunded, refund_failed (order ids), registrations_cancelled, told}` |

409 `EVENT_CANCELLED` once cancelled; 409 `EVENT_OVER` to move, refund or
cancel an event that's over. Refunds go back to the card that paid through
Stripe (503 `PAYMENTS_UNAVAILABLE` without it).

### Reminders, waitlists and following

All need sign-in. The scheduled job (`POST /api/cron/notifications`) sends the
notices.

| Purpose | Method | Path | Request / response (`data`) |
|---|---|---|---|
| My state on an event | GET | `/events/:id/me` | `{reminders: {on_sale, before}, waitlists: (option_id \| null)[], tickets: {presale, sale_date, on_sale}, organiser: {id, following, followers} \| null}` |
| Remind me | POST | `/events/:id/remind` | `{kind: "on_sale" (default) \| "before"}`. `on_sale`: when tickets go on sale (409 `ALREADY_ON_SALE` if they are, or aren't sold in WHA); `before`: the day before. 409 `EVENT_STARTED`. `{reminder: {kind, on, sale_date}}` |
| Reminder off | DELETE | `/events/:id/remind?kind=` | `{reminder: {kind, on: false}}` |
| Ticket waitlist | POST | `/events/:id/waitlist` | `{option_id}` (leave out for a full registration). 409 `NOT_SOLD_OUT`; 404 `OPTION_NOT_FOUND`. `{waitlist: {option_id, on}}` |
| Leave it | DELETE | `/events/:id/waitlist?option_id=` | |
| Wait for a full time | POST | `/services/:id/waitlist` | `{start_time}` as the slot list gives it. 409 `SLOT_AVAILABLE` (book it), `TOO_MANY_WAITLISTS` (20 at once), the business's booking refusals. `{waitlist: {service_id, start_time, on}}` |
| Stop waiting | DELETE | `/services/:id/waitlist?start_time=` | |
| Everything I'm waiting on | GET | `/me/alerts` | `{events: [{kind, event: {id, title, image}, option: {id, name} \| null}], times: [{service: {id, name}, business_id, start_time}]}` |
| Following | GET | `/following` | `{items: [{id, name, slug, image, city}]}` |
| Follow state | GET | `/following/:businessId` | `{business_id, following, followers}`; 404 `BUSINESS_NOT_FOUND` when not live |
| Follow | PUT | `/following/:businessId` | same response; safe to repeat |
| Unfollow | DELETE | `/following/:businessId` | same response |

Notices: `tickets_on_sale` (once, when any ticket type is released),
`event_reminder` the day before (to ticket holders, registered guests and
people who asked), `waitlist_open` (everyone waiting hears at once; nothing is
held for them), and `new_event_followed` (to followers, once per event, for
events added in the last 48 hours by a live business). A waitlist or reminder
is used up once its notice goes out.

### Reward points (`/api/mobile/v1/me/points`)

100 points = A$1. A person earns 1 point per A$1 paid for tickets (app or
website) and for bookings paid in the app, usable once the event or booking
is over; and 50 points for their first review of a place (reviews already
require a completed booking). `POST /api/review` now answers with
`points_awarded`. WHA pays for points used, so businesses get their full
price. Points from something cancelled are taken back; points used on
something refunded come back.

`GET /me/points` → `{balance, pending, balance_value (A$), history: [{id, kind
("earned", "pending", "used"), pts (negative when used), title, sub, date,
lands_at}]}`. A `points_landed` notice goes out when points from a booking or
tickets become usable.

### Saved cards (`/api/mobile/v1/me/payment-methods`)

Stripe keeps the cards on a Stripe customer made for the person the first
time they add one; WHA stores only the customer id. 503
`PAYMENTS_UNAVAILABLE` when Stripe isn't set up.

| Purpose | Method | Path | Response (`data`) |
|---|---|---|---|
| My cards | GET | `/me/payment-methods` | `{cards: [{id, brand, last4, exp_month, exp_year, default, wallet}]}` |
| Add a card | POST | `/me/payment-methods/setup` | 201 `{setup_intent_client_secret, customer_id, ephemeral_key, publishable_key}`: open the payment sheet in setup mode with these. 403 `GUEST_ACCOUNT` for guest accounts. |
| Make default | POST | `/me/payment-methods/:id/default` | `{cards}` |
| Remove | DELETE | `/me/payment-methods/:id` | `{cards}`; 404 `CARD_NOT_FOUND` (also for someone else's) |

### Privacy & security (`/api/mobile/v1/me/security`, passkeys, data download)

The app's Privacy & security page. All bearer, except the four `/auth/*` rows.

| Purpose | Method | Path | Request | Response (`data`) |
|---|---|---|---|---|
| Summary | GET | `/me/security` | — | `{email, has_password, two_step, passkeys: [{id, name, created_at, last_used_at, synced}], passkeys_available}`. `has_password` is false for a Google/Apple account that hasn't set one. |
| Change password | POST | `/me/password` | `{current_password, new_password, deviceId?, platform?}` (no `current_password` when `has_password` is false) | `{accessToken, refreshToken, expiresIn, created}`. Every refresh token is revoked and this device gets a new pair. 400 `WRONG_PASSWORD`, `WEAK_PASSWORD` (under 8 characters), `SAME_PASSWORD`. The person is emailed. |
| Two-step off | PATCH | `/me/security` | `{two_step: false, password}` | the summary, `pending: null` |
| Two-step on, step 1 | PATCH | `/me/security` | `{two_step: true, password}` | the summary with `pending: {challenge_id, email}`: a 6-digit code was emailed. 400 `WRONG_PASSWORD`, `NO_PASSWORD`; 502 `EMAIL_FAILED`. |
| Two-step on, step 2 | PATCH | `/me/security` | `{two_step: true, challenge_id, code}` | the summary (`two_step: true`). 400 `CODE_INCORRECT`, `CODE_EXPIRED`, `TOO_MANY_ATTEMPTS`. |
| Log in with two-step on | POST | `/auth/login` | as before | `{two_step_required: true, challenge_id, email}` and **no tokens**; `email` is partly hidden. |
| Finish that log in | POST | `/auth/two-step` | `{challenge_id, code, deviceId?, platform?}` | the normal log in answer. Codes last 10 minutes, five tries each. |
| New code | POST | `/auth/two-step/resend` | `{challenge_id}` | `{challenge_id, email}`; 429 `TOO_MANY_CODES` after four sends. |
| Add a passkey, step 1 | POST | `/me/passkeys/options` | — | `{challenge_id, options}`: `options` is WebAuthn creation options (JSON) for the phone's passkey prompt. 503 `PASSKEYS_UNAVAILABLE`, 400 `TOO_MANY_PASSKEYS` (ten). |
| Add a passkey, step 2 | POST | `/me/passkeys` | `{challenge_id, response, name?}` (`response`: what the prompt returned) | 201, the summary. 400 `PASSKEY_EXPIRED`, `PASSKEY_INVALID`; 409 `PASSKEY_EXISTS`. |
| Remove a passkey | DELETE | `/me/passkeys/:id` | — | the summary; 404 `PASSKEY_NOT_FOUND` |
| Passkey log in, step 1 | POST | `/auth/passkey/options` | — | `{challenge_id, options}` (WebAuthn request options; no account named, the phone offers the passkeys it holds) |
| Passkey log in, step 2 | POST | `/auth/passkey` | `{challenge_id, response, deviceId?, platform?}` | the normal log in answer. 401 `PASSKEY_UNKNOWN` (removed from the account). No two-step code is asked for. |
| Download my data | POST | `/me/data-export` | — | `{sent: true, email}`: a JSON file of the person's account, bookings, tickets, registrations, reviews, saved items, follows, deals, points, alerts and waitlists is emailed to them. 429 `EXPORT_TOO_SOON` within an hour (`meta.retry_in_minutes`); 403 `GUEST_ACCOUNT`. |

Two-step verification covers **password log in in the app only**. The website's
log in (NextAuth) does not ask for the code yet, and neither does Google/Apple
sign-in or a passkey. Resetting a forgotten password still ends in `/auth/login`,
so it asks for the code too.

Passkeys need the domain to name the app: `/.well-known/apple-app-site-association`
and `/.well-known/assetlinks.json` are served from `APPLE_TEAM_ID` and
`ANDROID_APP_CERT_SHA256` (see DEPLOY.md). Until one is set, `passkeys_available`
is false and the passkey routes answer 503.

### Error codes

Every `error` object may carry an optional `code` alongside `message` — a stable,
machine-readable string the client can switch on without parsing prose.

| Code | HTTP status | Meaning |
|---|---|---|
| `ACCOUNT_BLOCKED` | 403 | The credential (session or bearer token) is valid and identifies a real account, but that account has `isblocked:true`. The client should show a "your account has been blocked" message, not prompt for re-login. |
| `ACCOUNT_NOT_FOUND` | 401 | The credential identifies a user id that no longer resolves to a usable account — either genuinely doesn't exist, or resolves to one with `deletedAt` set (anonymized via `DELETE /me`). The client should clear stored tokens and treat this as "not logged in". |
| `TOKEN_INVALID` | 401 | No bearer token was presented, or the one presented is malformed, unsigned, or expired. The client should attempt `/auth/refresh`, and if that also fails, clear tokens and prompt for login. |

`GET/DELETE /me` and `POST /auth/refresh` always return these on rejection,
regardless of caller. The following **8 of the original 11 Phase 1 consumer-swapped
routes** now also return `{message,code}` on this list **when the caller used a
bearer token** — `GET/PATCH /api/user/profile`, `POST /api/user/update`,
`GET/POST /api/event/redeem`, `POST /api/favroite` / `GET /api/favroite`,
`GET /api/tickets`, `POST /api/review`, `PATCH /api/review/edit/[id]`,
`POST /api/review/delete/[id]`. Each keeps its own historical top-level key name
(`error` for most; `message` where that route always used `message` — see each
route's existing shape) — only the *value* upgrades from a bare string to
`{message,code}`, and only on the bearer path.

**The web session-cookie path for all 8 is byte-identical to before Phase A** — a
missing/invalid web session still gets that route's original plain response, never a
coded one; coded errors only ever appear when `Authorization: Bearer` was actually
presented and rejected (`getAuthUserDetailed(req).viaBearer === true`).

**Not touched, unchanged from Phase 1**: `event/ticket/hold`, `event/ticket/purchase`
(both intentionally guest-allowed, never reject on missing auth), and
`event/ticket/hold/release` (its 403 is an ownership mismatch, not an auth-rejection
reason — ships its own error shape, unrelated to this code list).

---

## Events & Tickets

This is the deepest, most-recently-built area of the codebase (this session built the
guest checkout, ticket holds, and business scanning/reports on top of it).

| Purpose | Method | Path | Auth | Notes |
|---|---|---|---|---|
| List/search events | GET | `/api/event/getallevent` | — | Query params (from `useGetAllEvents`, `services/event.service.ts:148-177`): `category, search, city, community, from, to, lat, lng, radius`. Returns `ApiResponseType<Event[]>`. Geo-radius search implies a `$geoNear`/2dsphere query — same pattern as `User.geo` (`Auth.model.ts:83`) and likely `Event.geo`. |
| Get single event | GET | `/api/event/single-event/[id]` | — | Path param is the **slug** (lowercased, non-alphanumeric stripped — see `components/Event/SingleEventPage.tsx`), not the Mongo `_id`. Returns `ApiResponseType<Event>` with `reviews: ReviewType[]` embedded. |
| Get event for edit form | GET | `/api/event/single-event-for-form/[id]` | 🔒 | Business-only variant (raw, unformatted for the edit form). |
| Create event | POST | `/api/event` | 🔒 | `FormData` — see field list in `app/api/event/route.ts` (title, description, venue, city, community, category, location, location_tba, email, phone_number, website_link, dateRange(json), price_category, ticket_link, options(json), promo_codes(json), event_rules, refund_policy, host_name, support_details, startTime, endTime, latitude, longitude, registration_capacity, max_tickets_per_request, show_remaining_tickets, image file). |
| Edit event | PATCH | `/api/event/edit/[id]` | 🔒 | Same field set. **Important**: merges `options[].sold`/`promo_codes[].used` by `_id` rather than blindly overwriting — a naive full-array replace would zero out real sales counters (a bug this session fixed). A mobile edit screen must send existing option/promo `_id`s back, not just names, or it will silently create duplicates. |
| Archive event | POST | `/api/event/archive/[id]` | 🔒 | Business rule (added this session): can only archive once the event has ended AND (if any ticket was ever sold) not before then — see `06-features-and-business-logic.md`. |
| Delete event | POST/DELETE | `/api/event/delete/[id]` | 🔒 | ⚠️ UNVERIFIED exact HTTP verb — `services/event.service.ts` has this commented out (`useDeleteEvent`, lines 194-203); not currently called from the UI. |
| Price + hold a cart (web) | server action | `getEventTicketPaymentIntent` in `app/actions/eventTicketStripe.tsx` | — (guests allowed) | Web's Server Action — now a thin wrapper over `priceEventTickets` in `server/lib/eventTicketPricing.ts` (extracted verbatim in Phase A, zero behavior change). Re-derives pricing server-side: `serviceFee = quantity * $2.00`, `surcharge = 2.5% of (ticketTotal+serviceFee)`, creates/updates a Stripe PaymentIntent, returns `{ clientSecret, paymentIntentId, invoiceNumber, items[], ticketTotal, serviceFee, surcharge, totalToPay, promoApplied }`. |
| Price + hold a cart (mobile) | POST | `/api/mobile/v1/event/ticket/price` | — (guests allowed; rate-limited 30/min, keyed by user id when known else IP) | **New in Phase A/2** — the mobile-callable REST equivalent of the Server Action above; calls the exact same `priceEventTickets` function, so pricing is byte-identical between web and mobile. Body `{eventId, items:[{optionId,quantity}], promoCode?, previousPaymentIntentId?}`. `getAuthUser(req)` is called only so the rate limiter can key by user id — pricing itself never trusts or requires caller identity; buyer identity is only ever attached later, at finalize (`POST /api/event/ticket/purchase`). Response `data` is the same `EventTicketPricing` shape as the Server Action's return value. **Points:** send `use_points: true` (signed in) to pay part with reward points (100 = A$1, leaving at least A$0.50 on the card); the response then adds `pointsUsed` and `pointsValue`, and `totalToPay` is what the card pays. The points are held until the purchase is finished (then spent), freed when re-pricing, and returned by the scheduled job if the payment never happens; refunds give them back. Points are earned on what the card paid. |
| Hold tickets | POST | `/api/event/ticket/hold` | — (guests allowed) | Body `{ eventId, items:[{optionId,quantity}], paymentIntentId }`. Idempotent per `paymentIntentId` (repeat calls don't reset the 5-minute timer). Validates `capacity - sold - held >= quantity` per option inside a Mongo transaction; increments `held`; creates a `TicketHold` doc (TTL index, `expiresAt`). Response `{ success, expiresAt }`. Errors: `` `Only ${remaining} ${name} ticket(s) available right now` `` / `` `${name} tickets are not available right now` ``. |
| Release a hold | POST | `/api/event/ticket/hold/release` | — | Body `{ paymentIntentId }`. No session required — the `paymentIntentId` itself is treated as a bearer secret for release authorization (only the client holding that ID would know it). Decrements `held`, deletes the `TicketHold` doc. |
| Finalize purchase | POST | `/api/event/ticket/purchase` | — (guests allowed) | Body `{ eventId, paymentIntentId, guestInfo?: { name, email, phone } }`. **Idempotency check runs first** (returns the same result if `paymentIntentId` already has a purchase — safe to retry). If no session and no `guestInfo`, 400 `{ error, code: "GUEST_INFO_REQUIRED" }`. Verifies the Stripe PaymentIntent succeeded, re-derives pricing, consumes the hold (or falls back to a raw capacity check if the hold expired), creates the `EventTicketPurchase`, emails tickets, and — for a brand-new/passwordless guest account — mints an auto-login session cookie (see `05-auth-and-user.md`). Response: `{ success, purchaseId, invoiceNumber, items:[{optionName,codes}], signedIn, receipt?: {...} }` — `receipt` (added this session) carries everything needed to render a post-payment ticket page without another authenticated call: event summary, itemized `items` (with `uniqueKeys`), `ticketTotal, serviceFee, surcharge, totalAmount, promoCode, createdAt, holderName`. |
| List purchases (business) | GET | `/api/event/ticket/purchase?eventId=` | 🔒 | Business-scoped: `EventTicketPurchase.find({business: session.user.id})`, `.populate("event").populate("user","name email")`. `eventId` query param optional (filters to one event). |
| Send invoice email | POST | `/api/event/ticket/purchase/[purchaseId]/send-invoice` | 🔒 | Re-sends the invoice email for an existing purchase. |
| Redeem a free ("registration") ticket | POST | `/api/event/redeem` | 🔒 | Body `{ eventId, userId, business }`. For `price_category: "registration"` events — generates a `uniqueKey`, response `{ success, uniqueKey }`. |
| List my redemptions | GET | `/api/event/redeem` | 🔒 | Current user's registration-ticket redemptions. |
| List redemptions for my business | GET | `/api/event/redeem/get-business` | 🔒 | Business-scoped. |
| Scanner/manual verify | GET/POST | `/api/event/verify`, `/api/event/verify/[id]`, `/api/event/verify/manual` | 🔒 | Verifies a scanned QR code or manual status change; scoped so a business can only verify tickets for events it created. Case-insensitive code matching (a bug fixed this session — legacy mixed-case codes are backfilled on read). Manual status change writes a per-code `verifiedTimestamps` entry rather than a single shared `verifiedAt`, so changing one ticket's status never corrupts another ticket's displayed check-in time (also a fix from this session). |
| List tickets for a session | GET | `/api/tickets` | 🔒 | Merges deal redemptions + event redemptions + event ticket purchases into one array for the logged-in user's "My tickets" screen. |

### Pricing formulas (re-derive these exactly — do not trust client input)
- `serviceFee = totalQuantity * 2.00` (AUD, flat per ticket)
- `surcharge = (ticketTotal + serviceFee) * 0.025` (2.5% card surcharge)
- `totalToPay = ticketTotal + serviceFee + surcharge`
- A promo code discounts `unitPrice` by `discount_percentage`% on each matching option
  (`applicable_options` empty ⇒ applies to every option in the event).
- The finalize route **compares `paymentIntent.amount` (cents) to the re-derived
  total** and 400s on any mismatch — a mobile client must never assume it can pass a
  price; it only ever supplies `eventId` + `items` and reads back the authoritative price.

---

## Deals

| Purpose | Method | Path | Auth | Notes |
|---|---|---|---|---|
| List all deals (public browse) | GET | `/api/deals/get-all` | — | Query: `category, search, from, to, city`. |
| List my deals (business) | GET | `/api/deals` | 🔒 | |
| Create/update deal | POST/PATCH | `/api/deals` / `/api/deals/edit/[id]` | 🔒 | `FormData`, image upload. |
| Get single deal | GET | `/api/deals/single-deal/[id]` | — | |
| Delete deal | POST | `/api/deals/delete/[id]` | 🔒 | |
| Redeem a deal | POST | `/api/deals/redeem` | 🔒 | Body `{ dealId, userId, business, paymentIntentId?, quantity? }` — deals can apparently also be paid (`paymentIntentId`/`quantity` present) ⚠️ UNVERIFIED whether deal purchase uses the same Stripe pattern as events; not traced this pass. Response `{ success, uniqueKey, paymentIntentId? }`. |
| Redeem multiple | POST | `/api/deals/redeem/multiple` | 🔒 | Same shape, presumably a quantity > 1 path — ⚠️ UNVERIFIED how this differs from passing `quantity` to the single endpoint above. |
| List my redemptions | GET | `/api/deals/redeem` | 🔒 | |
| Get redemptions for one deal (business) | GET | `/api/deals/redeem/single/[id]` | 🔒 | |
| Verify a redemption code | POST | `/api/deals/verify` | 🔒 | Business scanning/manual verify, mirrors event verify. |

---

## Business directory & profile

| Purpose | Method | Path | Auth | Notes |
|---|---|---|---|---|
| Search/list businesses | GET | `/api/business` | — | Query (from `useGetBusiness`, `services/business.service.ts:49-68`): `category, search, service, city, community, lat, lng, radius, swLat, swLng, neLat, neLng` — supports both radius search and a bounding-box (`sw*/ne*`) search, i.e. map-viewport search. Returns `ApiResponseType<UserBusinessType[]>`. |
| List all businesses (no filters) | GET | `/api/business` (no params) | — | `useGetALLBusiness` calls the same endpoint with an empty query. |
| Single business (public) | GET | `/api/business/single/[id]` | — | |
| Single business (dashboard) | GET | `/api/business/getwithid/[id]` | 🔒 | |
| Get/update operating hours | GET/POST | `/api/business/operating-hours` | 🔒 | |
| Get operating hours (public, by id) | GET | `/api/business/operating-hours/get-single/[id]` | — | |
| Update business type | POST | `/api/business/businesstype` | 🔒 | `{ business_type: "employee_based" \| "item_based" }` |
| Update ABN | POST | `/api/business/abn` | 🔒 | `{ abn_number }` |
| Business profile | GET/PATCH | `/api/business/profile` | 🔒 | |
| Business settings | GET/PATCH | `/api/business/settings` | 🔒 | |
| ~~Complete business profile (post-signup)~~ | ~~POST~~ | ~~`/api/profile-complete-business`~~ | | Removed: nothing called it, and it let any signed-in user turn their account into a business. Businesses are now created as `Business` records owned by a person (`server/models/Business.model.ts`). |
| Business dashboard stats | GET | `/api/business-dashboard` | 🔒 | `{ dailyStats:[{date,appointments,sales}], totalAppointments, totalSales, recentBookings, upcomingBookings, todayBookings }` |
| General dashboard (user) | GET | `/api/dashboard` | 🔒 | `{ favorite?, deals? }` |
| Dashboard search | GET | `/api/dashboard/search` | 🔒 | ⚠️ UNVERIFIED query params/shape — not traced this pass. |

---

## Bookings (services/appointments)

| Purpose | Method | Path | Auth | Notes |
|---|---|---|---|---|
| List services | GET | `/api/services?business_id=` | — for browse / 🔒 for `/api/services/user` | `business_id` optional query param. |
| Single service | GET | `/api/services/single/[id]` | — | |
| My services (business) | GET | `/api/services/user` | 🔒 | |
| Create/update service | POST | `/api/services` / `/api/services/single/[id]` | 🔒 | Also used for the `is_active` toggle (partial `{ is_active }` body to the single-service POST). |
| Delete service | DELETE | `/api/services/single/[id]` | 🔒 | |
| Assign employees to service | POST | `/api/services/assign-employee` | 🔒 | `{ serviceId, employeeId: string[] }` |
| Available slots | GET | `/api/bookings/available-slots` | — | Query: `service_id, date, business_id?, duration_minutes, employee_id?, timezone`. Response `{ success, count, available_slots: string[], slot_remaining?: Record<string,number> }` (the latter only for `resource_based` services). |
| Create a booking lock (hold a slot) | POST | `/api/bookings/lock` | 🔒 (⚠️ inferred — not traced; `useCreateBookingLock` implies session context via `user_id`) | Body: `BookingLockPayload{ business_id, service_id, employee_id, start_time, timezone, inventory_quantity, items:[{service_id,quantity,multiplier}] }`. Response `{ success, lock_id, total_price }`. |
| Confirm booking | POST | `/api/bookings` | 🔒 | Body `{ lock_id, start_time, service_id, items, idempotency_key?, employee_id? }` (per the actual route read — the client type `BookingPayload` in `services/booking.service.ts:88-102` is narrower than what the route reads; ⚠️ treat the route, `app/api/bookings/route.ts:32-388`, as authoritative). **Creates the booking directly with `payment_status: "pending"` — does not itself call Stripe.** Re-validates the lock, re-derives price/duration server-side from `Service`/`Employee` overrides, runs concurrency checks (employee double-booking, resource capacity peak-usage, group-session slot capacity), sends confirmation emails, creates a business `Notification`. Response 201 `{ success, message, data: Booking }`, or 409 for `SLOT_TAKEN`/`OUT_OF_STOCK`. |
| List my bookings (business) | GET | `/api/bookings` | 🔒 | Despite the name, filters `Booking.find({business_id: session.user.id})` — i.e. this is the **business's own bookings**, not a consumer's. |
| List my bookings (consumer) | GET | `/api/bookings/user` | 🔒 | **Confirmed** (`components/Dashboard/UserBookings/UserBookings.tsx:755`) — this is the real consumer "my bookings" endpoint. Response `{ data: BookingRecord[] }`. |
| Cancel a booking (consumer) | PATCH | `/api/bookings/user/[id]` | 🔒 | Body `{ action: "cancel" }` (`UserBookings.tsx:774-777`) — the same route likely supports other `action` values; only `cancel` was observed. |
| Single booking | GET/PATCH | `/api/bookings/[id]` | 🔒 | |
| Update booking status | PATCH | `/api/bookings/status` | 🔒 | `{ bookingId, newStatus, notes }` |
| Today's bookings | GET | `/api/bookings/today` | 🔒 | |
| Verify a booking (QR/manual, presumably) | POST | `/api/bookings/verify` | 🔒 | ⚠️ UNVERIFIED — not traced this pass, inferred from naming parallel to event/deal verify. |
| Calendar view | GET | `/api/calendar/bookings`, `/api/calendar/appointments` | 🔒 | `start_date, end_date, timezone` query params. |
| ~~Hosted Stripe Checkout for bookings~~ | POST | `/api/checkout-session` | — | ⚠️ **Likely dead/legacy code** — computes price from a **hardcoded `basePrice = 50.0`** (`app/api/checkout-session/route.ts:32`, comment: "Replace with your service db price logic if dynamic") rather than the real service price. The live booking-creation path (`POST /api/bookings` above) does not call this route or go through Stripe at all — it creates the booking as `payment_status: "pending"` directly. Its paired webhook (`app/api/webhooks/stripe/route.ts`) still listens for `checkout.session.completed` and would create a *second*, differently-shaped `Booking` document if ever triggered. **Do not model mobile booking-payment on this route** — flagged as a blocker-priority question in `99-open-questions.md`/`12-mobile-gap-report.md`: is online payment for bookings intentionally deferred to in-person, or is this an incomplete feature? |

**A business's booking rules** (from `PATCH /api/mobile/v1/businesses/:id`)
apply to `available-slots`, its batch form and `lock`:

- Only businesses the public can see, not blocked, take bookings. Otherwise
  slots answer 404 `{code: "BUSINESS_UNAVAILABLE"}` and the batch gives that
  service no times.
- `booking_model: "listed"`: slots answer 409 `{code: "BOOKINGS_ELSEWHERE",
  booking_link}` (show the link instead of a calendar).
- Times sooner than `min_notice_minutes`, later than `book_ahead_days` from
  now, or inside a pause are left out. `lock` refuses them with 409 `TOO_SOON`,
  `TOO_FAR_AHEAD` or `BOOKINGS_PAUSED` (it allows 10 minutes' slack on the
  notice, as the list may be a few minutes old).
- Start times are `slot_interval_minutes` apart.
- With `customers_pick_member: false`, a requested `employee_id` is ignored
  and any free team member is used.

Businesses carried over from legacy accounts start with the rules the website
always applied: no minimum notice, no limit ahead, 10-minute steps.

---

## Employees, resources, scheduling (business-side; light coverage — lower mobile priority)

| Purpose | Method | Path | Auth |
|---|---|---|---|
| List/create employees | GET/POST | `/api/employees` | 🔒 |
| Single/update/delete employee | GET/POST/DELETE | `/api/employees/[id]` | 🔒 |
| Employee weekly schedule | PATCH | `/api/employees/[id]/schedule` | 🔒 |
| Time off (list/create) | GET/POST | `/api/employees/time-off` | 🔒 |
| Time off (delete) | DELETE | `/api/employees/time-off/[id]` | 🔒 |
| Shift overrides (list/upsert) | GET/POST | `/api/employees/shift-overrides` | 🔒 |
| Shift override (delete) | DELETE | `/api/employees/shift-overrides/[id]` | 🔒 |
| Resource overrides (list/upsert/delete) | GET/POST/DELETE | `/api/resources/overrides` | 🔒 |
| Resource schedule | PATCH | `/api/resources/[id]/schedule` | 🔒 |
| Categories (inventory-style, list/create/update/delete) | GET/POST/PATCH/DELETE | `/api/categories`, `/api/categories/[id]` | 🔒 |
| Clients list / detail | GET | `/api/clients`, `/api/clients/[id]` | 🔒 | `q` search param on list. |
| Inventory categories/services | GET/POST | `/api/... ` (component-level `/api/inventory` per `services/inventory.service.ts` — ⚠️ that literal path was not found in the `app/api/**/route.ts` glob; likely nested under `/api/services` or renamed — **treat as unverified**, flagged in `99-open-questions.md`) | 🔒 |

---

## Reviews, favorites, notifications, profile

| Purpose | Method | Path | Auth | Notes |
|---|---|---|---|---|
| List reviews for a business | GET | `/api/review?business_id=` | — | |
| Create/update review | POST/PATCH | `/api/review` / `/api/review/edit/[id]` | 🔒 | `{ business_id, rating, comment, review_id? }` |
| Delete review | POST | `/api/review/delete/[id]` | 🔒 | |
| Reply to a review (business) | POST | `/api/review/reply/[id]` | 🔒 | `{ reply: string }` |
| Add/remove favorite | POST | `/api/favroite` | 🔒 | `{ item_id, item_type: "Event"\|... }` — toggles; ⚠️ inferred toggle vs. separate add/remove verbs, not traced. |
| List my favorites | GET | `/api/favroite` | 🔒 | `{ events, deals, services, business }` |
| Notifications (list) | GET | `/api/notifications` | 🔒 | |
| Single notification (read/delete) | GET/PATCH/DELETE | `/api/notifications/[id]` | 🔒 | |
| Profile (view/update) | GET/PATCH | `/api/user/profile`, `/api/user/update`, `/api/edit-profile` | 🔒 | ⚠️ three routes touch the same data — see `05-auth-and-user.md`. |
| Delete account | POST | `/api/delete-profile` | 🔒 | |
| Upload profile pic | POST | `/api/upload-profile-pic` | 🔒 | `FormData{ image }` → `{ url }` |
| Landing page data | GET | `/api/landing?city=` | — | Aggregated homepage data (featured events/deals/businesses by city) — shape not traced. |
| Categories (public taxonomy) | GET | `/api/categories` | — | Note: same path family as the business-scoped inventory categories above but likely a different, public route — ⚠️ UNVERIFIED whether these are the same handler with conditional scoping or two different concerns sharing a name. |

---

## Sanatan Samaj (community org vertical)

| Purpose | Method | Path | Auth |
|---|---|---|---|
| Donate | POST | `/api/sanatansamaj/donate` | ⚠️ unverified |
| Community events | GET/POST | `/api/sanatansamaj/event` | ⚠️ unverified |
| Membership | GET/POST | `/api/sanatansamaj/membership` | ⚠️ unverified |

Not traced this pass — low priority for a first mobile release unless the team says
otherwise (flag in `99-open-questions.md`).

---

## Super-admin (platform operator — likely out of scope for v1 mobile)

| Purpose | Method | Path | Auth |
|---|---|---|---|
| List/manage businesses | GET/DELETE | `/api/super-admin/business`, `/business/delete/[id]` | 🔒role (super-admin) |
| Block/unblock | POST | `/api/super-admin/business/block/[id]` | 🔒role |
| Verify business | POST | `/api/super-admin/business/update-verify/[id]` | 🔒role |
| List users | GET | `/api/super-admin/users` | 🔒role |
| List/manage events | GET/DELETE | `/api/super-admin/events`, `/events/[id]` | 🔒role |
| List/manage deals | GET/DELETE | `/api/super-admin/deals`, `/deals/[id]` | 🔒role |
| Sponsor a business/event | POST | `/api/super-admin/sponsor`, `/sponsor/event` | 🔒role |

## Infrastructure / webhooks (not app-facing)

| Purpose | Method | Path | Notes |
|---|---|---|---|
| Stripe webhook | POST | `/api/webhooks/stripe` | Signature-verified with `STRIPE_WEBHOOK_SECRET` (WHA's account) or `STRIPE_CONNECT_WEBHOOK_SECRET` (the Connect endpoint, for events from businesses' payout accounts). Handles `checkout.session.completed` (the booking hosted-checkout flow that appears to be dead — see above), `payment_intent.succeeded` for event tickets (a safety net: the event-ticket flow finalizes synchronously via `confirmPayment({redirect:"if_required"})` + `POST /api/event/ticket/purchase`), `identity.verification_session.*` (owner ID checks) and `account.updated` (payout accounts). For the last two the current state is read back from Stripe, so out-of-order events do no harm; a failure answers 500 so Stripe retries. |
| One-off geo backfill | POST(?) | `/api/migrate-geo` | Admin/ops utility, not app-facing. |

---

## Pagination

`useFetcher` (`lib/generic.service.tsx:8-37`) defaults every list query to
`{ page: "1", per_page: "10" }` appended as query params, and `ApiResponseType` carries
a matching `pagination: { total_number, count, per_page, current_page, last_page }`
block. This is only meaningful for routes that actually implement server-side paging —
⚠️ UNVERIFIED which specific list routes honor `page`/`per_page` vs. return everything
regardless (several routes read in this pass, e.g. event/deal listing, showed no
`.skip()/.limit()` — treat pagination as **not implemented** on those until proven
otherwise per-route).

## Caching / revalidation

Purely client-side via TanStack Query — no `revalidatePath`/`revalidateTag`,
no `Cache-Control` headers observed on API responses. Mutations call
`queryClient.invalidateQueries({queryKey:[...]})` after success (seen throughout the
components worked on this session). A mobile client should replicate this with its own
React Query (or equivalent) cache and invalidate on the same mutation/queryKey
boundaries — there is no server-driven caching contract to depend on.

## Error handling convention

`lib/action.ts`'s `Post`/`PATCH` throw `new Error(rawResponseBodyText)` on any non-2xx —
i.e. **the raw JSON string**, not a parsed object. Callers that do
`toast.error(error.message)` directly (without `JSON.parse`-ing first) will show raw
`{"error":"..."}` text to the user — a real bug pattern that recurred several times in
this codebase's history (see `components/Stripe/EventCheckOut.tsx`'s
`parseErrorMessage` helper for the correct pattern). **The mobile HTTP client should
always attempt `JSON.parse` on an error body** and fall back to the raw text only if
that fails.

## ⚠️ Mobile compatibility check — see `12-mobile-gap-report.md` for the full table

Quick summary of what's flagged there: the Server Action
(`getEventTicketPaymentIntent`), the entire cookie-only auth model, the dead
`checkout-session`/webhook booking-payment path, the missing consumer-facing
"my bookings" confirmation, and the global unauthenticated IP rate limit (20 req/10s)
are the items most likely to block a straightforward "point the app at these APIs" plan.
