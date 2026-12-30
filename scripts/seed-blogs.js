// Seeds the WHA Stories blog posts in scripts/blog-posts/ into the database
// as DRAFTS. A person then reviews and publishes each one in the super-admin
// blog editor (/super-admin/blogs). Nothing is ever published by this script.
//
// Post bodies live in scripts/blog-posts/<slug>.html (Tiptap-compatible HTML)
// and their metadata in scripts/blog-posts/posts.json, so they're easy to
// edit before seeding.
//
// Usage (dry run by default; nothing is written — and no database is even
// contacted — without --apply):
//   node scripts/seed-blogs.js
//   MONGODB_URL="<connection string>" node scripts/seed-blogs.js --apply
//   MONGODB_URL="<connection string>" node scripts/seed-blogs.js --apply --author someone@example.com
//   node scripts/seed-blogs.js --apply --only some-post-slug
//
// --apply reads MONGODB_URL from the environment, or from .env if not set
// (the value is never printed). Refuses any database other than wha_test
// unless I_UNDERSTAND_THIS_IS_PRODUCTION=1.
//
// Author: --author <email> (must be a super-admin user). Without it, the blog
// owner account (BLOG_ADMIN_EMAIL in lib/constants/blog.ts) is used if it is a
// super-admin, otherwise the first super-admin user found.
//
// Posts whose slug already exists are skipped, so re-running is safe.

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const POSTS_DIR = path.join(__dirname, "blog-posts");
const APPLY = process.argv.includes("--apply");

function argValue(name) {
  const i = process.argv.indexOf(name);
  return i !== -1 ? process.argv[i + 1] : undefined;
}

// Single sources of truth, read from the TypeScript files so they can't drift.
function readConst(file, name) {
  const text = fs.readFileSync(path.join(ROOT, file), "utf8");
  const m = text.match(new RegExp(`export const ${name}\\s*=\\s*"([^"]+)"`));
  if (!m) throw new Error(`Could not read ${name} from ${file}`);
  return m[1];
}

