// Phase 1 of the user-first business migration.
//
// Every legacy business account (User with category "business") gets:
//   1. a Business document with the SAME _id as the account, carrying the
//      account's business fields under the same names
//      (server/models/Business.model.ts), so every existing reference
//      (Event.user, Service.business_id, Booking.business_id, ...) stays valid;
//   2. a BusinessMember row making the account's person the owner;
//   3. User.active_business_id pointing at that business.
// The User document itself is not changed otherwise (category stays
// "business"), so the website keeps working exactly as before.
//
// Until the routes switch to reading Business (Phase 2), User stays the source
// of truth: each run refreshes the copied fields from User. Re-run this right
// before deploying Phase 2.
//
// It also reports, without changing anything, the data Phase 2 has to deal with:
// reviews keyed by a name slug instead of an id, favourites of type "User", and
// records owned by an id that is not a business account.
//
// Usage (dry run by default; nothing is written without --apply):
//   MONGODB_URL="<connection string>" node scripts/migrate-businesses.js
//   MONGODB_URL="<connection string>" node scripts/migrate-businesses.js --apply
// Defaults to reading MONGODB_URL from .env if not passed explicitly. Refuses
// any database other than wha_test unless I_UNDERSTAND_THIS_IS_PRODUCTION=1.
//
// Safe to re-run: upserts only, never deletes business data.

const fs = require("fs");
const path = require("path");
const { MongoClient, ObjectId } = require("mongodb");

const APPLY = process.argv.includes("--apply");

// Business fields copied from the legacy account, same names on Business.
const LEGACY_FIELDS = [
  "name",
  "email",
  "business_name",
  "slug",
  "business_type",
  "business_category",
  "phone_number",
  "city",
  "city_name",
  "location",
  "longitude",
  "latitude",
  // geo is not copied: it is rebuilt from latitude/longitude below, because a
  // malformed point would break the 2dsphere index on businesses.
  "community",
  "image",
  "venue_images",
  "portfolio_images",
  "is24_7",
  "schedule",
  "isblocked",
  "abn_number",
  "seo_keywords",
  "seo_description",
  "isSponsor",
  "deletedAt",
];

// Fields that point at "the business" in other collections (for the report).
const OWNERSHIP_REFS = [
  ["events", "user"],
  ["deals", "user"],
  ["services", "business_id"],
  ["employees", "business_id"],
  ["bookings", "business_id"],
  ["categories", "business_id"],
  ["operatinghours", "business_id"],
  ["notifications", "business_id"],
  ["eventticketpurchases", "business"],
  ["eventredemptions", "business"],
  ["redemptions", "business"],
];

// Same formula as lib/resolve-business.ts, which reviews were keyed by.
const nameSlug = (s) => (s ? String(s).toLowerCase().replace(/[^a-z0-9]/g, "") : "");

function loadMongoUrl() {
  if (process.env.MONGODB_URL) return process.env.MONGODB_URL;
  const envPath = path.join(__dirname, "..", ".env");
  if (fs.existsSync(envPath)) {
    const line = fs
      .readFileSync(envPath, "utf8")
      .split("\n")
      .find((l) => l.trim().startsWith("MONGODB_URL"));
    if (line) return line.split("=").slice(1).join("=").trim();
  }
  throw new Error("MONGODB_URL not set and not found in .env");
}

async function collectionExists(db, name) {
  return (await db.listCollections({ name }, { nameOnly: true }).toArray()).length > 0;
}

// Defaults for fields that exist only on Business. Mirrors the schema defaults
// in server/models/Business.model.ts so lean() reads see complete documents,
// except the booking rules: a legacy business keeps the rules the website
// always applied (no minimum notice, no limit ahead, 10-minute steps); see
// LEGACY_BOOKING_RULES in server/lib/businessAccess.ts.
function newBusinessDefaults(u, now) {
  return {
    createdAt: u.createdAt || now,
    mode: "venue",
    categories: u.business_category ? [u.business_category] : [],
    about: "",
    booking_model: "book",
    booking_rules: {
      min_notice_minutes: 0,
      book_ahead_days: null,
      slot_interval_minutes: 10,
      auto_confirm: true,
      customers_pick_member: true,
      walk_ins_welcome: true,
    },
    cancellation_policy: { free_until_hours: 24, late_fee_percent: 50, no_show_fee_percent: 100, text: "" },
    pause: { kind: null, from: null, to: null },
    service_area: { travel_radius_km: null, travel_fee: { kind: "free", amount: 0 } },
    payouts: {
      stripe_account_id: null,
      charges_enabled: false,
      payouts_enabled: false,
      details_submitted: false,
      schedule: "weekly",
    },
    gst_registered: false,
    rating_avg: null,
    review_count: 0,
    closed_at: null,
    verification: {
      submitted_at: u.createdAt || now,
      reviewed_at: null,
      reviewed_by: null,
      rejection_reason: null,
      legacy: true,
    },
  };
}

