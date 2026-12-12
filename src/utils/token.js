const crypto = require("crypto");

// 1. 32 random bytes as hex = 64 characters, impossible to guess
const generateToken = () => crypto.randomBytes(32).toString("hex");

// 2. Same token always gives the same hash, so we can look it up
const hashToken = (token) =>
    crypto.createHash("sha256").update(token).digest("hex");

// 3. Constant-time comparison. Both sides are hashed first so they have
//    equal length, which timingSafeEqual requires
const safeEqual = (a, b) => {
    const hashA = crypto.createHash("sha256").update(String(a)).digest();
    const hashB = crypto.createHash("sha256").update(String(b)).digest();
    return crypto.timingSafeEqual(hashA, hashB);
};

module.exports = { generateToken, hashToken, safeEqual };

