/**
 * judge.js is the judge's core logic for one submission. It creates the temp folder, compiles, loads the tests,
 * runs them one by one, decides the verdict, and cleans up. It does not know whether the sandbox is Docker or
 * local, because the sandbox is passed in.
 */

const fs = require("fs/promises");
const os = require("os");
const path = require("path");

const VERDICTS = require("./verdicts");
const { compareOutput } = require("./checker");
const { loadTests } = require("./testLoader");


const MAX_OUTPUT_BYTES = 4 * 1024 * 1024; // a program may print at most 4 MB per test

/**
 * Judges one submission from start to finish and returns a plain result object:
 * 
 * { verdict, failedTest, testsPassed, totalTests, timeMs, message }
 * 
 * failedTest is the 1-based number across samples then hidden tests (null if none failed)
 * It throws only for OUR problems (g++ missing, test files missing), never for bad user code
 */
async function judgeSubmission({ code, problemCode, timeLimitMs, memoryLimitMB }, sandbox = localSandbox) {
    
    // no default sandbox on purpose: the caller must choose one explicitly
    if (!sandbox || typeof sandbox.compile !== "function" || typeof sandbox.run !== "function") {
        throw new Error("judgeSubmission needs a sandbox with compile() and run()");
    }
    
    // Every submission gets its own folder, so two users never share a main.cpp
    const workDir = await fs.mkdtemp(path.join(os.tmpdir(), "judge-"));

    try {
        await fs.writeFile(path.join(workDir, "main.cpp"), code);

        // first compile. A failure is the user's fault: Compilation Error plus the compiler text.
        const compiled = await sandbox.compile(workDir);
        if (!compiled.ok) {
            return buildResult(VERDICTS.COMPILATION_ERROR, { message: compiled.message });
        }

        // run every test in order, stop at the first failure
        const tests = await loadTests(problemCode);
        let slowestMs = 0;

        for (let i = 0; i < tests.length; i++) {
            const test = tests[i];
            const run = await sandbox.run(workDir, test.input, {
                timeLimitMs,
                memoryLimitMB,
                maxOutputBytes: MAX_OUTPUT_BYTES
            });
            slowestMs = Math.max(slowestMs, run.timedOut ? timeLimitMs : run.timeMs);

            const fail = (verdict, message = "") =>
                buildResult(verdict, {
                    failedTest: i + 1,
                    testsPassed: i,
                    totalTests: tests.length,
                    timeMs: slowestMs,
                    message
                });

            
            if (run.timedOut) return fail(VERDICTS.TIME_LIMIT_EXCEEDED);
            if (run.outputExceeded) return fail(VERDICTS.RUNTIME_ERROR, "Program printed too much output");
            if (run.memoryExceeded) return fail(VERDICTS.MEMORY_LIMIT_EXCEEDED);
            if (run.exitCode !== 0) return fail(VERDICTS.RUNTIME_ERROR, "Program crashed or returned a non-zero exit code");
            if (!compareOutput(run.stdout, test.expected)) return fail(VERDICTS.WRONG_ANSWER);
        }

        return buildResult(VERDICTS.ACCEPTED, {
            testsPassed: tests.length,
            totalTests: tests.length,
            timeMs: slowestMs
        });
    } finally {
        // Always clean up. Retries help on Windows, where a just-killed .exe can stay locked briefly.
        await fs.rm(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
}

function buildResult(verdict, extra = {}) {
    return {
        verdict,
        failedTest: extra.failedTest ?? null,
        testsPassed: extra.testsPassed ?? 0,
        totalTests: extra.totalTests ?? 0,
        timeMs: Math.round(extra.timeMs ?? 0),
        message: extra.message ?? ""
    };
}

module.exports = { judgeSubmission };

