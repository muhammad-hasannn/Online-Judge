const mongoose = require("mongoose");

// 1. Allowed values, exported so the judge, worker and controllers use the same strings
//    "error" means OUR side failed (e.g. g++ missing), not the user's code
const STATUSES = ["pending", "running", "completed", "error"];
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

        // 5. Lifecycle: pending -> running -> completed (or error). The worker moves it forward.
        status: {
            type: String,
            enum: STATUSES,
            default: "pending"
        },

        // 6. Final result. null until the judge finishes (and stays null if status is "error").
        verdict: {
            type: String,
            enum: { values: VERDICTS, message: "Invalid verdict" },
            default: null
        },

        // 7. Details filled in by the judge. Names match what judgeSubmission() returns,
        //    except timeMs is stored as runtimeMs.
        failedTest: { type: Number, default: null },   // number of the first failing test
        testsPassed: { type: Number, default: null },  // how many tests passed before stopping
        totalTests: { type: Number, default: null },   // how many tests the problem has
        runtimeMs: { type: Number, default: null },    // longest runtime among tests that ran

        // 8. Compiler text for Compilation Error, or a short note ("Program printed too much output")
        message: {
            type: String,
            default: "",
            maxlength: 4000
        }
    },
    { timestamps: true }
);

// 9. The worker always asks: "oldest pending submission". This index makes that fast.
submissionSchema.index({ status: 1, createdAt: 1 });

// 10. Global list, newest first. _id is the tie-breaker so pages never repeat or skip rows.
submissionSchema.index({ createdAt: -1, _id: -1 });

// 11. Same list filtered by one problem
submissionSchema.index({ problemCode: 1, createdAt: -1, _id: -1 });

module.exports = mongoose.model("Submission", submissionSchema);
module.exports.STATUSES = STATUSES;
module.exports.VERDICTS = VERDICTS;
module.exports.LANGUAGES = LANGUAGES;


