/**
 * worker.js is the judge's main loop. It claims the oldest pending submission, loads the problem limits, calls
 * judgeSubmission, and saves the result. It also contains recoverStuckSubmissions, runWorker and stopWorker.
 */

const Submission = require("../models/submission.model");
const Problem = require("../models/problem.model");
const { judgeSubmission } = require("./judge");

const env = require("../config/env");
const localSandbox = require("./localSandbox");
const dockerSandbox = require("./dockerSandbox");

// New addition after docker: Chosen once at startup from the SANDBOX setting in .env
const sandbox = env.sandbox === "docker" ? dockerSandbox : localSandbox;

// How long to wait before checking again when there is nothing to judge
const POLL_INTERVAL_MS = 1000;

// Shown to the public when OUR side fails. The real reason goes to the console only.
const INTERNAL_ERROR_MESSAGE = "Internal judge error. Please try again later.";

let stopping = false;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Tells the loop to stop after the submission it is judging right now
function stopWorker() {
    stopping = true;
}

/**
 * Crash recovery. If the worker died mid-judging, that submission is stuck on "running" forever.
 * On startup we put them back to "pending". This is safe because there is exactly ONE worker.
 */
async function recoverStuckSubmissions() {
    const result = await Submission.updateMany(
        { status: "running" },
        { $set: { status: "pending" } }
    );
    if (result.modifiedCount > 0) {
        console.log(`Recovered ${result.modifiedCount} stuck submission(s)`);
    }
}

/**
 * Claim the oldest pending submission. Finding it and marking it "running" happen in ONE
 * atomic database operation, so two workers could never take the same submission.
 */
function claimNextSubmission() {
    return Submission.findOneAndUpdate(
        { status: "pending" },
        { $set: { status: "running" } },
        { sort: { createdAt: 1, _id: 1 }, returnDocument: "after" }
    );
}

// server side failed (not the user's code): status "error", no verdict
async function markError(submissionId) {
    try {
        await Submission.updateOne(
            { _id: submissionId },
            { $set: { status: "error", verdict: null, message: INTERNAL_ERROR_MESSAGE } }
        );
    } catch (err) {
        console.error(`Could not mark submission ${submissionId} as error:`, err.message);
    }
}

// Judge one claimed submission and save the result
async function processSubmission(submission) {
    try {
        
        // The judge needs the limits, which live on the Problem
        const problem = await Problem.findOne({ code: submission.problemCode })
            .select("timeLimitMs memoryLimitMB") 
            .lean();
        if (!problem) {
            console.error(`Submission ${submission._id}: problem ${submission.problemCode} not found`);
            await markError(submission._id);
            return;
        }

        // Run the judge (it compiles, runs every test, stops at the first failure)
        const result = await judgeSubmission(
            {
                code: submission.sourceCode,
                problemCode: submission.problemCode,
                timeLimitMs: problem.timeLimitMs,
                memoryLimitMB: problem.memoryLimitMB // <- and here
            },
            sandbox
        );

        // Save the result. The only rename is timeMs -> runtimeMs.
        await Submission.updateOne(
            { _id: submission._id },
            {
                $set: {
                    status: "completed",
                    verdict: result.verdict,
                    failedTest: result.failedTest,
                    testsPassed: result.testsPassed,
                    totalTests: result.totalTests,
                    runtimeMs: result.timeMs,
                    message: result.message
                }
            },
            { runValidators: true }
        );
        console.log(`Submission ${submission._id}: ${result.verdict}`);

    } 
    catch (err) {
        // Anything unexpected (g++ missing, testcase files missing, DB hiccup)
        console.error(`Submission ${submission._id} failed:`, err);
        await markError(submission._id);
    }
}

// The main loop: claim, judge, repeat. Sleeps only when there is nothing to do.
async function runWorker() {
    await recoverStuckSubmissions();
        console.log(`Worker started (sandbox: ${env.sandbox}), waiting for submissions...`);

    while (!stopping) {
        let submission;
        try {
            submission = await claimNextSubmission();
        } catch (err) {
            console.error("Could not claim a submission:", err.message);
            await sleep(POLL_INTERVAL_MS);
            continue;
        }

        if (!submission) {
            await sleep(POLL_INTERVAL_MS);
            continue;
        }

        await processSubmission(submission);
    }
}

module.exports = { runWorker, stopWorker };

