import NextAuth, { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import CredentialsProvider from "next-auth/providers/credentials";
import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import BusinessMember from "@/server/models/BusinessMember.model";
import { isObjectIdString, resolveActingBusiness } from "@/server/lib/businessAccess";
import { listPersonBusinesses } from "@/server/lib/businessViews";
import bcrypt from "bcryptjs";

function buildUserObject(user: any) {
  return {
    id: user._id.toString(),
    email: user.email,
    name: user.name,
    category: user.category,
    emailVerified: user.emailVerified,
    business_category: user.business_category,
    business_name: user.business_name,
    image: user.image,
    city_name: user.city_name,
    community_name: user.community_name,
    isblocked: user.isblocked,
    location: user.location,
    phone_number: user.phone_number,
    business_type: user.business_type,
    verified: user.verified,
    active_business_id: user.active_business_id ? String(user.active_business_id) : null,
    admin_role: user.category === "super-admin" ? (user.admin_role === "admin" ? "admin" : "super") : null,
  };
}

// Sessions run in one of two modes. "personal": the signed-in person.
// "business": the person acting for a business; `id` is then the business id
// (what the website has always used as "the business"), the person is
// `person_id`, and the business fields come from the Business record. For a
// legacy business account the two ids are the same.
type SessionMode = "personal" | "business";

export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),

    CredentialsProvider({
      id: "user-credentials",
      name: "User Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;
        await connectToDb();
        const user = await User.findOne({
          email: credentials.email.toLowerCase(),
          category: "user",
        }).select("+password");
        if (!user || !user.password) return null;
        const ok = await bcrypt.compare(credentials.password, user.password);
        if (!ok) return null;
        return { ...buildUserObject(user), mode: "personal" as SessionMode };
      },
    }),

    CredentialsProvider({
      id: "business-credentials",
      name: "Business Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;
        await connectToDb();
        const user = await User.findOne({
          email: credentials.email.toLowerCase(),
          category: { $in: ["business", "super-admin", "user"] },
        }).select("+password");
        if (!user || !user.password) return null;
        const ok = await bcrypt.compare(credentials.password, user.password);
        if (!ok) return null;
        // A person with a plain account can use the business login once they
        // own or run a business (the mobile app's sign-up flow).
        if (user.category === "user") {
          const runsBusiness = await BusinessMember.exists({
            user_id: user._id,
            status: "active",
            role: { $in: ["owner", "admin"] },
          });
          if (!runsBusiness) return null;
        }
        if (user.category === "super-admin") {
          // Shown in the console's admin team list.
          await User.updateOne({ _id: user._id }, { $set: { last_login_at: new Date() } }).catch(() => null);
        }
        return {
          ...buildUserObject(user),
          mode: (user.category === "super-admin" ? "personal" : "business") as SessionMode,
        };
      },
    }),
  ],

  secret: process.env.NEXT_AUTH_SECRET!,
  session: { strategy: "jwt" },

  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider === "google") {
        await connectToDb();
        let existing = await User.findOne({
          email: user.email?.toLowerCase(),
        });

        // New Google sign-in with no matching account: auto-create one.
        // Business accounts still go through the dedicated signup flow, so
        // only a regular "user" account is created here.
        if (!existing) {
          existing = await User.create({
            name: user.name || "New User",
            email: user.email?.toLowerCase(),
            image: user.image || undefined,
            category: "user",
            provider: "google",
            googleId: account.providerAccountId,
            emailVerified: new Date(),
            verified: true,
          });
        }

        user.id = existing._id.toString();
        (user as any).category = existing.category;
        (user as any).business_name = existing.business_name;
        (user as any).image = existing.image;
        (user as any).city_name = existing.city_name;
        (user as any).community_name = existing.community_name;
        (user as any).isblocked = existing.isblocked;
        (user as any).verified = existing.verified;
        (user as any).location = existing.location;
        (user as any).phone_number = existing.phone_number;
        (user as any).business_type = existing.business_type;
        (user as any).active_business_id = existing.active_business_id
          ? String(existing.active_business_id)
          : null;

        if (!existing.emailVerified) {
          await User.findByIdAndUpdate(existing._id, {
            emailVerified: new Date(),
          });
          user.emailVerified = new Date();
        }
      }
      return true;
    },

    async redirect({ url, baseUrl }) {
      if (url.startsWith("/")) return `${baseUrl}${url}`;
      if (new URL(url).origin === baseUrl) return url;
      return baseUrl;
    },

    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.mongodbId = user.id;
        token.googleId = (user as any).googleId ?? null;
        token.category = (user as any).category;
        token.business_name = (user as any).business_name;
        token.image = (user as any).image;
        token.city_name = (user as any).city_name;
        token.community_name = (user as any).community_name;
        token.emailVerified = (user as any).emailVerified ?? "";
        token.isblocked = (user as any).isblocked ?? false;
        token.verified = (user as any).verified ?? false;
        token.location = (user as any).location ?? "";
        token.phone_number = (user as any).phone_number ?? "";
        token.business_type = (user as any).business_type ?? null;
        token.person_id = user.id;
        token.admin_role = (user as any).admin_role ?? null;
        token.active_business_id = (user as any).active_business_id ?? null;
        token.mode =
          (user as any).mode ??
          ((user as any).category === "business" ? "business" : "personal");
        token.business_id = null;
      }

      // `useSession().update()` only asks for a refresh (the website never passes
      // data). Data sent with it is no longer merged into the token: that let a
      // client rewrite its own email or id and so act as another account.

      // Re-hydrate from DB on token refresh (keeps profile changes live)
      if (!user && token.email) {
        await connectToDb();
        // By the person's id where the token has one: two accounts can share
        // an email (an old business account and a personal one).
        const dbUser = (
          token.person_id && isObjectIdString(token.person_id)
            ? await User.findById(token.person_id).lean()
            : await User.findOne({ email: token.email }).lean()
        ) as any;
        if (dbUser) {
          token.mongodbId = dbUser._id.toString();
          token.category = dbUser.category;
          token.business_name = dbUser.business_name;
          token.image = dbUser.image;
          token.city_name = dbUser.city_name;
          token.community_name = dbUser.community_name;
          token.emailVerified = dbUser.emailVerified ?? "";
          token.isblocked = dbUser.isblocked ?? false;
          token.verified = dbUser.verified ?? false;
          token.location = dbUser.location ?? "";
          token.phone_number = dbUser.phone_number ?? "";
          token.business_type = dbUser.business_type ?? null;
          token.person_id = dbUser._id.toString();
          // Console role, re-read each time so a change applies at once.
          token.admin_role = dbUser.category === "super-admin" ? (dbUser.admin_role === "admin" ? "admin" : "super") : null;
          token.active_business_id = dbUser.active_business_id
            ? dbUser.active_business_id.toString()
            : null;
          // Sessions issued before modes existed.
          if (!token.mode) {
            token.mode = dbUser.category === "business" ? "business" : "personal";
          }
        }
      }

      // Switching between the personal account and a business the person
      // runs: `useSession().update({ switch: { mode, business_id } })`. This is
      // the only client data the token takes, and nothing is taken on trust:
      // the business must be one this person is an owner or admin of.
      const wanted = trigger === "update" ? (session as any)?.switch : null;
      if (wanted && token.person_id && token.category !== "super-admin") {
        if (wanted.mode === "personal") {
          // An old business account has no personal side to go back to.
          if (token.category === "user") {
            token.mode = "personal";
            token.business_id = null;
          }
        } else if (wanted.mode === "business" && isObjectIdString(wanted.business_id)) {
          const target = await resolveActingBusiness(
            { id: token.person_id as string, category: token.category as string, active_business_id: null },
            wanted.business_id,
          );
          if (target.ok && (target.role === "owner" || target.role === "admin")) {
            token.mode = "business";
            token.business_id = wanted.business_id;
            token.active_business_id = wanted.business_id;
            // Remembered as the business this person last acted for.
            await User.updateOne({ _id: token.person_id }, { $set: { active_business_id: wanted.business_id } });
          }
        }
      }

      if (token.mode === "business" && token.category !== "super-admin") {
        const person = {
          id: token.person_id as string,
          category: token.category as string,
          active_business_id: (token.active_business_id as string) ?? null,
        };
        let acting = await resolveActingBusiness(person, (token.business_id as string) ?? null);
        // The business they last acted for is gone (closed, or they left it),
        // or none was ever set: fall back to the first one they still run.
        if (!acting.ok) {
          const next = (await listPersonBusinesses(person)).find((b) => b.role === "owner" || b.role === "admin");
          if (next) acting = await resolveActingBusiness(person, next.id);
        }
        if (acting.ok) {
          const b = acting.business;
          token.business_id = b._id.toString();
          token.mongodbId = b._id.toString();
          token.category = "business";
          token.business_name = b.business_name;
          token.image = b.image;
          token.city_name = b.city_name;
          token.isblocked = !!(token.isblocked || b.isblocked);
          token.verified = b.verified ?? false;
          token.location = b.location ?? "";
          token.phone_number = b.phone_number ?? "";
          token.business_type = b.business_type ?? null;
        } else {
          // No business to act for any more (e.g. removed from the team).
          token.mode = "personal";
          token.business_id = null;
        }
      }
      return token;
    },

    async session({ session, token }) {
      if (session.user) {
        (session.user as any).id = token.mongodbId;
        (session.user as any).googleId = token.googleId;
        (session.user as any).category = token.category;
        (session.user as any).business_name = token.business_name;
        (session.user as any).image = token.image;
        (session.user as any).city_name = token.city_name;
        (session.user as any).community_name = token.community_name;
        (session.user as any).emailVerified = token.emailVerified;
        (session.user as any).isblocked = token.isblocked;
        (session.user as any).verified = token.verified;
        (session.user as any).location = token.location;
        (session.user as any).phone_number = token.phone_number;
        (session.user as any).business_type = token.business_type;
        (session.user as any).person_id = token.person_id;
        (session.user as any).admin_role = token.admin_role ?? null;
        (session.user as any).mode = token.mode;
        (session.user as any).business_id = token.business_id ?? null;
      }
      return session;
    },
  },

  pages: {
    signIn: "/auth",
    error: "/auth",
  },
};

const handler = NextAuth(authOptions);
export { handler as GET, handler as POST };
