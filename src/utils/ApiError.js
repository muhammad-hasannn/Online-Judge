/**
 * An error that carries an HTTP status code * 
 * Controllers throw it: throw new ApiError(404, "Problem not found");
 * The central error handler turns it into the JSON response
 * 
 * it's basically a enhancement if default ApiError
 */

class ApiError extends Error {
    constructor(statusCode, message, details = null) {
        super(message);
        this.name = "ApiError";
        this.statusCode = statusCode;
        this.details = details; // optional list, e.g. which fields failed validation
    }
}

module.exports = ApiError;

