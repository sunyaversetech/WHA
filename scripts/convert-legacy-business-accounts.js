// Phase 6 of the user-first business migration: the cleanup.
//
// Before this runs, an old business sign-up is a User with category
// "business" whose id is also its Business's id. After it, that account is an
// ordinary person (category "user") who owns the business through
// BusinessMember, exactly like someone who signed up on the app or the new
// website. Nothing else about the account changes: same id, email, password,
// and the Business keeps its id, so bookings, events, reviews and links are
// untouched.
//
// What the owner notices: nothing at the business login page. They can now
// also sign in as a customer with the same email and password, and open their
// business from "My businesses".
//
// An account is converted only when all of this is true (otherwise it is
// listed and left alone):
//   - a Business with the same id exists (scripts/migrate-businesses.js made it);
//   - an active "owner" BusinessMember links the account to that Business.
//
// Run scripts/migrate-businesses.js --apply first, and deploy the user-first
// backend first: older code treats category "user" accounts as customers only.
//
// Usage (dry run by default; nothing is written without --apply):
//   MONGODB_URL="<connection string>" node scripts/convert-legacy-business-accounts.js
//   MONGODB_URL="<connection string>" node scripts/convert-legacy-business-accounts.js --apply
//   MONGODB_URL="<connection string>" node scripts/convert-legacy-business-accounts.js --revert --apply
// Reads MONGODB_URL from .env if not passed. Refuses any database other than
// wha_test unless I_UNDERSTAND_THIS_IS_PRODUCTION=1.
//
// Each converted account is stamped with converted_from_business_at, so
// --revert can put exactly those accounts back to category "business".
// Safe to re-run: converted accounts are skipped.

const fs = require("fs");
const path = require("path");
const { MongoClient } = require("mongodb");

const APPLY = process.argv.includes("--apply");
const REVERT = process.argv.includes("--revert");

function loadMongoUrl() {
  if (process.env.MONGODB_URL) return process.env.MONGODB_URL;
  const envPath = path.join(__dirname, "..", ".env");
  if (fs.existsSync(envPath)) {
    const line = fs
      .readFileSync(envPath, "utf8")
      .split(/\r?\n/)
      .find((l) => l.trim().startsWith("MONGODB_URL"));
    if (line) return line.split("=").slice(1).join("=").trim().replace(/^["']|["']$/g, "");
  }
  throw new Error("MONGODB_URL not set and not found in .env");
}

async function run() {
  const url = loadMongoUrl();
  const dbNameMatch = url.match(/\/([a-zA-Z0-9_-]+)(\?|$)/);
  const dbName = dbNameMatch ? dbNameMatch[1] : "(unknown)";
  const what = REVERT ? "revert" : "convert";
  console.log(`Database: ${dbName} (${what}; ${APPLY ? "APPLY: writing changes" : "dry run: no writes"})`);
  if (dbName !== "wha_test" && !process.env.I_UNDERSTAND_THIS_IS_PRODUCTION) {
    throw new Error(
      `Refusing to run against "${dbName}": this may not be wha_test. Set ` +
        `I_UNDERSTAND_THIS_IS_PRODUCTION=1 once you've checked the connection string is the one you mean.`,
    );
  }

  const client = new MongoClient(url);
  await client.connect();
  try {
    const db = client.db();
    const users = db.collection("users");
    const businesses = db.collection("businesses");
    const members = db.collection("businessmembers");

    if (REVERT) {
      const filter = { category: "user", converted_from_business_at: { $exists: true } };
      const n = await users.countDocuments(filter);
      console.log(`Converted accounts that ${APPLY ? "are being" : "would be"} put back to "business": ${n}`);
      if (APPLY && n) {
        const r = await users.updateMany(filter, {
          $set: { category: "business" },
          $unset: { converted_from_business_at: "" },
        });
        console.log(`Reverted: ${r.modifiedCount}`);
      }
      return;
    }

    const legacy = await users
      .find({ category: "business" }, { projection: { email: 1, business_name: 1, active_business_id: 1, deletedAt: 1 } })
      .toArray();
    console.log(`Old business accounts found: ${legacy.length}`);

    let converted = 0;
    const skipped = [];
    for (const u of legacy) {
      const label = `${u.business_name || "(no name)"} <${u.email || "no email"}>`;
      const business = await businesses.findOne({ _id: u._id }, { projection: { _id: 1 } });
      if (!business) {
        skipped.push(`${label}: no Business record with this id (run migrate-businesses.js first)`);
        continue;
      }
      const owner = await members.findOne(
        { business_id: u._id, user_id: u._id, role: "owner", status: "active" },
        { projection: { _id: 1 } },
      );
      if (!owner) {
        skipped.push(`${label}: no active owner membership (run migrate-businesses.js first)`);
        continue;
      }
      converted++;
      if (APPLY) {
        // The category check makes a second run, or a run racing another, a no-op.
        await users.updateOne(
          { _id: u._id, category: "business" },
          {
            $set: {
              category: "user",
              // The business this person acts for at the business login page.
              active_business_id: u.active_business_id || u._id,
              converted_from_business_at: new Date(),
            },
          },
        );
      }
    }

    console.log(`Accounts ${APPLY ? "converted" : "that would be converted"}: ${converted}`);
    if (skipped.length) {
      console.log(`Left alone: ${skipped.length}`);
      for (const s of skipped) console.log(`  - ${s}`);
    }
    if (!APPLY) console.log("\nDry run: nothing was written. Add --apply to convert.");
  } finally {
    await client.close();
  }
}

run().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
