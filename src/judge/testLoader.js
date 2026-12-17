/**
 * testLoader.js reads the test files from src/testcases/<CODE>/. Samples come first, then hidden tests, in
 * numeric order.
 */

const fs = require("fs/promises");
const path = require("path");

const TESTCASES_DIR = path.join(__dirname, "..", "testcases");

async function readKind(code, kind) {
    const inputDir = path.join(TESTCASES_DIR, code, kind, "input");
    const outputDir = path.join(TESTCASES_DIR, code, kind, "output");

    let files;
    try {
        files = await fs.readdir(inputDir);
    } catch (err) {
        if (err.code === "ENOENT") return [];
        throw err;
    }

    // sort numerically so 10.txt comes after 2.txt
    files = files.filter((f) => /^\d+\.txt$/.test(f)).sort((a, b) => parseInt(a) - parseInt(b));

    const tests = [];
    for (const file of files) {
        tests.push({
            kind,
            input: await fs.readFile(path.join(inputDir, file), "utf8"),
            expected: await fs.readFile(path.join(outputDir, file), "utf8")
        });
    }
    return tests;
}

/**
 * Every test for a problem: samples first, then hidden. Only the judge uses this;
 * no API endpoint may return what it reads.
 */
async function loadTests(code) {
    const tests = [...(await readKind(code, "sample")), ...(await readKind(code, "hidden"))];
    if (tests.length === 0) {
        throw new Error(`No test cases found for problem ${code}`);
    }
    return tests;
}

module.exports = { loadTests };

