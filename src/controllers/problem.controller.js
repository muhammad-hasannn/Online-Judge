const Problem = require("../models/problem.model");
const Announcement = require("../models/announcement.model");
const ApiError = require("../utils/ApiError");
const {
    SAMPLE_COUNT,
    parseTests,
    validateTestPair,
    writeTestcaseFolder,
    removeTestcaseFolder,
    readSamples
} = require("../utils/testcases");

// 1. Strictly two uppercase letters then three digits (AB101)
const CODE_PATTERN = /^[A-Z]{2}[0-9]{3}$/;

// 2. Fields copied from the form into the Problem. Numbers arrive as strings in
//    multipart forms; Mongoose converts them.
const FORM_FIELDS = [
    "title", "topic", "statement", "inputFormat", "outputFormat",
    "constraints", "timeLimitMs", "memoryLimitMB"
];

// 3. Remove Mongo internals before sending a problem to the client
function toPublicProblem(doc) {
    const { _id, __v, ...fields } = doc;
    return fields;
}

// POST /api/problems  (admin only, multipart/form-data)
const handleCreateProblem = async (req, res) => {
    const body = req.body || {};

    // 1. Code must already be in the exact format. Lowercase is rejected, not fixed.
    const code = typeof body.code === "string" ? body.code.trim() : "";
    if (!CODE_PATTERN.test(code)) {
        throw new ApiError(
            400,
            "Problem code must be two uppercase letters followed by three digits (e.g. AB101)"
        );
    }

    // 2. Both files are required
    const inputsFile = req.files?.inputs?.[0];
    const outputsFile = req.files?.outputs?.[0];
    if (!inputsFile || !outputsFile) {
        throw new ApiError(400, "Both 'inputs' and 'outputs' .txt files are required");
    }

    // 3. Parse and check the tests before touching the disk or the database
    const inputs = parseTests(inputsFile.buffer, "inputs");
    const outputs = parseTests(outputsFile.buffer, "outputs");
    validateTestPair(inputs, outputs);

    // 4. Validate the text fields with the Mongoose schema (nothing is saved yet)
    const data = { code };
    for (const field of FORM_FIELDS) {
        if (typeof body[field] === "string" && body[field].trim() !== "") {
            data[field] = body[field];
        }
    }
    const problem = new Problem(data);
    await problem.validate();

    // 5. Friendly duplicate check (the unique index is the final safety net)
    if (await Problem.exists({ code })) {
        throw new ApiError(409, `Problem ${code} already exists`);
    }

    // 6. Write the test files, then the database records. If anything fails
    //    after this point, undo whatever was already done.
    await writeTestcaseFolder(code, inputs, outputs);

    let problemSaved = false;
    let announcement;
    try {
        await problem.save();
        problemSaved = true;

        const title = "1 Problem Added";
        announcement = await Announcement.create({ title, problems: [problem._id] });
    } catch (err) {
        if (problemSaved) await Problem.deleteOne({ _id: problem._id });
        await removeTestcaseFolder(code);
        throw err;
    }

    res.status(201).json({
        problem: toPublicProblem(problem.toObject()),
        tests: {
            total: inputs.length,
            samples: SAMPLE_COUNT,
            hidden: inputs.length - SAMPLE_COUNT
        },
        announcement: { id: announcement._id, title: announcement.title }
    });
};

// GET /api/problems  (public) - oldest first, like the problemset table
const handleListProblems = async (req, res) => {
    const problems = await Problem.find()
        .sort({ createdAt: 1 })
        .select("code title topic timeLimitMs memoryLimitMB createdAt -_id")
        .lean();

    res.json({ problems });
};

// GET /api/problems/:code  (public) - statement plus sample tests only
const handleGetProblem = async (req, res) => {
    // 1. Lookups are case-insensitive for the user, so "ab101" finds AB101
    const code = req.params.code.toUpperCase();
    if (!CODE_PATTERN.test(code)) {
        throw new ApiError(404, "Problem not found");
    }

    const problem = await Problem.findOne({ code }).lean();
    if (!problem) {
        throw new ApiError(404, "Problem not found");
    }

    // 2. readSamples only reads the sample/ folder, so hidden tests can never leak from here
    const samples = await readSamples(code);

    res.json({ problem: { ...toPublicProblem(problem), samples } });
};

module.exports = { handleCreateProblem, handleListProblems, handleGetProblem };

