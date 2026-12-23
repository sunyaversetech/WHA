import { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      category?: string;
      business_category?: string;
      business_name?: string;
      emailVerified?: Date | string;
      verified?: Date | string;
      isblocked?: boolean;
      location?: string;
      phone_number?: string;
      business_type?: string | null;
      /** The signed-in person. Equals `id` except in a business-mode session for a new-style owner. */
      person_id?: string;
      /** "business": `id` is the business the session acts for. */
      mode?: "personal" | "business";
      business_id?: string | null;
    } & DefaultSession["user"];
  }

  interface User {
    id: string;
    category?: string;
    business_category?: string;
    business_name?: string;
    emailVerified?: Date | string;
    isblocked?: boolean;
    location?: string;
    phone_number?: string;
    business_type?: string | null;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    category?: string;
    business_category?: string;
    business_name?: string;
    emailVerified?: Date | string;
    location?: string;
    phone_number?: string;
    business_type?: string | null;
    person_id?: string;
    mode?: "personal" | "business";
    business_id?: string | null;
    active_business_id?: string | null;
  }
}
