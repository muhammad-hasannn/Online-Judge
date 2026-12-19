const Announcement = require("../models/announcement.model");
const Problem = require("../models/problem.model");
const ApiError = require("../utils/ApiError");

// Page size for the home page. The client can ask for less or more, up to MAX_LIMIT.
const DEFAULT_LIMIT = 5;
const MAX_LIMIT = 20;

// Same strict format as problem.controller.js
const CODE_PATTERN = /^[A-Z]{2}[0-9]{3}$/;
const MAX_CODES = 10;
const MAX_TEXT_LENGTH = 1000;

// Query values arrive as strings. Accept only whole numbers of 1 or more.
function parsePositiveInt(value, fallback, name) {
    if (value === undefined) return fallback;

    const number = Number(value);
    if (!Number.isInteger(number) || number < 1) {
        throw new ApiError(400, `'${name}' must be a positive whole number`);
    }
    return number;
}

// Shape one announcement for the client (no _id or __v of the problems, no Mongo internals)
function toPublicAnnouncement(doc) {
    return {
        id: doc._id,
        type: doc.type,
        title: doc.title,
        text: doc.text ?? "",
        createdAt: doc.createdAt,
        problems: doc.problems
    };
}

/**
 * path: /api/announcements?page=1&limit=5
 * req path: GET
 * 
 * (public) - newest first
 */
const handleListAnnouncements = async (req, res) => {
    const page = parsePositiveInt(req.query.page, 1, "page");
    const limit = Math.min(parsePositiveInt(req.query.limit, DEFAULT_LIMIT, "limit"), MAX_LIMIT);

    /**
     * Fetch the page and the total count together
     * _id is a tie-breaker so two posts with the same createdAt never swap places between pages
     */
    const [announcements, total] = await Promise.all([
        Announcement.find()
            .sort({ createdAt: -1, _id: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .populate({ path: "problems", select: "code title topic -_id" })
            .lean(),
        Announcement.countDocuments()
    ]);

    // The frontend uses totalPages to draw the page numbers at the bottom
    res.json({
        announcements: announcements.map(toPublicAnnouncement),
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit)
        }
    });
};

/**
 * Validates the body of POST /api/announcements.
 * Returns the cleaned values, or throws one 400 listing every failed field.
 */
function parseAnnouncementBody(body) {
    const details = [];
    let codes = [];
    let text = "";

    // 1) problemCodes: array of 1..10 strings, each AB123 after trim + uppercase
    if (!Array.isArray(body.problemCodes)) {
        details.push({ field: "problemCodes", message: "problemCodes must be an array of problem codes" });
    } else if (body.problemCodes.length < 1 || body.problemCodes.length > MAX_CODES) {
        details.push({ field: "problemCodes", message: `problemCodes must contain 1 to ${MAX_CODES} codes` });
    } else {
        for (const item of body.problemCodes) {
            const code = typeof item === "string" ? item.trim().toUpperCase() : "";
            if (!CODE_PATTERN.test(code)) {
                details.push({
                    field: "problemCodes",
                    message: `Invalid problem code ${JSON.stringify(item)} (expected two letters and three digits, e.g. AB101)`
                });
            } else {
                codes.push(code);
            }
        }
        // remove duplicates: keep the first occurrence and the original order
        codes = [...new Set(codes)];
    }

    // 2) text: optional string, trimmed, max 1000 characters
    if (body.text !== undefined) {
        if (typeof body.text !== "string") {
            details.push({ field: "text", message: "text must be a string" });
        } else {
            text = body.text.trim();
            if (text.length > MAX_TEXT_LENGTH) {
                details.push({ field: "text", message: `text must be at most ${MAX_TEXT_LENGTH} characters` });
            }
        }
    }

    if (details.length > 0) {
        throw new ApiError(400, "Validation failed", details);
    }
    return { codes, text };
}

/**
 * path: /api/announcements
 * req type: POST
 *
 * (admin only, JSON)
 * one announcement for a batch of problems that already exist
 */
const handleCreateAnnouncement = async (req, res) => {
    const { codes, text } = parseAnnouncementBody(req.body || {});

    // look up all codes in one query, then put the results back in the order the admin sent
    const found = await Problem.find({ code: { $in: codes } })
        .select("_id code title topic")
        .lean();
    const byCode = new Map(found.map((p) => [p.code, p]));

    const missing = codes.find((code) => !byCode.has(code));
    if (missing) {
        throw new ApiError(404, `Problem ${missing} not found`);
    }
    const ordered = codes.map((code) => byCode.get(code));

    const count = ordered.length;
    const announcement = await Announcement.create({
        type: "problems_added",
        title: `${count} Problem${count === 1 ? "" : "s"} Added`,
        text,
        problems: ordered.map((p) => p._id)
    });

    // same shape as the list endpoint: problems as { code, title, topic } in the requested order
    res.status(201).json({
        announcement: toPublicAnnouncement({
            ...announcement.toObject(),
            problems: ordered.map(({ code, title, topic }) => ({ code, title, topic }))
        })
    });
};


module.exports = { handleListAnnouncements, handleCreateAnnouncement };