async function preflightLegacyCollection(db, summary) {
  // The removed BusinessCompletion model also used the "businesses" collection,
  // with a unique index on `owner`. Its documents have no owner_id. Move them
  // aside and drop that index, or every new business after the first would
  // collide on owner: null.
  if (!(await collectionExists(db, "businesses"))) return;
  const businesses = db.collection("businesses");

  const legacyDocs = await businesses.find({ owner_id: { $exists: false } }).toArray();
  summary.legacyCompletionDocs = legacyDocs.length;
  if (legacyDocs.length && APPLY) {
    try {
      await db.collection("businesses_legacy_completion").insertMany(legacyDocs, { ordered: false });
    } catch (err) {
      if (err.code !== 11000) throw err; // already copied on an earlier run
    }
    await businesses.deleteMany({ _id: { $in: legacyDocs.map((d) => d._id) } });
  }

  const indexes = await businesses.indexes();
  const ownerIndex = indexes.find((ix) => JSON.stringify(ix.key) === JSON.stringify({ owner: 1 }));
  summary.legacyOwnerIndex = ownerIndex ? ownerIndex.name : null;
  if (ownerIndex && APPLY) await businesses.dropIndex(ownerIndex.name);
}

async function migrateAccounts(db, accounts, summary) {
  const businesses = db.collection("businesses");
  const members = db.collection("businessmembers");
  const users = db.collection("users");
  const now = new Date();

  for (const u of accounts) {
    const id = u._id;
    if (!u.business_name || !String(u.business_name).trim()) {
      summary.errors.push(`${id}: business account has no business_name; skipped`);
      continue;
    }
    const clash = await businesses.findOne(
      { business_name: u.business_name, _id: { $ne: id } },
      { projection: { _id: 1 } },
    );
    if (clash) {
      summary.errors.push(
        `${id}: business_name "${u.business_name}" is already used by business ${clash._id}; skipped`,
      );
      continue;
    }

    const existing = await businesses.findOne({ _id: id }, { projection: { _id: 1 } });
    existing ? summary.businessesUpdated++ : summary.businessesCreated++;

    // updatedAt follows the account (the sitemap reports it as lastModified).
    const set = { owner_id: id, category: "business", updatedAt: u.updatedAt || u.createdAt || now };
    for (const f of LEGACY_FIELDS) if (u[f] !== undefined) set[f] = u[f];
    const hasPoint = Number.isFinite(u.latitude) && Number.isFinite(u.longitude);
    if (hasPoint) set.geo = { type: "Point", coordinates: [u.longitude, u.latitude] };
    set.verified = !!u.verified;
    set.status = u.verified ? "live" : "in_review";
    set.went_live_at = u.verified ? u.createdAt || now : null;

    const memberExists = await members.findOne({ business_id: id, user_id: id }, { projection: { _id: 1 } });
    if (!memberExists) summary.ownersCreated++;
    const needsActive = !u.active_business_id;
    if (needsActive) summary.activeBusinessSet++;

    if (!APPLY) continue;

    await businesses.updateOne(
      { _id: id },
      {
        $set: set,
        $setOnInsert: newBusinessDefaults(u, now),
        ...(hasPoint ? {} : { $unset: { geo: "" } }),
      },
      { upsert: true },
    );
    await members.updateOne(
      { business_id: id, user_id: id },
      {
        $setOnInsert: {
          role: "owner",
          status: "active",
          invite_email: null,
          invite_token_hash: null,
          invite_expires_at: null,
          invited_by: null,
          joined_at: u.createdAt || now,
          employee_id: null,
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true },
    );
    if (needsActive) {
      await users.updateOne({ _id: id }, { $set: { active_business_id: id } });
    }
  }
}

async function reportReviews(db, accounts) {
  if (!(await collectionExists(db, "reviews"))) return { total: 0 };
  const ids = new Set(accounts.map((u) => String(u._id)));
  const bySlug = new Map();
  for (const u of accounts) {
    if (u.slug) bySlug.set(u.slug, String(u._id));
    const s = nameSlug(u.business_name);
    if (s && !bySlug.has(s)) bySlug.set(s, String(u._id));
  }
  const counts = { total: 0, byId: 0, bySlug: 0, unresolved: 0, unresolvedSamples: [] };
  const cursor = db.collection("reviews").find({}, { projection: { business_id: 1 } });
  for await (const r of cursor) {
    counts.total++;
    const key = String(r.business_id ?? "");
    if (ids.has(key)) counts.byId++;
    else if (bySlug.has(key) || bySlug.has(nameSlug(key))) counts.bySlug++;
    else {
      counts.unresolved++;
      if (counts.unresolvedSamples.length < 10) counts.unresolvedSamples.push(`${r._id} -> "${key}"`);
    }
  }
  return counts;
}

async function reportFavorites(db, accounts) {
  if (!(await collectionExists(db, "favorites"))) return { userTyped: 0, pointingAtBusiness: 0 };
  const ids = accounts.map((u) => u._id);
  const favorites = db.collection("favorites");
  return {
    userTyped: await favorites.countDocuments({ item_type: "User" }),
    pointingAtBusiness: await favorites.countDocuments({ item_type: "User", item_id: { $in: ids } }),
  };
}

async function reportOwnership(db, accounts) {
  const ids = new Set(accounts.map((u) => String(u._id)));
  const unknownOwners = new Map(); // owner id -> { refs: [], docs: n }
  const perRef = [];
  for (const [coll, field] of OWNERSHIP_REFS) {
    if (!(await collectionExists(db, coll))) continue;
    const groups = await db
      .collection(coll)
      .aggregate([{ $group: { _id: `$${field}`, n: { $sum: 1 } } }])
      .toArray();
    let orphanDocs = 0;
    for (const g of groups) {
      const key = g._id == null ? "(missing)" : String(g._id);
      if (ids.has(key)) continue;
      orphanDocs += g.n;
      const entry = unknownOwners.get(key) || { refs: [], docs: 0 };
      entry.refs.push(`${coll}.${field}`);
      entry.docs += g.n;
      unknownOwners.set(key, entry);
    }
    if (orphanDocs) perRef.push(`${coll}.${field}: ${orphanDocs} record(s)`);
  }

  // Say what each unknown owner id is, so it's clear what Phase 2 must handle
  // (for example records created by a super-admin account).
  const users = db.collection("users");
  const described = [];
  for (const [key, entry] of unknownOwners) {
    let kind = "no such account";
    if (/^[a-f0-9]{24}$/i.test(key)) {
      const u = await users.findOne({ _id: new ObjectId(key) }, { projection: { category: 1 } });
      if (u) kind = `${u.category || "no category"} account`;
    } else if (key === "(missing)") kind = "field empty";
    described.push(`${key} (${kind}): ${entry.docs} record(s) in ${entry.refs.join(", ")}`);
  }
  return { perRef, described };
}

async function run() {
  const url = loadMongoUrl();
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

  const client = new MongoClient(url);
  await client.connect();
  const db = client.db();
  const summary = {
    legacyCompletionDocs: 0,
    legacyOwnerIndex: null,
    businessesCreated: 0,
    businessesUpdated: 0,
    ownersCreated: 0,
    activeBusinessSet: 0,
    errors: [],
  };

  try {
    await preflightLegacyCollection(db, summary);

    const accounts = await db
      .collection("users")
      .find(
        { category: "business" },
        { projection: { password: 0, token: 0, resetPasswordToken: 0 } },
      )
      .toArray();

    await migrateAccounts(db, accounts, summary);
    const reviews = await reportReviews(db, accounts);
    const favorites = await reportFavorites(db, accounts);
    const ownership = await reportOwnership(db, accounts);

    const verb = APPLY ? "" : "would be ";
    console.log("\n== Migration ==");
    console.log(`Legacy business accounts found: ${accounts.length}`);
    console.log(`Businesses ${verb}created: ${summary.businessesCreated}`);
    console.log(`Businesses ${verb}refreshed from their account: ${summary.businessesUpdated}`);
    console.log(`Owner memberships ${verb}created: ${summary.ownersCreated}`);
    console.log(`active_business_id ${verb}set: ${summary.activeBusinessSet}`);
    console.log(`Old BusinessCompletion documents ${verb}moved aside: ${summary.legacyCompletionDocs}`);
    console.log(`Old unique "owner" index ${verb}dropped: ${summary.legacyOwnerIndex || "none found"}`);

    console.log("\n== Report for Phase 2 (nothing changed) ==");
    console.log(
      `Reviews: ${reviews.total} total, ${reviews.byId || 0} keyed by business id, ` +
        `${reviews.bySlug || 0} keyed by name slug (to rewrite to ids), ${reviews.unresolved || 0} unresolved`,
    );
    for (const s of reviews.unresolvedSamples || []) console.log(`  unresolved review ${s}`);
    console.log(
      `Favourites with item_type "User": ${favorites.userTyped} ` +
        `(${favorites.pointingAtBusiness} point at a business; to retype as "Business")`,
    );
    if (ownership.described.length) {
      console.log("Records owned by an id that is not a business account:");
      for (const line of ownership.perRef) console.log(`  ${line}`);
      for (const line of ownership.described) console.log(`  owner ${line}`);
    } else {
      console.log("Records owned by an id that is not a business account: none");
    }

    if (summary.errors.length) {
      console.log(`\n== Problems (${summary.errors.length}) ==`);
      for (const e of summary.errors) console.log(`  ${e}`);
      process.exitCode = 1;
    }
    if (!APPLY) console.log("\nDry run only. Re-run with --apply to write these changes.");
  } finally {
    await client.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
