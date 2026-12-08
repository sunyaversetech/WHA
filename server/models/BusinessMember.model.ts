import { Schema, model, models } from "mongoose";

// Who can act for a business, and how. One row per person per business.
//
// Roles (matching the mobile Team screen):
// - owner: everything, including payouts, team roles and closing the business
// - admin: manages the business, but not payouts, ownership or closing it
// - staff: sees their own bookings, can scan tickets and deals
//
// An invite is a row with status "invited", `invite_email` set and `user_id`
// null until the invited person accepts (they may not have an account yet).
// `employee_id` links the member to their bookable profile in `Employee`, when
// customers can book them.

export const MEMBER_ROLES = ["owner", "admin", "staff"] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

export const MEMBER_STATUSES = ["invited", "active", "removed"] as const;
export type MemberStatus = (typeof MEMBER_STATUSES)[number];

const BusinessMemberSchema = new Schema(
  {
    business_id: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    user_id: { type: Schema.Types.ObjectId, ref: "User", default: null },
    role: { type: String, enum: MEMBER_ROLES, required: true },
    status: { type: String, enum: MEMBER_STATUSES, default: "active" },
    invite_email: { type: String, lowercase: true, trim: true, default: null },
    // Only a hash is stored; the raw token goes out in the invite email.
    invite_token_hash: { type: String, default: null, select: false },
    invite_expires_at: { type: Date, default: null },
    // The name the inviter typed, shown until the person accepts.
    invite_name: { type: String, trim: true, default: null },
    // When the invite email last went out (resending is throttled).
    invite_sent_at: { type: Date, default: null },
    invited_by: { type: Schema.Types.ObjectId, ref: "User", default: null },
    joined_at: { type: Date, default: null },
    employee_id: { type: Schema.Types.ObjectId, ref: "Employee", default: null },
  },
  { timestamps: true },
);

// One membership per person per business.
BusinessMemberSchema.index(
  { business_id: 1, user_id: 1 },
  { unique: true, partialFilterExpression: { user_id: { $type: "objectId" } } },
);
// One open invite per email per business.
BusinessMemberSchema.index(
  { business_id: 1, invite_email: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "invited", invite_email: { $type: "string" } },
  },
);
// "Which businesses can this person act for?" (login, /me, account switcher).
BusinessMemberSchema.index({ user_id: 1, status: 1 });

const BusinessMember =
  models.BusinessMember || model("BusinessMember", BusinessMemberSchema);

export default BusinessMember;
