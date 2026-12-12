const express = require("express");
const { handleLogin, handleLogout, handleMe } = require("../controllers/auth.controller");
const { requireAdmin } = require("../middlewares/auth.middleware");

const router = express.Router();

router.post("/login", handleLogin);
router.post("/logout", requireAdmin, handleLogout);
router.get("/me", requireAdmin, handleMe);

module.exports = router;

