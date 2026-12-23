import { Schema, model, models } from "mongoose";

// A hand-picked card in the What's On "Featured" carousel, set by a
// super-admin (/api/super-admin/feed/placements). When fewer than a carousel's
// worth are active, the feed fills the rest from sponsored events and
// businesses, new businesses and businesses with a live deal.

export const PLACEMENT_TAGS = ["featured", "new", "sponsored", "app_deal"] as const;
export type PlacementTag = (typeof PLACEMENT_TAGS)[number];
export const PLACEMENT_KINDS = ["event", "service"] as const;
export type PlacementKind = (typeof PLACEMENT_KINDS)[number];

const FeedPlacementSchema = new Schema(
  {
    tag: { type: String, enum: PLACEMENT_TAGS, required: true },
    // "service" is a business listing (the app's Services tab).
    kind: { type: String, enum: PLACEMENT_KINDS, required: true },
    item_id: { type: Schema.Types.ObjectId, required: true },
    // One short line under the title ("Free · bring a candle").
    pitch: { type: String, maxlength: 80, default: "" },
    // Lower-case city names it shows in; empty shows it everywhere.
    cities: { type: [String], default: [] },
    starts_at: { type: Date, default: null },
    ends_at: { type: Date, default: null },
    position: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
    created_by: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

FeedPlacementSchema.index({ active: 1, position: 1 });

const FeedPlacement = models.FeedPlacement || model("FeedPlacement", FeedPlacementSchema);

export default FeedPlacement;
