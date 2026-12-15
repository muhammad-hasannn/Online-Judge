require("dotenv").config();

const required = ["MONGO_URI", "ADMIN_USERNAME", "ADMIN_PASSWORD"];

for (const key of required) {
    if (!process.env[key]) {
        console.error(`Missing required environment variable: ${key}`);
        process.exit(1);
    }
}

// 1. Which sandbox the worker uses to run submitted code
const sandbox = process.env.SANDBOX || "local";
if (!["local", "docker"].includes(sandbox)) {
    console.error(`Invalid SANDBOX value "${sandbox}". Use "local" or "docker".`);
    process.exit(1);
}

module.exports = {
    nodeEnv: process.env.NODE_ENV || "development",
    port: Number(process.env.PORT) || 5000,
    mongoUri: process.env.MONGO_URI,
    sandbox,
    admin: {
        username: process.env.ADMIN_USERNAME,
        password: process.env.ADMIN_PASSWORD
    }
};