// Fills Business.rating_avg and review_count from the reviews, once. After
// this they're kept up to date whenever a review is written, edited or
// deleted (server/lib/businessRating.ts). Reviews name their business by id,
// slug or a slug of its name, so all three count.
//
// Usage (dry run by default; nothing is written without --apply):
//   MONGODB_URL="<connection string>" node scripts/backfill-ratings.js
//   MONGODB_URL="<connection string>" node scripts/backfill-ratings.js --apply
// Defaults to reading MONGODB_URL from .env if not passed explicitly. Refuses
// any database other than wha_test unless I_UNDERSTAND_THIS_IS_PRODUCTION=1.

const fs = require("fs");
const path = require("path");
const { MongoClient } = require("mongodb");

const APPLY = process.argv.includes("--apply");
const nameSlug = (name) => String(name ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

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
    const db = client.db();
    const sums = new Map();
    for await (const r of db.collection("reviews").aggregate([{ $group: { _id: "$business_id", sum: { $sum: "$rating" }, n: { $sum: 1 } } }])) {
      sums.set(String(r._id), r);
    }
    let changed = 0;
    let rated = 0;
    const businesses = db.collection("businesses").find({}, { projection: { slug: 1, business_name: 1, rating_avg: 1, review_count: 1 } });
    for await (const b of businesses) {
      const keys = [...new Set([String(b._id), b.slug, nameSlug(b.business_name)].filter(Boolean))];
      let sum = 0;
      let n = 0;
      for (const k of keys) {
        const r = sums.get(k);
        if (r) {
          sum += r.sum;
          n += r.n;
        }
      }
      const avg = n ? Math.round((sum / n) * 10) / 10 : null;
      if (n) rated++;
      if ((b.rating_avg ?? null) === avg && (b.review_count ?? 0) === n) continue;
      changed++;
      console.log(`${b.business_name ?? b._id}: ${b.rating_avg ?? "—"} (${b.review_count ?? 0}) -> ${avg ?? "—"} (${n})`);
      if (APPLY) await db.collection("businesses").updateOne({ _id: b._id }, { $set: { rating_avg: avg, review_count: n } });
    }
    console.log(`${rated} businesses have reviews; ${changed} ${APPLY ? "updated" : "would change"}.`);
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
