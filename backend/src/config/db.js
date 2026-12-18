const mongoose = require("mongoose");
const config = require("./env");

/**
 * these are listeners.
 * they watch ongoing database health after the initial connection succeeds
 * 
 * and we're loging every connection event so problems are visible after the first connect
 */
mongoose.connection.on("disconnected", () => {
    console.warn("MongoDB disconnected");
});

mongoose.connection.on("reconnected", () => {
    console.log("MongoDB reconnected");
});

mongoose.connection.on("error", (err) => {
    console.error("MongoDB connection error:", err.message);
});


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

// close the connection cleanly when the server shuts down
async function disconnectDB() {
    await mongoose.connection.close();
    console.log("MongoDB connection closed");
}

module.exports = { connectDB, disconnectDB };

