const app = require("./src/app");
const config = require("./src/config/env");

const { connectDB, disconnectDB } = require("./src/config/db");

async function startServer() {
    // 1. Connect to the database first
    try {
        await connectDB();
    } catch (err) {
        console.error("Failed to connect to MongoDB:", err.message);
        process.exit(1); // immediately terminating the program, and telling the OS that it ended with error
    }

    // 2. Then start accepting requests
    const server = app.listen(config.port, () => {
        console.log(`Server running on port ${config.port}`);
    });

    // 3. Shut down cleanly on Ctrl+C
    process.on("SIGINT", async () => {
        server.close();
        await disconnectDB();
        process.exit(0);
    });
}

startServer();

