const Announcement = require("../models/announcement.model");
const ApiError = require("../utils/ApiError");

// Page size for the home page. The client can ask for less or more, up to MAX_LIMIT.
const DEFAULT_LIMIT = 5;
const MAX_LIMIT = 20;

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

module.exports = { handleListAnnouncements };

