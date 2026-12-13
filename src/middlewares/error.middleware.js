const ApiError = require("../utils/ApiError");

// 1. Turns any error into one consistent response shape:
//    { "error": { "message": "...", "details": [ ... ] } }   (details only when present)
//    Express recognises an error handler by its four parameters, so `next` must stay.
function handleError(err, req, res, next) {
    // 2. If a response has already started, Express must deal with it
    if (res.headersSent) return next(err);

    let statusCode = 500;
    let message = "Internal server error";
    let details = null;

    if (err instanceof ApiError) {
        // 3. Errors we threw on purpose
        statusCode = err.statusCode;
        message = err.message;
        details = err.details;
    } else if (err.name === "CastError") {
        // 4. Invalid ObjectId or wrong-typed value (the old "500 on invalid id" bug)
        statusCode = 400;
        message = `Invalid value for '${err.path}'`;
    } else if (err.name === "ValidationError") {
        // 5. Mongoose schema validation failed
        statusCode = 400;
        message = "Validation failed";
        details = Object.values(err.errors).map((e) => ({
            field: e.path,
            message: e.message
        }));
    } else if (err.code === 11000) {
        // 6. Duplicate value in a unique field (e.g. problem code)
        statusCode = 409;
        const field = Object.keys(err.keyValue || {})[0] || "field";
        message = `A record with this ${field} already exists`;
    } else if (err.type === "entity.parse.failed") {
        // 7. express.json() could not parse the request body
        statusCode = 400;
        message = "Request body is not valid JSON";
    } else if (err.type === "entity.too.large") {
        // 8. Request body bigger than the express.json() limit
        statusCode = 413;
        message = "Request body is too large";
    } else if (err.name === "MulterError") { // addition
        // Upload problems: file too big, unexpected field, too many files
        statusCode = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
        message = err.code === "LIMIT_FILE_SIZE"
            ? "Uploaded file is too large (max 2 MB per file)"
            : `Upload error: ${err.message}`;    
    } else {
        // 9. Anything unexpected: log the real error, send a generic message
        console.error(err);
    }

    const body = { error: { message } };
    if (details) body.error.details = details;

    res.status(statusCode).json(body);
}

module.exports = handleError;

