import { Schema, models, model } from "mongoose";
import "./Business.model"; // registers the "Business" ref target

const EventSchema = new Schema({
  title: { type: String },
  description: { type: String },
  date: { type: Date, index: true },
  dateRange: {
    from: { type: String, index: true },
    to: { type: String, index: true },
  },
  // The business running the event (Business._id; legacy businesses keep their old account id).
  user: { type: Schema.Types.ObjectId, ref: "Business" },
  email: { type: String, required: false },
  phone_number: { type: String, required: false },
  website_link: { type: String, required: false },
  location: { type: String },
  location_tba: { type: Boolean, default: false },
  price_category: { type: String },
  venue: { type: String },
  category: { type: String },
  category_name: { type: String },
  city: { type: String },
  city_name: { type: String },
  image: { type: String },
  latitude: { type: Number },
  longitude: { type: Number },
  geo: {
    type: {
      type: String,
      enum: ["Point"],
      default: "Point",
    },
    coordinates: {
      type: [Number],
      default: undefined,
    },
  },
  ticket_link: { type: String },
  ticket_price: { type: Number },
  max_quantity: { type: Number },
  sold_quantity: { type: Number, default: 0 },
  registration_capacity: { type: Number },
  registration_sold: { type: Number, default: 0 },
  max_tickets_per_request: { type: Number, default: 10 },
  show_remaining_tickets: { type: Boolean, default: true },
  options: {
    type: [
      {
        name: { type: String },
        release_date: { type: String },
        close_date: { type: String },
        price: { type: Number },
        capacity: { type: Number },
        sold: { type: Number, default: 0 },
        held: { type: Number, default: 0 },
      },
    ],
    default: undefined,
  },
  promo_codes: {
    type: [
      {
        code: { type: String },
        discount_percentage: { type: Number },
        limit: { type: Number },
        used: { type: Number, default: 0 },
        applicable_options: { type: [String], default: undefined },
      },
    ],
    default: undefined,
  },
  event_rules: { type: String },
  refund_policy: { type: String },
  host_name: { type: String },
  support_details: { type: String },
  startTime: { type: String },
  endTime: { type: String },
  community: { type: String },
  community_name: { type: String },
  isSponsor: { type: Boolean, default: false },
  // Indexed: every event detail page looks this up (Event.findOne({ slug }))
  // — without an index this was a full collection scan on every page view.
  slug: { type: String, index: true },
  archived: { type: Boolean, default: false },
  // When the organiser's followers were told about this event (app).
  followers_notified_at: { type: Date, default: undefined },
  // The organiser stopped new ticket sales (existing tickets stay valid).
  sales_paused: { type: Boolean, default: undefined },
  // Cancelled by the organiser in the app: everyone was refunded.
  cancelled_at: { type: Date, default: undefined },
  // Messages the organiser sent its guests from the app (count only).
  guest_messages_sent: { type: Number, default: undefined },
}, { timestamps: true });

// 2dsphere index enables $geoNear aggregation for location-based queries.
EventSchema.index({ geo: "2dsphere" });

// Populate GeoJSON field whenever lat/lng are present on save.
// GeoJSON coordinates are [longitude, latitude] (note the order).
EventSchema.pre("save", async function () {
  if (this.latitude != null && this.longitude != null) {
    this.geo = {
      type: "Point",
      coordinates: [this.longitude, this.latitude],
    };
  }
});

export const Event = models.Event || model("Event", EventSchema);

export default Event;

//   title: z.string().min(2, "Title is required"),
//   price: z.string().min(1, "Price is required"),
//   description: z.string().min(10, "Description must be at least 10 characters"),
//   price_category: z.string().min(2, "Price category is required"),
//   image: z.any().refine((file) => file instanceof File, "Image is required"),
//   venue: z.string().min(2, "Venue is required"),
//   category: z.string().min(2, "Category is required"),
//   date: z.string().min(1, "Date is required"),
//   latitude: z.number().min(-90).max(90),
//   longitude: z.number().min(-180).max(180),
//   location: z.string().min(2, "Location is required"),
//   ticket_link: z.string().optional(),
//   ticket_price: z.string().optional(),
