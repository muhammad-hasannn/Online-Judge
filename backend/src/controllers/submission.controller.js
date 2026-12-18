const Submission = require("../models/submission.model");
const Problem = require("../models/problem.model");
const ApiError = require("../utils/ApiError");

const { LANGUAGES } = Submission;

// A MongoDB ObjectId is exactly 24 hex characters
const ID_PATTERN = /^[0-9a-f]{24}$/i;

// Pagination defaults for the global list
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

// The list view is lean on purpose: no source code and no message (up to 4000 chars per row)
const LIST_FIELDS =
    "problemCode language status verdict failedTest testsPassed totalTests runtimeMs createdAt";

/**
 * shape sent to the client: _id becomes id, Mongo internals and the source code are removed.
 * source code is never returned by any endpoint.
 */
function toPublicSubmission(doc) {
    const { _id, __v, sourceCode, ...fields } = doc;
    return { id: _id, ...fields };
}

// Reads a query-string number such as ?page=2. Missing means "use the fallback".
function parseQueryNumber(value, fallback, name, max = Number.MAX_SAFE_INTEGER) {
    if (value === undefined) return fallback;

    const valid = typeof value === "string" && /^[0-9]+$/.test(value);
    const number = valid ? parseInt(value, 10) : 0;
    if (!valid || number < 1 || !Number.isSafeInteger(number)) {
        throw new ApiError(400, `'${name}' must be a whole number of 1 or more`);
    }
    return Math.min(number, max);
}

/**
 * path: /api/submissions
 * req type: POST
 * 
 * (public)
 */
const handleCreateSubmission = async (req, res) => {
    const body = req.body || {};

    // Problem code: normalised like everywhere else (trim + uppercase)
    const problemCode =
        typeof body.problemCode === "string" ? body.problemCode.trim().toUpperCase() : "";
    if (problemCode === "") {
        throw new ApiError(400, "Problem code is required");
    }

    // Source code must be a non-empty string (the 64 KB cap is checked by the schema)
    if (typeof body.sourceCode !== "string" || body.sourceCode.trim() === "") {
        throw new ApiError(400, "Source code is required and cannot be empty");
    }

    // Language is optional and defaults to cpp17, but if sent it must be supported
    const data = { problemCode, sourceCode: body.sourceCode };
    if (body.language !== undefined) {
        if (!LANGUAGES.includes(body.language)) {
            throw new ApiError(400, `Unsupported language. Supported: ${LANGUAGES.join(", ")}`);
        }
        data.language = body.language;
    }

    // The problem must exist before we accept a submission for it
    if ( !(await Problem.exists( { code: problemCode } )) ) {
        throw new ApiError(404, "Problem not found");
    }

    // Save as "pending" and return at once. The worker judges it later.
    const submission = await Submission.create(data);

    res.status(201).json({ submission: toPublicSubmission(submission.toObject()) });
};

/**
 * path: /api/submissions/:id
 * req type: GET
 * 
 * (public) - the frontend polls this until a verdict appears
 */
const handleGetSubmission = async (req, res) => {
    const { id } = req.params;

    // A malformed id cannot match anything, so it is simply "not found"
    if (!ID_PATTERN.test(id)) {
        throw new ApiError(404, "Submission not found");
    }

    const submission = await Submission.findById(id).select("-sourceCode -__v").lean();
    if (!submission) {
        throw new ApiError(404, "Submission not found");
    }

    res.json({ submission: toPublicSubmission(submission) });
};

/**
 * path: /api/submissions?page=1&limit=20&problemCode=AB101
 * req type: GET
 * 
 * (public) - global list, newest first  
 */
const handleListSubmissions = async (req, res) => {

    // read and check the query string
    const page = parseQueryNumber(req.query.page, DEFAULT_PAGE, "page");
    const limit = parseQueryNumber(req.query.limit, DEFAULT_LIMIT, "limit", MAX_LIMIT);

    const filter = {};
    if (req.query.problemCode !== undefined) {
        if (typeof req.query.problemCode !== "string" || req.query.problemCode.trim() === "") {
            throw new ApiError(400, "'problemCode' must be a single non-empty value");
        }
        filter.problemCode = req.query.problemCode.trim().toUpperCase();
    }

    // Fetch one page and the total count together
    const [submissions, total] = await Promise.all([
        Submission.find(filter)
            .sort({ createdAt: -1, _id: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .select(LIST_FIELDS)
            .lean(),
        Submission.countDocuments(filter)
    ]);

    res.json({
        submissions: submissions.map(toPublicSubmission),
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
    });
};

module.exports = { handleCreateSubmission, handleGetSubmission, handleListSubmissions };

