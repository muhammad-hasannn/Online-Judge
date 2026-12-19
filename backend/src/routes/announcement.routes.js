const express = require("express");
const { requireAdmin } = require("../middlewares/auth.middleware");
const {
    handleListAnnouncements,
    handleCreateAnnouncement
} = require("../controllers/announcement.controller");

const router = express.Router();

// Public: the home page needs no login
router.get("/", handleListAnnouncements);

// Admin only: one announcement for a batch of already-published problems
router.post("/", requireAdmin, handleCreateAnnouncement);

module.exports = router;

