import { Schema, model, models } from "mongoose";

// A collection in What's On ("Free things to do", "Top 10 places to eat").
// Either a rule, worked out near the viewer on every request, or a hand-picked
// list. Ranked collections also show as a numbered list in the feed.
// Managed by super-admins (/api/super-admin/feed/collections); the starting
// set comes from scripts/seed-feed.js.

export const COLLECTION_SORTS = ["soon", "rating", "near", "new", "popular"] as const;
export type CollectionSort = (typeof COLLECTION_SORTS)[number];

const FeedCollectionSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, lowercase: true, trim: true },
    title: { type: String, required: true, maxlength: 60 },
    subtitle: { type: String, maxlength: 120, default: "" },
    image: { type: String, default: null },
    // Names the app maps to its own icon and tile colour.
    icon: { type: String, maxlength: 30, default: null },
    color: { type: String, maxlength: 30, default: null },
    kind: { type: String, enum: ["rule", "manual"], required: true },
    rule: {
      kinds: { type: [{ type: String, enum: ["event", "service"] }], default: undefined },
      categories: { type: [String], default: undefined },
      free_only: { type: Boolean, default: false },
      in_app_only: { type: Boolean, default: false },
      sort: { type: String, enum: COLLECTION_SORTS, default: "soon" },
    },
    // Hand-picked items, in order (kind "manual").
    items: {
      type: [
        new Schema(
          {
            kind: { type: String, enum: ["event", "service"], required: true },
            id: { type: Schema.Types.ObjectId, required: true },
            note: { type: String, maxlength: 80, default: "" },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    limit: { type: Number, default: 20, min: 1, max: 50 },
    ranked: { type: Boolean, default: false },
    // Lower-case city names it shows in; empty shows it everywhere.
    cities: { type: [String], default: [] },
    position: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

FeedCollectionSchema.index({ active: 1, position: 1 });

const FeedCollection = models.FeedCollection || model("FeedCollection", FeedCollectionSchema);

export default FeedCollection;
