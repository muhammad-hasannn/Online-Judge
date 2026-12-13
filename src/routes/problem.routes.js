const express = require("express");
const { requireAdmin } = require("../middlewares/auth.middleware");
const { uploadTestFiles } = require("../middlewares/upload.middleware");
const {
    handleCreateProblem,
    handleListProblems,
    handleGetProblem
} = require("../controllers/problem.controller");

const router = express.Router();

// 1. Public: anyone can browse problems
router.get("/", handleListProblems);
router.get("/:code", handleGetProblem);

// 2. Admin only. Auth runs BEFORE the upload so strangers cannot upload files.
router.post("/", requireAdmin, uploadTestFiles, handleCreateProblem);

module.exports = router;

