import mongoose, { Schema, Document } from "mongoose";

export interface IBlog extends Document {
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  coverImage: string;
  category: string;
  tags: string[];
  status: "draft" | "published";
  seo_description?: string;
  seo_keywords?: string[];
  author: mongoose.Types.ObjectId;
  publishedAt?: Date;
  created_at: Date;
  updated_at: Date;
}

const BlogSchema: Schema<IBlog> = new Schema(
  {
    title: {
      type: String,
      required: [true, "Title is required"],
      trim: true,
      maxlength: [160, "Title cannot exceed 160 characters"],
    },
    slug: { type: String, required: true, unique: true, index: true },
    excerpt: {
      type: String,
      trim: true,
      maxlength: [280, "Excerpt cannot exceed 280 characters"],
    },
    content: { type: String, required: [true, "Content is required"] },
    coverImage: { type: String, required: [true, "Cover image is required"] },
    category: { type: String, trim: true, default: "General" },
    tags: { type: [String], default: [] },
    status: {
      type: String,
      enum: ["draft", "published"],
      default: "draft",
    },
    seo_description: { type: String, trim: true, maxlength: 160 },
    seo_keywords: { type: [String], default: [] },
    author: { type: Schema.Types.ObjectId, ref: "User", required: true },
    publishedAt: { type: Date },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

BlogSchema.index({ status: 1, publishedAt: -1 });
BlogSchema.index({ category: 1 });

export const Blog =
  mongoose.models.Blog || mongoose.model<IBlog>("Blog", BlogSchema);
