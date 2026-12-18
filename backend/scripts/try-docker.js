/**
 * a small test script that sends a file through the real judgeSubmission with the Docker sandbox
 */

const fs = require("fs/promises");
const { judgeSubmission } = require("../src/judge/judge");
const dockerSandbox = require("../src/judge/dockerSandbox");

async function main() {
    const [file, problemCode, limitArg] = process.argv.slice(2);
    if (!file || !problemCode) {
        console.log("Usage: node scripts/try-docker.js <file.cpp> <PROBLEM_CODE> [timeLimitMs]");
        process.exit(1);
    }

    const code = await fs.readFile(file, "utf8");
    const startedAt = Date.now();

    const result = await judgeSubmission(
        { code, problemCode, timeLimitMs: Number(limitArg) || 1000 },
        dockerSandbox
    );

    console.log(result);
    console.log(`Total wall time: ${Date.now() - startedAt} ms`);
}

main().catch((err) => {
    console.error("Judge infrastructure error:", err.message);
    process.exit(1);
});


