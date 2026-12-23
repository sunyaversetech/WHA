import mongoose, { Schema } from "mongoose";

// A business's page activity per day (Sydney date), counted from the app:
// c.view, c.website, c.call, c.directions, c.book_tap; src.<where views came
// from>; h.<hour> views by hour. Each person counts once per day per kind.

const BusinessStatSchema = new Schema(
  {
    business_id: { type: String, required: true },
    date: { type: String, required: true },
    c: { type: Schema.Types.Mixed, default: {} },
    src: { type: Schema.Types.Mixed, default: {} },
    h: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: false, minimize: false },
);
BusinessStatSchema.index({ business_id: 1, date: 1 }, { unique: true });

const BusinessStat = mongoose.models.BusinessStat || mongoose.model("BusinessStat", BusinessStatSchema);
export default BusinessStat;

// One row per person, business, kind and day, so repeats don't count. Rows
// go after two days.
const StatSeenSchema = new Schema({
  _id: { type: String },
  at: { type: Date, default: Date.now, expires: 2 * 86_400 },
});
export const StatSeen = mongoose.models.StatSeen || mongoose.model("StatSeen", StatSeenSchema);
