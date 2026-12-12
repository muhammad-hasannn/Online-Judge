const AdminSession = require("../models/adminSession.model");
const { hashToken } = require("../utils/token");

const requireAdmin = async (req, res, next) => {
    // 1. Expect the header "Authorization: Bearer <token>"
    const header = req.headers.authorization || "";
    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token) {
        return res.status(401).json({
            error: { code: "UNAUTHORIZED", message: "Admin login required." }
        });
    }

    // 2. Find a session whose hash matches and which has not expired
    const session = await AdminSession.findOne({
        tokenHash: hashToken(token),
        expiresAt: { $gt: new Date() }
    });
    if (!session) {
        return res.status(401).json({
            error: { code: "UNAUTHORIZED", message: "Invalid or expired token." }
        });
    }

    // 3. Make the session available to later handlers, then continue
    req.adminSession = session;
    next();
};

module.exports = { requireAdmin };

