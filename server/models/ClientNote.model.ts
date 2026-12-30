import { Schema, model, models } from "mongoose";

// A private note a business keeps about one of its clients ("prefers quiet
// appointments", "allergic to latex"). Only that business's owners and admins
// see it; the client never does.

const ClientNoteSchema = new Schema(
  {
    business_id: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    /** The client: a person who has booked with this business. */
    client_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    text: { type: String, required: true, trim: true, maxlength: 1000 },
    /** The team member who wrote it; the name is kept as it was then. */
    author_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    author_name: { type: String, trim: true, default: "" },
  },
  { timestamps: true },
);

ClientNoteSchema.index({ business_id: 1, client_id: 1, createdAt: -1 });

const ClientNote = models.ClientNote || model("ClientNote", ClientNoteSchema);

export default ClientNote;
