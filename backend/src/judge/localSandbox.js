/**
 * localSandbox.js implements the same two functions by running g++ directly on your machine, with no isolation.
 * It exists for development, and env.js blocks it in production.
 */


/**
 * A "sandbox" is any object with these two functions:
 *    compile(workDir)                    -> { ok, message }
 *    run(workDir, input, limits)         -> { exitCode, signal, stdout, timedOut, outputExceeded, timeMs }
 * 
 * This one runs directly on your machine with NO isolation. It exists so the judge
 * logic can be built and tested first. dockerSandbox.js will replace it later
 */

const path = require("path");
const { runProcess } = require("./processRunner");

const EXECUTABLE = process.platform === "win32" ? "main.exe" : "main";
const COMPILE_TIMEOUT_MS = 30000;
const MAX_COMPILER_MESSAGE = 4000;

async function compile(workDir) {
    // -O2 so solutions run at realistic speed; -std=c++17 matches what the site promises
    const result = await runProcess({
        command: "g++",
        args: ["-std=c++17", "-O2", "main.cpp", "-o", EXECUTABLE],
        cwd: workDir,
        timeoutMs: COMPILE_TIMEOUT_MS,
        maxOutputBytes: 1024 * 1024
    });

    if (result.timedOut) {
        return { ok: false, message: "Compilation took too long" };
    }
    if (result.exitCode !== 0) {
        // Hide our temporary folder path and keep the message short
        const cleaned = result.stderr.split(workDir + path.sep).join("").trim();
        return { ok: false, message: cleaned.slice(0, MAX_COMPILER_MESSAGE) };
    }
    return { ok: true, message: "" };
}

function run(workDir, input, { timeLimitMs, maxOutputBytes }) {
    return runProcess({
        command: path.join(workDir, EXECUTABLE),
        cwd: workDir,
        input,
        timeoutMs: timeLimitMs,
        maxOutputBytes
    });
}

module.exports = { compile, run };

