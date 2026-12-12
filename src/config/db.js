const mongoose = require("mongoose");
const config = require("./env");

// 1. Log connection events so problems are visible after the first connect
mongoose.connection.on("disconnected", () => {
    console.warn("MongoDB disconnected");
});

mongoose.connection.on("reconnected", () => {
    console.log("MongoDB reconnected");
});

mongoose.connection.on("error", (err) => {
    console.error("MongoDB connection error:", err.message);
});

// 2. Connect once at startup. Throws on failure so the caller decides what to do
async function connectDB() {
    await mongoose.connect(config.mongoUri, {
        serverSelectionTimeoutMS: 5000
        /**
         * serverSelectionTimeoutMS: 5000 makes the connection attempt fail after 5 seconds if MongoDB isn't running.
         * The default is 30 seconds, which feels like the app is frozen.
         */

    });
    console.log("MongoDB connected");
}

// 3. Close the connection cleanly when the server shuts down
async function disconnectDB() {
    await mongoose.connection.close();
    console.log("MongoDB connection closed");
}

module.exports = { connectDB, disconnectDB };

