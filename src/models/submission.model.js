const mongoose = require("mongoose");

// 1. Allowed values, exported so the judge and controllers use the same strings
const STATUSES = ["pending", "running", "completed"];
const VERDICTS = [
    "Accepted",
    "Wrong Answer",
    "Time Limit Exceeded",
    "Memory Limit Exceeded",
    "Runtime Error",
    "Compilation Error"
];
const LANGUAGES = ["cpp17"];

// 2. Submission schema: one row per submitted solution. No user field (admin-only system).
const submissionSchema = new mongoose.Schema(
    {
        // 3. Which problem this solves. Same string as Problem.code, used to find the testcases folder.
        problemCode: {
            type: String,
            required: [true, "Problem code is required"],
            trim: true,
            uppercase: true
        },

        language: {
            type: String,
            enum: LANGUAGES,
            default: "cpp17"
        },

        // 4. The submitted source code, capped so nobody can send a huge payload
        sourceCode: {
            type: String,
            required: [true, "Source code is required"],
            maxlength: [65536, "Source code cannot exceed 64 KB"]
        },

        // 5. Lifecycle: pending -> running -> completed (the worker moves it forward)
        status: {
            type: String,
            enum: STATUSES,
            default: "pending"
        },

        // 6. Final result. null until the judge finishes.
        verdict: {
            type: String,
            enum: { values: VERDICTS, message: "Invalid verdict" },
            default: null
        },

        // 7. Details filled in by the judge
        failedTest: { type: Number, default: null },   // number of the first failing test
        runtimeMs: { type: Number, default: null },    // longest runtime among tests that ran
        compileOutput: {                               // compiler error text for Compilation Error
            type: String,
            default: "",
            maxlength: 4000
        }
    },
    { timestamps: true }
);

// 8. The worker always asks: "oldest pending submission". This index makes that fast.
submissionSchema.index({ status: 1, createdAt: 1 });

// 9. For listing submissions of one problem, newest first
submissionSchema.index({ problemCode: 1, createdAt: -1 });

module.exports = mongoose.model("Submission", submissionSchema);
module.exports.STATUSES = STATUSES;
module.exports.VERDICTS = VERDICTS;
module.exports.LANGUAGES = LANGUAGES;

