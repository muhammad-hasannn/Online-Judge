const env = require("../config/env");
const AdminSession = require("../models/adminSession.model");
const { generateToken, hashToken, safeEqual } = require("../utils/token");

const SESSION_HOURS = 12;

/**
 * path: /api/admin/login
 * req type: POST
 * 
 */
const handleLogin = async (req, res) => {

    // Read and validate the body (req.body can be undefined if no JSON was sent)
    const { username, password } = req.body || {};
    if (typeof username !== "string" || typeof password !== "string" || !username || !password) {
        return res.status(400).json({
            error: { code: "VALIDATION_ERROR", message: "Username and password are required." }
        });
    }

    // Compare both fields before deciding, so the time taken does not reveal which one was wrong
    const usernameOk = safeEqual(username, env.admin.username);
    const passwordOk = safeEqual(password, env.admin.password);
    
    if (!usernameOk || !passwordOk) {
        return res.status(401).json({
            error: { code: "INVALID_CREDENTIALS", message: "Invalid username or password." }
        });
    }

    // Create the token and save only its hash
    const token = generateToken();
    const expiresAt = new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000);
    await AdminSession.create({ tokenHash: hashToken(token), expiresAt });

    // The raw token is sent only this once
    return res.status(200).json({ token, expiresAt });
};

/**
 * path: /api/admin/logout
 * req type: POST
 * 
 */
const handleLogout = async (req, res) => {
    // requireAdmin already found the session, so just delete it
    await AdminSession.deleteOne({ _id: req.adminSession._id });
    return res.status(200).json({ message: "Logged out." });
};

/**
 * path: /api/admin/me
 * req type: GET
 * 
 */
const handleMe = async (req, res) => {
    // Lets the frontend check "am I still logged in?" when the page loads
    return res.status(200).json({
        role: "admin",
        expiresAt: req.adminSession.expiresAt
    });
};

module.exports = { handleLogin, handleLogout, handleMe };

