// scripts/reset.js
// Wipes problems, submissions, announcements (and optionally admin sessions)
// from MongoDB, and deletes the problem folders under src/testcases.
// Usage: node scripts/reset.js            (keeps admin sessions)
//        node scripts/reset.js --sessions (also clears admin sessions)

require("dotenv").config();
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");

const TESTCASES_DIR = path.join(__dirname, "..", "src", "testcases");
const CODE_PATTERN = /^[A-Z]{2}[0-9]{3}$/;

async function main() {
    if (process.env.NODE_ENV === "production") {
        console.error("Refusing to reset: NODE_ENV is production.");
        process.exit(1);
    }

    await mongoose.connect(process.env.MONGO_URI);
    const db = mongoose.connection.db;
    console.log(`Connected to database: ${db.databaseName}`);

    // 1. Clear collections (keeps the collections and their indexes)
    const names = ["problems", "submissions", "announcements"];
    if (process.argv.includes("--sessions")) names.push("adminsessions");

    for (const name of names) {
        const exists = await db.listCollections({ name }).hasNext();
        if (!exists) {
            console.log(`- ${name}: not found, skipped`);
            continue;
        }
        const result = await db.collection(name).deleteMany({});
        console.log(`- ${name}: deleted ${result.deletedCount} documents`);
    }

    // 2. Delete problem folders on disk (only folders named like AB101)
    if (fs.existsSync(TESTCASES_DIR)) {
        for (const entry of fs.readdirSync(TESTCASES_DIR, { withFileTypes: true })) {
            if (entry.isDirectory() && CODE_PATTERN.test(entry.name)) {
                fs.rmSync(path.join(TESTCASES_DIR, entry.name), { recursive: true, force: true });
                console.log(`- removed src/testcases/${entry.name}`);
            }
        }
    }

    await mongoose.disconnect();
    console.log("Done.");
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});

