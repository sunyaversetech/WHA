// The data a business website is drawn from (built in server/lib/siteData.ts).
import type { EmbedData } from "@/components/Embed/EmbedBooking";
import type { SiteDoc } from "@/lib/site/doc";

export type SiteBusiness = {
  name: string;
  category: string | null;
  about: string;
  city: string;
  address: string;
  lat: number | null;
  lng: number | null;
  phone: string;
  email: string;
  instagram: string;
  parking: string;
  logo: string | null;
  photos: string[];
  rating: number | null;
  reviewCount: number;
  /** For businesses that take bookings elsewhere ("listed" on WHA). */
  bookingLink: string | null;
  whaUrl: string;
};

export type SiteData = {
  slug: string;
  published: boolean;
  /** The site's address for canonical links, or null when it has none. */
  url: string | null;
  doc: SiteDoc;
  business: SiteBusiness;
  hours: { is24_7: boolean; days: { day: string; open: boolean; from: string; to: string }[] } | null;
  reviews: { name: string; rating: number; text: string }[];
  team: { name: string; title: string; image: string | null; bio: string }[];
  booking: EmbedData | null;
};
