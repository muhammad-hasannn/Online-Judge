const express = require("express");
const {
    handleCreateSubmission,
    handleGetSubmission,
    handleListSubmissions
} = require("../controllers/submission.controller");

const router = express.Router();

// All public: there are no user accounts, so anyone can submit and browse.
router.get("/", handleListSubmissions);
router.get("/:id", handleGetSubmission);
router.post("/", handleCreateSubmission);

module.exports = router;

