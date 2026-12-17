const ApiError = require("../utils/ApiError");

// Registered after all routes. If a request reaches this, no route matched it.
function handleNotFound(req, res, next) {
    next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

module.exports = handleNotFound;
