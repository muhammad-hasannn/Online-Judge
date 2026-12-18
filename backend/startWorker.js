const { connectDB, disconnectDB } = require("./src/config/db");
const { runWorker, stopWorker } = require("./src/judge/worker");

async function startWorker() {
    // 1. Same as index.js: connect to the database first
    try {
        await connectDB();
    } catch (err) {
        console.error("Failed to connect to MongoDB:", err.message);
        process.exit(1);
    }

    // 2. First Ctrl+C: finish the current submission, then exit. Second Ctrl+C: quit immediately.
    let interrupted = false;
    process.on("SIGINT", () => {
        if (interrupted) process.exit(1);
        interrupted = true;
        console.log("Stopping after the current submission... (press Ctrl+C again to force quit)");
        stopWorker();
    });

    // 3. Runs until stopWorker() is called, then we close the DB connection
    await runWorker();
    await disconnectDB();
    process.exit(0);
}

startWorker();

