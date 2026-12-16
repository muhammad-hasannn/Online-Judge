const express = require("express");

const cors = require("cors");
const config = require("./config/env");

const authRoutes = require("./routes/auth.routes");
const problemRoutes = require("./routes/problem.routes");
const submissionRoutes = require("./routes/submission.routes");
const announcementRoutes = require("./routes/announcement.routes");

const handleNotFound = require("./middlewares/notFound.middleware");
const handleError = require("./middlewares/error.middleware");


// 1. app.js only builds the Express app. index.js starts it.
const app = express();

// CORS first, so even error responses carry the headers and the browser can read them
app.use(cors({ origin: config.frontendOrigins }));

// 2. Body parser. The limit is generous because admins will upload test files as JSON later.
app.use(express.json({ limit: "5mb" }));

// 3. Temporary route to test the setup. Delete it once real routes exist.
app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
});

// 4. Actual routes

app.use("/api/admin", authRoutes);

app.use("/api/problems", problemRoutes);

app.use("/api/submissions", submissionRoutes);

app.use("/api/announcements", announcementRoutes);


// 5. Order matters: not-found handler after all routes, error handler last of all
app.use(handleNotFound);
app.use(handleError);

module.exports = app;

