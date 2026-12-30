import mongoose, { Schema } from "mongoose";

// Named counters for numbers that must never repeat (invoice numbers). The
// next value is taken with one atomic $inc, so two requests at the same
// moment always get different numbers.

const CounterSchema = new Schema(
  {
    /** The counter's name, e.g. "fee_invoice:2026". */
    _id: { type: String, required: true },
    seq: { type: Number, default: 0 },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } },
);

const Counter = mongoose.models.Counter || mongoose.model("Counter", CounterSchema);
export default Counter;

/** The next number of a counter, starting at 1. Atomic. */
export async function nextCount(name: string): Promise<number> {
  for (let attempt = 0; ; attempt++) {
    try {
      const doc = await Counter.findOneAndUpdate({ _id: name }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" })
        .select("seq")
        .lean<{ seq: number }>();
      if (!doc || !Number.isInteger(doc.seq)) throw new Error(`Counter ${name} gave no number`);
      return doc.seq;
    } catch (err: any) {
      // Two first-ever requests can both try to create the counter: one loses
      // with a duplicate-key error and simply tries again.
      if (err?.code === 11000 && attempt < 3) continue;
      throw err;
    }
  }
}
