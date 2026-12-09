// Adds the starting What's On collections (server/models/FeedCollection.model.ts)
// that the app's Explore screen shows: Top 10 places to eat, Free things to do,
// Date night ideas, Kids & family, Live music and Treat yourself.
//
// Each is a rule worked out near the viewer, so it needs no upkeep. A
// collection that already exists (same key) is left exactly as it is, so
// super-admin changes made through /api/super-admin/feed/collections survive
// re-runs.
//
// Usage (dry run by default; nothing is written without --apply):
//   MONGODB_URL="<connection string>" node scripts/seed-feed.js
//   MONGODB_URL="<connection string>" node scripts/seed-feed.js --apply
// Defaults to reading MONGODB_URL from .env if not passed explicitly. Refuses
// any database other than wha_test unless I_UNDERSTAND_THIS_IS_PRODUCTION=1.

const fs = require("fs");
const path = require("path");
const { MongoClient } = require("mongodb");

const APPLY = process.argv.includes("--apply");

const COLLECTIONS = [
  {
    key: "eat",
    title: "Top 10 places to eat",
    subtitle: "Local favourites, rated by WHA customers",
    icon: "utensils",
    color: "caramel",
    rule: { kinds: ["service"], categories: ["food"], free_only: false, in_app_only: false, sort: "rating" },
    limit: 10,
    ranked: true,
    position: 10,
  },
  {
    key: "free",
    title: "Free things to do",
    subtitle: "Great days out that cost nothing",
    icon: "gift",
    color: "sage",
    rule: { kinds: ["event"], categories: [], free_only: true, in_app_only: false, sort: "soon" },
    limit: 20,
    ranked: false,
    position: 20,
  },
  {
    key: "date",
    title: "Date night ideas",
    subtitle: "Gigs, comedy, food and a little pampering",
    icon: "heart",
    color: "blush",
    rule: { kinds: ["event", "service"], categories: ["music", "arts", "food", "beauty"], free_only: false, in_app_only: false, sort: "soon" },
    limit: 20,
    ranked: false,
    position: 30,
  },
  {
    key: "kids",
    title: "Kids & family",
    subtitle: "Fun for little ones",
    icon: "family",
    color: "midnight",
    rule: { kinds: ["event", "service"], categories: ["family"], free_only: false, in_app_only: false, sort: "soon" },
    limit: 20,
    ranked: false,
    position: 40,
  },
  {
    key: "music",
    title: "Live music",
    subtitle: "Gigs, DJs and jazz around town",
    icon: "music",
    color: "indigo",
    rule: { kinds: ["event"], categories: ["music"], free_only: false, in_app_only: false, sort: "soon" },
    limit: 20,
    ranked: false,
    position: 50,
  },
  {
    key: "treat",
    title: "Treat yourself",
    subtitle: "Massages, nails, brows and a new look",
    icon: "star",
    color: "mauve",
    rule: { kinds: ["service"], categories: ["beauty", "photography"], free_only: false, in_app_only: false, sort: "rating" },
    limit: 20,
    ranked: false,
    position: 60,
  },
];

function getMongoUrl() {
  if (process.env.MONGODB_URL) return process.env.MONGODB_URL;
  const envPath = path.join(__dirname, "..", ".env");
  if (fs.existsSync(envPath)) {
    const line = fs
      .readFileSync(envPath, "utf8")
      .split(/\r?\n/)
      .find((l) => l.trim().startsWith("MONGODB_URL"));
    if (line) return line.split("=").slice(1).join("=").trim();
  }
  throw new Error("MONGODB_URL not set and not found in .env");
}

async function main() {
  const url = getMongoUrl();
  const dbNameMatch = url.match(/\/([a-zA-Z0-9_-]+)(\?|$)/);
  const dbName = dbNameMatch ? dbNameMatch[1] : "(unknown)";
  console.log(`Connecting to database: ${dbName} (${APPLY ? "APPLY: writing changes" : "dry run: no writes"})`);
  if (dbName !== "wha_test" && !process.env.I_UNDERSTAND_THIS_IS_PRODUCTION) {
    throw new Error(
      `Refusing to run against "${dbName}" — this looks like it might not be wha_test. ` +
        `Set I_UNDERSTAND_THIS_IS_PRODUCTION=1 to proceed anyway once you've verified the ` +
        `connection string is intentional.`,
    );
  }
  const client = await MongoClient.connect(url);
  try {
    const col = client.db().collection("feedcollections");
    const existing = new Set((await col.find({}, { projection: { key: 1 } }).toArray()).map((c) => c.key));
    let added = 0;
    for (const c of COLLECTIONS) {
      if (existing.has(c.key)) {
        console.log(`  keep  ${c.key} (already there)`);
        continue;
      }
      console.log(`  add   ${c.key}: ${c.title}`);
      added++;
      if (!APPLY) continue;
      const now = new Date();
      await col.updateOne(
        { key: c.key },
        {
          $setOnInsert: {
            ...c,
            kind: "rule",
            image: null,
            items: [],
            cities: [],
            active: true,
            createdAt: now,
            updatedAt: now,
            __v: 0,
          },
        },
        { upsert: true },
      );
    }
    if (APPLY) {
      await col.createIndex({ key: 1 }, { unique: true });
      await col.createIndex({ active: 1, position: 1 });
      await client.db().collection("feedplacements").createIndex({ active: 1, position: 1 });
    }
    console.log(`${APPLY ? "Added" : "Would add"} ${added} of ${COLLECTIONS.length} collections.`);
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
