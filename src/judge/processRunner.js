const { spawn } = require("child_process");

const MAX_STDERR_BYTES = 64 * 1024;

// 1. Runs one program and reports what happened. It never decides a verdict;
//    it only gathers facts: exit code, output, time, and whether we had to kill it.
//    Uses async spawn, so Node stays free while the program runs.
function runProcess({ command, args = [], cwd, input = "", timeoutMs, maxOutputBytes }) {
    return new Promise((resolve, reject) => {
        const startedAt = process.hrtime.bigint();
        const child = spawn(command, args, { cwd, windowsHide: true });

        let stdout = "";
        let stderr = "";
        let stdoutBytes = 0;
        let timedOut = false;
        let outputExceeded = false;

        // 2. Time limit: kill the program when the timer fires
        const timer = setTimeout(() => {
            timedOut = true;
            child.kill("SIGKILL");
        }, timeoutMs);

        // 3. Output limit: stop collecting and kill the program if it prints too much
        child.stdout.setEncoding("utf8");
        child.stdout.on("data", (chunk) => {
            if (outputExceeded) return;
            stdoutBytes += Buffer.byteLength(chunk);
            if (stdoutBytes > maxOutputBytes) {
                outputExceeded = true;
                child.kill("SIGKILL");
                return;
            }
            stdout += chunk;
        });

        child.stderr.setEncoding("utf8");
        child.stderr.on("data", (chunk) => {
            if (stderr.length < MAX_STDERR_BYTES) stderr += chunk;
        });

        // 4. The program may exit without reading all its input; ignore that write error
        child.stdin.on("error", () => {});
        child.stdin.end(input);

        // 5. "error" means the command itself could not start (e.g. g++ not installed)
        child.on("error", (err) => {
            clearTimeout(timer);
            reject(err);
        });

        // 6. "close" fires after the process ended AND all its output was read
        child.on("close", (exitCode, signal) => {
            clearTimeout(timer);
            const timeMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
            resolve({ exitCode, signal, stdout, stderr, timedOut, outputExceeded, timeMs });
        });
    });
}

module.exports = { runProcess };

