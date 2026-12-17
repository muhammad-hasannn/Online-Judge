const mongoose = require("mongoose");

/**
 * Allowed values, exported so the judge, worker and controllers use the same strings
 * "error" means OUR side failed (e.g. g++ missing), not the user's code
 */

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


const submissionSchema = new mongoose.Schema(
    {
        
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

        // submitted source code is capped so nobody can send a huge payload
        sourceCode: {
            type: String,
            required: [true, "Source code is required"],
            maxlength: [65536, "Source code cannot exceed 64 KB"]
        },

        // lifecycle: pending -> running -> completed (or error). The worker moves it forward.
        status: {
            type: String,
            enum: STATUSES,
            default: "pending"
        },

        verdict: {
            type: String,
            enum: { values: VERDICTS, message: "Invalid verdict" },
            default: null
        },

                /**
         * details to be filled in by the judge... field names matches what judgeSubmission() returns,
         * except timeMs is stored as runtimeMs
         */
        failedTest: { type: Number, default: null },   // number of the first failing test
        testsPassed: { type: Number, default: null },  // how many tests passed before stopping
        totalTests: { type: Number, default: null },   // how many tests the problem has
        runtimeMs: { type: Number, default: null },    // longest runtime among tests that ran

        // compiler text for Compilation Error, or a short note  like ("Program printed too much output")
        message: {
            type: String,
            default: "",
            maxlength: 4000
        }
    },
    { timestamps: true }
);

// the worker always asks: "oldest pending submission". This index makes that fast.
submissionSchema.index({ status: 1, createdAt: 1 });

// global list, newest first. _id is the tie-breaker so pages never repeat or skip rows.
// however, this feature ain't available yet
submissionSchema.index({ createdAt: -1, _id: -1 });

// same list filtered by one problem
submissionSchema.index({ problemCode: 1, createdAt: -1, _id: -1 });

module.exports = mongoose.model("Submission", submissionSchema);
module.exports.STATUSES = STATUSES;
module.exports.VERDICTS = VERDICTS;
module.exports.LANGUAGES = LANGUAGES;


