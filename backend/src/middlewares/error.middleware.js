const ApiError = require("../utils/ApiError");

/**
 * Turns any error into one consistent response shape:
 * { "error": { "message": "...", "details": [ ... ] } }   (details only when present)
 * 
 * Express recognises an error handler by its four parameters, so `next` must stay.
 */

function handleError(err, req, res, next) {

    // if a response has already started, Express must deal with it
    if (res.headersSent) return next(err);

    let statusCode = 500;
    let message = "Internal server error";
    let details = null;

    
    // Errors we threw on purpose   
    if (err instanceof ApiError) {      
        statusCode = err.statusCode;
        message = err.message;
        details = err.details;
    }
    
    // Invalid ObjectId or wrong-typed value (the old "500 on invalid id" bug)
    else if (err.name === "CastError") {        
        statusCode = 400;
        message = `Invalid value for '${err.path}'`;
    }
    
    // Mongoose schema validation failed
    else if (err.name === "ValidationError") {
        statusCode = 400;
        message = "Validation failed";
        details = Object.values(err.errors).map((e) => ({
            field: e.path,
            message: e.message
        }));
    }
    
    // Duplicate value in a unique field (e.g. problem code)
    else if (err.code === 11000) {        
        statusCode = 409;
        const field = Object.keys(err.keyValue || {})[0] || "field";
        message = `A record with this ${field} already exists`;
    } 
    
    // express.json() could not parse the request body
    else if (err.type === "entity.parse.failed") {        
        statusCode = 400;
        message = "Request body is not valid JSON";
    }
    
    // Request body bigger than the express.json() limit
    else if (err.type === "entity.too.large") {        
        statusCode = 413;
        message = "Request body is too large";
    }
    
    // Upload problems: file too big, unexpected field, too many files
    else if (err.name === "MulterError") {        
        statusCode = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
        message = err.code === 
            "LIMIT_FILE_SIZE"
            ? "Uploaded file is too large (max 2 MB per file)"
            : `Upload error: ${err.message}`;    
    }
    
    // Anything unexpected: log the real error, send a generic message
    else {        
        console.error(err);
    }

    const body = { error: { message } };
    if (details) body.error.details = details;
    res.status(statusCode).json(body);
}

module.exports = handleError;

