const mongoose = require("mongoose");

// Only the hash of the token is stored, never the raw token
const adminSessionSchema = new mongoose.Schema(
    {
        tokenHash: { type: String, required: true, unique: true },
        expiresAt: { type: Date, required: true }
    },
    { timestamps: true }
);

/**
 * TTL index: Time-to-Live index is a database index that automatically deletes records after a set period—or
 * at a specific expiration timestamp
 * 
 * MongoDB deletes the document once expiresAt has passed
 * (it checks about once a minute, so we also check expiresAt ourselves)
 */
adminSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("AdminSession", adminSessionSchema);


/**
 * What's the reason for all this?
 * 
 * 1. The admin sends a username and password to POST /api/admin/login.
 * 
 * 2. The server compares them with ADMIN_USERNAME and ADMIN_PASSWORD from .env.
 * 
 * 3. If they match, the server creates a random token, saves a hash of it in MongoDB with an expiry time,
 *    and sends the raw token back.
 * 
 * 4. On every later admin request, the frontend sends Authorization: Bearer <token>. The requireAdmin middleware
 *    hashes the token, looks it up and checks that it hasn't expired.
 */

