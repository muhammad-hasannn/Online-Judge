/**
 * It is a manual test tool: you give it a .cpp file and a problem code, and it judges that file with localSandbox
 * and prints the result.
 */

/**
 * Usage: node src/scripts/try-local-judge.js <file.cpp> <problemCode> [timeLimitMs]
 * Example: node src/judge/try-local-judge.js solutions/sum.cpp AB101 1000
 */const fs = require("fs/promises");
const { judgeSubmission } = require("../src/judge/judge");
const localSandbox = require("../src/judge/localSandbox");

async function main() {
    const [file, problemCode, limit] = process.argv.slice(2);
    if (!file || !problemCode) {
        console.log("Usage: node src/judge/try-local-judge.js <file.cpp> <problemCode> [timeLimitMs]");
        process.exit(1);
    }

    const code = await fs.readFile(file, "utf8");
    const result = await judgeSubmission({
        code,
        problemCode: problemCode.toUpperCase(),
        timeLimitMs: Number(limit) || 1000
    },
    localSandbox
);
    console.log(result);
}

main().catch((err) => {
    console.error("Judge crashed:", err);
    process.exit(1);
});

