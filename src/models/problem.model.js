const mongoose = require("mongoose");

// 1. Problem schema: everything the problem page needs, plus the limits the judge uses.
//    Sample and hidden tests are NOT stored here. They live as files in
//    src/testcases/<code>/{sample,hidden}/{input,output}/N.txt
const problemSchema = new mongoose.Schema(
    {
        // 2. Unique problem code (e.g. A101, AB101, SUM01). Also the name of its testcases folder.
        code: {
            type: String,
            required: [true, "Problem code is required"],
            unique: true,
            trim: true,
            uppercase: true,
            match: [/^[A-Z]{2}[0-9]{3}$/, "Problem code can only contain letters and digits"],
            maxlength: 20
        },

        // 3. Text fields shown on the problem page
        title: {
            type: String,
            required: [true, "Title is required"],
            trim: true,
            maxlength: 150
        },
        topic: {
            type: String,
            required: [true, "Topic is required"],
            trim: true,
            maxlength: 80
        },
        statement: {
            type: String,
            required: [true, "Statement is required"],
            trim: true
        },
        inputFormat: {
            type: String,
            required: [true, "Input format is required"],
            trim: true
        },
        outputFormat: {
            type: String,
            required: [true, "Output format is required"],
            trim: true
        },
        constraints: {
            type: String,
            trim: true,
            default: ""
        },

        // 4. Limits used by the judge. Time is in milliseconds (matches child_process timeouts).
        timeLimitMs: {
            type: Number,
            default: 1000,
            min: [100, "Time limit must be at least 100 ms"],
            max: [10000, "Time limit cannot exceed 10000 ms"]
        },
        memoryLimitMB: {
            type: Number,
            default: 256,
            min: [16, "Memory limit must be at least 16 MB"],
            max: [1024, "Memory limit cannot exceed 1024 MB"]
        }
    },
    // 5. Adds createdAt and updatedAt automatically ("Added" column in the problemset)
    { timestamps: true }
);

module.exports = mongoose.model("Problem", problemSchema);

