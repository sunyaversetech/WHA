// Blogs are a single-owner SEO content channel: only this one account may
// author/edit/delete posts, even if other "super-admin" accounts exist for
// business/user/event moderation. Client-safe (no server-only imports) so
// both the API guard (server/lib/blogAuth.ts) and the admin UI can import it.
export const BLOG_ADMIN_EMAIL = "sunyaverse.tech@gmail.com";
