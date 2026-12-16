require("dotenv").config();

const required = ["MONGO_URI", "ADMIN_USERNAME", "ADMIN_PASSWORD"];

for (const key of required) {
    if (!process.env[key]) {
        console.error(`Missing required environment variable: ${key}`);
        process.exit(1);
    }
}

// 1. Which sandbox the worker uses. Defaults to docker so a missing line in .env is safe.
const sandbox = process.env.SANDBOX || "docker";
if (!["local", "docker"].includes(sandbox)) {
    console.error(`Invalid SANDBOX value "${sandbox}". Use "local" or "docker".`);
    process.exit(1);
}

// 2. The local sandbox has no isolation, so it is for development only
if (sandbox === "local" && process.env.NODE_ENV === "production") {
    console.error('SANDBOX="local" runs submitted code with no isolation and is not allowed in production.');
    process.exit(1);
}

module.exports = {
    nodeEnv: process.env.NODE_ENV || "development",
    port: Number(process.env.PORT) || 5000,
    mongoUri: process.env.MONGO_URI,

    // Browsers only let the frontend call this API if its origin is listed here
    frontendOrigins: (process.env.FRONTEND_ORIGIN || "http://localhost:5173")
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean),
    
    sandbox,
    admin: {
        username: process.env.ADMIN_USERNAME,
        password: process.env.ADMIN_PASSWORD
    }
};