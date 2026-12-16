const express = require("express");
const { handleListAnnouncements } = require("../controllers/announcement.controller");

const router = express.Router();

// Public: the home page needs no login
router.get("/", handleListAnnouncements);

module.exports = router;

