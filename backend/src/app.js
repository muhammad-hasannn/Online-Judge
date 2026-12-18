const express = require("express");

const cors = require("cors");
const config = require("./config/env");

const authRoutes = require("./routes/auth.routes");
const problemRoutes = require("./routes/problem.routes");
const submissionRoutes = require("./routes/submission.routes");
const announcementRoutes = require("./routes/announcement.routes");

const handleNotFound = require("./middlewares/notFound.middleware");
const handleError = require("./middlewares/error.middleware");


// building the app
const app = express();


/**
 * CORS: cross-origin resource sharing
 * a browser security mechanism that controls how web pagesnfrom one origin (domain, protocol, or port) can request
 * resource from different origin...
 * 
 * we configure this manually because
 * configuring CORS means telling your backend server which external frontend origins are allowed to access your API.
 */
app.use(cors({ origin: config.frontendOrigins }));

// middleware: tells your server to accept incoming JSON payloads and caps their maximum size at 5 mb
app.use(express.json({ limit: "5mb" }));


// ACTUAL ROUTES
app.use("/api/announcements", announcementRoutes);
app.use("/api/problems", problemRoutes);
app.use("/api/submissions", submissionRoutes);
app.use("/api/admin", authRoutes);


// not-found handler after all routes, error handler last of all (order matters)
app.use(handleNotFound);
app.use(handleError);

module.exports = app;

