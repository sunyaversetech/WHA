// Shapes the super-admin console reads from the existing admin API routes
// (/api/super-admin/*). Only fields those routes return are listed.

export type BusinessStatus = "draft" | "in_review" | "live" | "rejected" | "closed";

export type AdminBusiness = {
  _id: string;
  business_name?: string;
  name?: string;
  email?: string;
  phone_number?: string;
  city?: string;
  city_name?: string;
  location?: string;
  business_category?: string;
  categories?: string[];
  image?: string;
  venue_images?: string[];
  portfolio_images?: string[];
  about?: string;
  abn_number?: string;
  website?: string;
  instagram?: string;
  slug?: string;
  status?: BusinessStatus;
  verified?: boolean;
  isblocked?: boolean;
  isSponsor?: boolean;
  deletedAt?: string | null;
  verification?: {
    submitted_at?: string | null;
    reviewed_at?: string | null;
    rejection_reason?: string | null;
    legacy?: boolean;
  };
  went_live_at?: string | null;
  mode?: "venue" | "mobile";
  booking_model?: "book" | "listed";
  payouts?: {
    charges_enabled?: boolean;
    payouts_enabled?: boolean;
    details_submitted?: boolean;
  };
  rating_avg?: number | null;
  review_count?: number;
  createdAt?: string;
  updatedAt?: string;
};

export type AdminUser = {
  _id: string;
  name?: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  city?: string;
  city_name?: string;
  phone_number?: string;
  image?: string;
  provider?: "credentials" | "google" | "apple" | "guest";
  isblocked?: boolean;
  emailVerified?: string | null;
  marketing_opt_in?: boolean;
  createdAt?: string;
};

export type AdminNotif = {
  id: string;
  kind: string;
  title: string;
  body: string;
  business_id: string | null;
  href: string | null;
  created_at: string;
  is_read: boolean;
};

export type NotifFeed = { data: AdminNotif[]; unread_count: number };

export type PlacementTag = "featured" | "new" | "sponsored" | "app_deal";
export type PlacementKind = "event" | "service";

export type FeedPlacement = {
  id: string;
  tag: PlacementTag;
  kind: PlacementKind;
  item_id: string;
  item: { title: string; slug: string | null; status?: string } | null;
  pitch: string;
  cities: string[];
  starts_at: string | null;
  ends_at: string | null;
  position: number;
  active: boolean;
  created_at: string | null;
  updated_at: string | null;
};

export type CollectionSort = "soon" | "rating" | "near" | "new" | "popular";

export type FeedCollection = {
  id: string;
  key: string;
  title: string;
  subtitle: string;
  image: string | null;
  icon: string | null;
  color: string | null;
  kind: "rule" | "manual";
  rule: {
    kinds?: PlacementKind[];
    categories?: string[];
    free_only?: boolean;
    in_app_only?: boolean;
    sort?: CollectionSort;
  } | null;
  items: { kind: PlacementKind; id: string; note: string }[];
  limit: number;
  ranked: boolean;
  cities: string[];
  position: number;
  active: boolean;
  created_at: string | null;
  updated_at: string | null;
};
