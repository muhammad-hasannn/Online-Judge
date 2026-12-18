/**
 * dockerSandbox.js implements compile and run using docker run with the isolation flags. This is the real sandbox.
 */

/**
 * Same contract as localSandbox.js:
 *    compile(workDir)                    -> { ok, message }
 *    run(workDir, input, limits)         -> { exitCode, signal, stdout, timedOut,
 *                                                  outputExceeded, memoryExceeded, timeMs }
 * 
 * The only difference is that g++ and the user's program run inside a throwaway
 * Docker container (image "judge-cpp") instead of directly on this machine. 
 */

const crypto = require("crypto");
const { runProcess } = require("./processRunner");

const IMAGE = "judge-cpp";
const CONTAINER_DIR = "/sandbox";

const COMPILE_TIMEOUT_MS = 30000;
const COMPILE_MEMORY_MB = 1024;
const MAX_COMPILER_MESSAGE = 4000;

const DEFAULT_MEMORY_MB = 256;
const STARTUP_GRACE_MS = 1500; // extra wall-clock time allowed for docker to start the container
const TIME_MARKER = "__JUDGE_TIME_MS__=";


/**
 * Runs inside the container. It measures only the user's program, not docker startup.
 * The program's own stderr is discarded so the marker is the only thing we read from it.
 */
const RUN_SCRIPT =
    'start=$(date +%s%N); ./main 2>/dev/null; code=$?; end=$(date +%s%N); ' +
    `echo "${TIME_MARKER}$(( (end - start) / 1000000 ))" >&2; exit $code`;


// A unique name per container, so we can kill exactly this one later
function newContainerName() {
    return `judge-${crypto.randomBytes(8).toString("hex")}`;
}

// --mount instead of -v, because a Windows path contains a colon that -v can misread
function mountArg(workDir, readOnly) {
    return `type=bind,source=${workDir},target=${CONTAINER_DIR}${readOnly ? ",readonly" : ""}`;
}

/**
 * Killing the "docker" command does not stop the container, so we kill it by name.
 * Errors are ignored: the container may already be gone.
 */
async function killContainer(name) {
    try {
        await runProcess({
            command: "docker",
            args: ["kill", name],
            timeoutMs: 10000,
            maxOutputBytes: 64 * 1024
        });
    } catch (err) {
        // nothing useful to do
    }
}

// Exit code 125 is what the docker command itself returns when it fails
function throwIfDockerFailed(result) {
    if (result.exitCode === 125 && !result.timedOut && !result.outputExceeded) {
        throw new Error(`Docker failed: ${result.stderr.trim() || "no details"}`);
    }
}

async function compile(workDir) {
    const name = newContainerName();

    const result = await runProcess({
        command: "docker",
        args: [
            "run", "--rm", "--name", name,
            "--network", "none",
            "--memory", `${COMPILE_MEMORY_MB}m`, "--memory-swap", `${COMPILE_MEMORY_MB}m`,
            "--cpus", "1", "--pids-limit", "128",
            "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
            "--mount", mountArg(workDir, false),
            "-w", CONTAINER_DIR,
            IMAGE,
            "g++", "-std=c++17", "-O2", "main.cpp", "-o", "main"
        ],
        timeoutMs: COMPILE_TIMEOUT_MS,
        maxOutputBytes: 1024 * 1024
    });

    if (result.timedOut) {
        await killContainer(name);
        return { ok: false, message: "Compilation took too long" };
    }
    throwIfDockerFailed(result);

    if (result.exitCode !== 0) {
        // paths are already relative (main.cpp:3:5: ...), so no cleaning is needed here
        return { ok: false, message: result.stderr.trim().slice(0, MAX_COMPILER_MESSAGE) };
    }
    return { ok: true, message: "" };
}

async function run(workDir, input, { timeLimitMs, maxOutputBytes, memoryLimitMb: memoryLimitMB = DEFAULT_MEMORY_MB }) {
    const name = newContainerName();

    const result = await runProcess({
        command: "docker",
        args: [
            "run", "--rm", "-i", "--name", name,
            "--network", "none",
            "--memory", `${memoryLimitMB}m`, "--memory-swap", `${memoryLimitMB}m`,
            "--cpus", "1", "--pids-limit", "64",
            "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
            "--read-only",
            "--mount", mountArg(workDir, true),
            "-w", CONTAINER_DIR,
            IMAGE,
            "sh", "-c", RUN_SCRIPT
        ],
        input,
        timeoutMs: timeLimitMs + STARTUP_GRACE_MS,
        maxOutputBytes
    });

    // If we had to kill the docker command, the container is probably still running
    const weKilledIt = result.timedOut || result.outputExceeded;
    if (weKilledIt) await killContainer(name);

    // Read the time measured inside the container (missing if the program was killed)
    const match = result.stderr.match(new RegExp(`${TIME_MARKER}(\\d+)\\s*$`));
    const measuredMs = match ? Number(match[1]) : null;

    if (measuredMs === null) throwIfDockerFailed(result);

    // Time Limit Exceeded if our safety timer fired, or the program finished but was too slow
    const timedOut = result.timedOut || (measuredMs !== null && measuredMs > timeLimitMs);

    // Exit code 137 = killed by signal 9. If it was not us, the memory limit did it.
    const memoryExceeded = !timedOut && !result.outputExceeded && result.exitCode === 137;

    return {
        exitCode: result.exitCode,
        signal: result.signal,
        stdout: result.stdout,
        timedOut,
        outputExceeded: result.outputExceeded,
        memoryExceeded,
        timeMs: measuredMs ?? result.timeMs
    };
}

module.exports = { compile, run };

