import mongoose, { Schema, Document } from "mongoose";
import "./Business.model"; // registers the "Business" ref target

export interface IReviewReply {
  user: mongoose.Types.ObjectId;
  text: string;
  created_at: Date;
}

export interface IReview extends Document {
  business_id: string;
  user: mongoose.Types.ObjectId;
  rating: number;
  comment: string;
  replies: IReviewReply[];
  hidden?: boolean;
  hidden_reason?: string;
  hidden_by?: mongoose.Types.ObjectId;
  hidden_at?: Date;
  created_at: Date;
  updated_at: Date;
}

const ReviewSchema: Schema<IReview> = new Schema(
  {
    business_id: {
      type: String,
      ref: "Business",
      required: [true, "Review must belong to a business"],
    },
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    rating: {
      type: Number,
      required: [true, "Please provide a rating between 1 and 5"],
      min: [1, "Rating must be at least 1"],
      max: [5, "Rating cannot be more than 5"],
    },
    comment: {
      type: String,
      required: [true, "Please add a comment"],
      trim: true,
      minlength: [10, "Comment must be at least 10 characters"],
      maxlength: [500, "Comment cannot exceed 500 characters"],
    },
    replies: {
      type: [
        new Schema(
          {
            user: { type: Schema.Types.ObjectId, ref: "User", required: true },
            text: { type: String, required: true, maxlength: 500 },
            created_at: { type: Date, default: Date.now },
          },
          { _id: true },
        ),
      ],
      default: [],
    },
    // Hidden by a WHA admin (Reviews & reports): gone from public pages and
    // the business's rating, still there for admins. Unset means not hidden.
    hidden: { type: Boolean, default: undefined },
    hidden_reason: { type: String, default: undefined, maxlength: 500 },
    hidden_by: { type: Schema.Types.ObjectId, ref: "User", default: undefined },
    hidden_at: { type: Date, default: undefined },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

ReviewSchema.index({ business_id: 1, user: 1 }, { unique: true });

// ReviewSchema.statics.calculateAverageRating = async function (businessId) {
//   const stats = await this.aggregate([
//     { $match: { business_id: businessId } },
//     {
//       $group: {
//         _id: "$business_id",
//         avg_rating: { $avg: "$rating" },
//         total_reviews: { $sum: 1 },
//       },
//     },
//   ]);

//   try {
//     if (stats.length > 0) {
//       await mongoose.model("Business").findByIdAndUpdate(businessId, {
//         average_rating: Math.round(stats[0].avg_rating * 10) / 10,
//         review_count: stats[0].total_reviews,
//       });
//     } else {
//       await mongoose.model("Business").findByIdAndUpdate(businessId, {
//         average_rating: 0,
//         review_count: 0,
//       });
//     }
//   } catch (err) {
//     console.error(err);
//   }
// };

// ReviewSchema.post("save", function () {
//   (this.constructor as any).calculateAverageRating(this.business_id);
// });

// ReviewSchema.post("findOneAndDelete", async function (doc) {
//   if (doc) {
//     await doc.constructor.calculateAverageRating(doc.business_id);
//   }
// });

export const Review =
  mongoose.models.Review || mongoose.model<IReview>("Review", ReviewSchema);
