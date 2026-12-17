/**
 * Multer is Express middleware for handling "multipart/form-data" file uploads.
 * 
 * Standard Express body parsers can't read uploaded files, so Multer parses the
 * incoming request stream, checks file constraints/types, puts non-file form fields
 * on `req.body`, and attaches the uploaded files to `req.file` or `req.files`
 */

const multer = require("multer");
const ApiError = require("../utils/ApiError");

/**
 * files stay in memory (they are small .txt files); the controller parses them
 * and writes them out itself, so nothing is saved if validation fails.
 */
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 2 * 1024 * 1024, files: 2 }, // 2 MB per file, at most 2 files
    fileFilter: (req, file, cb) => {
        // 2. Only .txt files are accepted
        if (!file.originalname.toLowerCase().endsWith(".txt")) {
            return cb(new ApiError(400, `'${file.fieldname}' must be a .txt file`));
        }
        cb(null, true);
    }
});

// Exactly two file fields: "inputs" and "outputs". Text fields land in req.body.
const uploadTestFiles = upload.fields([
    { name: "inputs", maxCount: 1 },
    { name: "outputs", maxCount: 1 }
]);

module.exports = { uploadTestFiles };

