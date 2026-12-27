// One-time setup of MongoDB Atlas Search for Ask WHA: seeds the synonym list
// and creates (or updates) the three search indexes in ATLAS_SEARCH_INDEX.json.
// Safe to run again: synonyms are replaced, existing indexes are updated.
//
//   node --env-file=.env scripts/setup-atlas-search.mjs            do it
//   node --env-file=.env scripts/setup-atlas-search.mjs --check    only report what exists
//
// Needs MONGODB_URL pointing at an Atlas cluster. If Atlas refuses to create
// indexes from a script on your tier, create them by hand from the same file
// (its `_readme` says how).

import { readFileSync } from "node:fs";
import mongoose from "mongoose";

const spec = JSON.parse(readFileSync(new URL("../ATLAS_SEARCH_INDEX.json", import.meta.url), "utf8"));
const checkOnly = process.argv.includes("--check");

if (!process.env.MONGODB_URL) {
  console.error("MONGODB_URL is not set. Run with: node --env-file=.env scripts/setup-atlas-search.mjs");
  process.exit(1);
}

await mongoose.connect(process.env.MONGODB_URL);
const db = mongoose.connection.db;
console.log(`Database: ${db.databaseName}`);

try {
  if (!checkOnly) {
    const synonyms = db.collection(spec.synonyms_collection);
    await synonyms.deleteMany({});
    await synonyms.insertMany(spec.synonyms.map((s) => ({ ...s })));
    console.log(`Synonyms: ${spec.synonyms.length} groups in ${spec.synonyms_collection}`);
  }

  let byHand = false;
  for (const index of spec.indexes) {
    const collection = db.collection(index.collection);
    const count = await collection.estimatedDocumentCount();
    let existing;
    try {
      existing = (await collection.listSearchIndexes(index.name).toArray())[0];
    } catch (err) {
      console.error(`${index.name}: can't read search indexes here (${err.message}).`);
      byHand = true;
      continue;
    }
    if (checkOnly) {
      console.log(`${index.name} on ${index.collection} (${count} documents): ${existing ? `${existing.status}${existing.queryable ? ", queryable" : ""}` : "missing"}`);
      continue;
    }
    try {
      if (existing) {
        await collection.updateSearchIndex(index.name, index.definition);
        console.log(`${index.name}: updated (${count} documents)`);
      } else {
        await collection.createSearchIndex({ name: index.name, definition: index.definition });
        console.log(`${index.name}: created on ${index.collection} (${count} documents)`);
      }
    } catch (err) {
      console.error(`${index.name}: could not be created from here (${err.message}).`);
      byHand = true;
    }
  }

  if (byHand) {
    console.log("\nCreate the indexes that failed by hand: Atlas › your cluster › Atlas Search › Create Search Index › JSON Editor,");
    console.log("with each index's name, collection and `definition` from ATLAS_SEARCH_INDEX.json.");
    process.exitCode = 1;
  } else if (!checkOnly) {
    console.log("\nAtlas builds the indexes in the background (usually under a minute). Check with --check: each should say READY, queryable.");
  }
} finally {
  await mongoose.disconnect();
}