function getMongoUrl() {
  if (process.env.MONGODB_URL) return process.env.MONGODB_URL;
  const envPath = path.join(ROOT, ".env");
  if (fs.existsSync(envPath)) {
    const line = fs
      .readFileSync(envPath, "utf8")
      .split(/\r?\n/)
      .find((l) => l.trim().startsWith("MONGODB_URL"));
    if (line) return line.split("=").slice(1).join("=").trim().replace(/^["']|["']$/g, "");
  }
  throw new Error("MONGODB_URL not set and not found in .env");
}

// Tags the blog editor (Tiptap StarterKit + Link + Image, headings h2/h3)
// keeps. Anything else would be silently dropped the first time someone
// edits the post, so the seed refuses it up front.
const ALLOWED_TAGS = new Set([
  "p", "h2", "h3", "ul", "ol", "li", "strong", "em", "b", "i", "s",
  "a", "blockquote", "hr", "br", "code", "pre", "img",
]);

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function wordCount(html) {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .split(/\s+/)
    .filter(Boolean).length;
}

function validatePost(meta, content, allSlugs) {
  const problems = [];
  const need = (cond, msg) => cond || problems.push(msg);
  need(SLUG_RE.test(meta.slug || ""), "slug must be lowercase words joined by hyphens");
  need(meta.title && meta.title.length <= 160, "title is required and must be ≤ 160 characters");
  need(meta.excerpt && meta.excerpt.length <= 280, "excerpt is required and must be ≤ 280 characters");
  need(meta.seo_description && meta.seo_description.length <= 160, "seo_description must be ≤ 160 characters");
  need(Array.isArray(meta.seo_keywords) && meta.seo_keywords.length >= 5 && meta.seo_keywords.length <= 8, "seo_keywords must have 5–8 entries");
  need(Array.isArray(meta.tags) && meta.tags.length > 0, "tags must be a non-empty array");
  need(meta.category, "category is required");
  need(meta.coverImage, "coverImage is required");
  need(content.trim().length > 0, "content file is empty");
  need(/^\s*<p[\s>]/i.test(content), "content must open with a <p> (the direct answer under the title)");
  need(!/<h1[\s>]/i.test(content), "content must not contain <h1> (the post title is the page's h1)");
  need(/<h2[^>]*>[^<]*(FAQ|Frequently asked)/i.test(content), "content should end with a 'Frequently asked questions' h2 section");

  const badTags = new Set();
  for (const m of content.matchAll(/<\/?([a-z0-9]+)/gi)) {
    if (!ALLOWED_TAGS.has(m[1].toLowerCase())) badTags.add(m[1].toLowerCase());
  }
  need(badTags.size === 0, `content uses tags the editor would drop: ${[...badTags].join(", ")}`);

  // Internal links must point at real public routes or other seeded posts.
  for (const m of content.matchAll(/href="(\/[^"]*)"/g)) {
    const href = m[1];
    const blog = href.match(/^\/blog\/([^?#]+)/);
    if (blog) need(allSlugs.has(blog[1]), `links to unknown post ${href}`);
    else need(/^\/(events|search|deals|for-businesses|businesses|blog)?([/?#].*)?$/.test(href), `unexpected internal link ${href}`);
  }
  return problems;
}

function loadPosts() {
  const metas = JSON.parse(fs.readFileSync(path.join(POSTS_DIR, "posts.json"), "utf8"));
  const allSlugs = new Set(metas.map((m) => m.slug));
  if (allSlugs.size !== metas.length) throw new Error("posts.json has duplicate slugs");
  return metas.map((meta) => {
    const content = fs.readFileSync(path.join(POSTS_DIR, meta.file), "utf8").trim();
    const problems = validatePost(meta, content, allSlugs);
    return { meta, content, problems, words: wordCount(content) };
  });
}

async function resolveAuthor(db) {
  const users = db.collection("users");
  const requested = argValue("--author");
  if (requested) {
    const user = await users.findOne(
      { email: requested.toLowerCase().trim() },
      { projection: { _id: 1, email: 1, name: 1, category: 1 } },
    );
    if (!user) throw new Error(`--author ${requested}: no user with that email`);
    if (user.category !== "super-admin") throw new Error(`--author ${requested}: user is not a super-admin`);
    return user;
  }
  const blogOwner = readConst("lib/constants/blog.ts", "BLOG_ADMIN_EMAIL").toLowerCase();
  const owner = await users.findOne(
    { email: blogOwner, category: "super-admin" },
    { projection: { _id: 1, email: 1, name: 1 } },
  );
  if (owner) return owner;
  const first = await users.findOne(
    { category: "super-admin" },
    { projection: { _id: 1, email: 1, name: 1 }, sort: { _id: 1 } },
  );
  if (!first) throw new Error("No super-admin user found; pass --author <email>");
  return first;
}

async function main() {
  const siteUrl = readConst("lib/seo.ts", "SITE_URL").replace(/\/$/, "");
  // --only <slug>[,<slug>] seeds just those posts (all are still validated).
  const only = (argValue("--only") || "").split(",").map((x) => x.trim()).filter(Boolean);
  const allPosts = loadPosts();
  const posts = only.length ? allPosts.filter((p) => only.includes(p.meta.slug)) : allPosts;
  const missing = only.filter((slug) => !allPosts.some((p) => p.meta.slug === slug));
  if (missing.length) throw new Error(`--only: no post with slug ${missing.join(", ")}`);

  console.log(`${posts.length} posts in scripts/blog-posts (status on insert: draft)\n`);
  let invalid = 0;
  for (const { meta, problems, words } of posts) {
    const cover = meta.coverImage.startsWith("/") ? `${siteUrl}${meta.coverImage}` : meta.coverImage;
    console.log(`• ${meta.title}`);
    console.log(`    slug: ${meta.slug}  ·  ${words} words  ·  category: ${meta.category}`);
    console.log(`    cover: ${cover}${meta.coverImageIsPlaceholder ? "  (PLACEHOLDER — replace with a real photo)" : ""}`);
    for (const p of problems) console.log(`    ✗ ${p}`);
    if (problems.length) invalid++;
  }
  console.log("");
  if (invalid) throw new Error(`${invalid} post(s) failed validation; fix them before seeding.`);

  if (!APPLY) {
    console.log("Dry run: all posts valid. Nothing written and no database contacted.");
    console.log("Run with --apply (and MONGODB_URL) to insert them as drafts.");
    return;
  }

  const url = getMongoUrl();
  const dbNameMatch = url.match(/\/([a-zA-Z0-9_-]+)(\?|$)/);
  const dbName = dbNameMatch ? dbNameMatch[1] : "(unknown)";
  console.log(`Connecting to database: ${dbName} (APPLY: writing changes)`);
  if (dbName !== "wha_test" && !process.env.I_UNDERSTAND_THIS_IS_PRODUCTION) {
    throw new Error(
      `Refusing to run against "${dbName}" — this looks like it might not be wha_test. ` +
        `Set I_UNDERSTAND_THIS_IS_PRODUCTION=1 to proceed anyway once you've verified the ` +
        `connection string is intentional.`,
    );
  }

  const { MongoClient } = require("mongodb");
  const client = await MongoClient.connect(url);
  try {
    const db = client.db();
    const author = await resolveAuthor(db);
    console.log(`Author: ${author.name || "(no name)"} <${author.email}>`);

    const blogs = db.collection("blogs");
    let inserted = 0;
    let skipped = 0;
    for (const { meta, content } of posts) {
      if (await blogs.findOne({ slug: meta.slug }, { projection: { _id: 1 } })) {
        console.log(`  skip   ${meta.slug} (slug already exists)`);
        skipped++;
        continue;
      }
      const now = new Date();
      await blogs.insertOne({
        title: meta.title,
        slug: meta.slug,
        excerpt: meta.excerpt,
        content,
        // Site-relative covers stay relative: next/image only loads absolute
        // URLs from hosts allowed in next.config.ts, and pages resolve "/…" themselves.
        coverImage: meta.coverImage,
        category: meta.category,
        tags: meta.tags,
        status: "draft",
        seo_description: meta.seo_description,
        seo_keywords: meta.seo_keywords,
        author: author._id,
        created_at: now,
        updated_at: now,
      });
      console.log(`  insert ${meta.slug}`);
      inserted++;
    }
    console.log(`\n${inserted} inserted as drafts, ${skipped} skipped. Review and publish them in /super-admin/blogs.`);
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
