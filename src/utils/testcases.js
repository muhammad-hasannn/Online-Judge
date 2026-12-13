const fs = require("fs/promises");
const path = require("path");
const crypto = require("crypto");
const ApiError = require("./ApiError");

// 1. Layout on disk: src/testcases/<code>/{sample,hidden}/{input,output}/N.txt
const TESTCASES_DIR = path.join(__dirname, "..", "testcases");
const SEPARATOR = "#####"; // a line containing only this splits one test from the next
const SAMPLE_COUNT = 2;    // tests 1-2 are samples, test 3 onward are hidden
const MIN_TESTS = 3;

// 2. Turns one uploaded .txt file into a list of test strings.
//    `label` ("inputs" or "outputs") is only used in error messages.
function parseTests(buffer, label) {
    // 3. Drop the BOM (Windows Notepad adds one) and normalise \r\n to \n
    const text = buffer.toString("utf8").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");

    // 4. Walk line by line; a whole-line "#####" closes the current test
    const chunks = [];
    let current = [];
    for (const line of text.split("\n")) {
        if (line.trim() === SEPARATOR) {
            chunks.push(current);
            current = [];
        } else {
            current.push(line);
        }
    }
    chunks.push(current);

    // 5. Strip blank lines around each test, reject empty ones, end each test with one "\n"
    return chunks.map((lines, i) => {
        const body = lines.join("\n").replace(/^\n+|\n+$/g, "");
        if (body.trim() === "") {
            const hint = i === chunks.length - 1 && chunks.length > 1
                ? " (is there a '#####' line at the very end of the file?)"
                : "";
            throw new ApiError(400, `Test ${i + 1} in '${label}' is empty${hint}`);
        }
        return body + "\n";
    });
}

// 6. Checks the two lists belong together and there are enough tests
function validateTestPair(inputs, outputs) {
    if (inputs.length !== outputs.length) {
        throw new ApiError(
            400,
            `'inputs' has ${inputs.length} tests but 'outputs' has ${outputs.length}. The counts must match`
        );
    }
    if (inputs.length < MIN_TESTS) {
        throw new ApiError(
            400,
            `At least ${MIN_TESTS} tests are required (${SAMPLE_COUNT} samples + 1 hidden), got ${inputs.length}`
        );
    }
}

// 7. All-or-nothing on disk: build the whole folder under a temporary name,
//    then rename it into place. A crash halfway never leaves a half-written <code> folder.
async function writeTestcaseFolder(code, inputs, outputs) {
    const finalDir = path.join(TESTCASES_DIR, code);
    const tmpDir = path.join(TESTCASES_DIR, `.tmp-${code}-${crypto.randomBytes(4).toString("hex")}`);

    try {
        for (let i = 0; i < inputs.length; i++) {
            const isSample = i < SAMPLE_COUNT;
            const kind = isSample ? "sample" : "hidden";
            const number = isSample ? i + 1 : i - SAMPLE_COUNT + 1; // hidden restarts at 1

            const pairs = [["input", inputs[i]], ["output", outputs[i]]];
            for (const [type, content] of pairs) {
                const dir = path.join(tmpDir, kind, type);
                await fs.mkdir(dir, { recursive: true });
                await fs.writeFile(path.join(dir, `${number}.txt`), content);
            }
        }

        // 8. An old folder here means leftovers (the caller already checked the database
        //    has no such problem), e.g. the empty placeholder files. Replace it.
        await fs.rm(finalDir, { recursive: true, force: true });
        await fs.rename(tmpDir, finalDir);
    } catch (err) {
        await fs.rm(tmpDir, { recursive: true, force: true });
        throw err;
    }
}

async function removeTestcaseFolder(code) {
    await fs.rm(path.join(TESTCASES_DIR, code), { recursive: true, force: true });
}

// 9. Reads ONLY the sample folder. Nothing in here ever touches hidden/.
async function readSamples(code) {
    const inputDir = path.join(TESTCASES_DIR, code, "sample", "input");
    const outputDir = path.join(TESTCASES_DIR, code, "sample", "output");

    const files = (await fs.readdir(inputDir))
        .filter((name) => /^\d+\.txt$/.test(name))
        .sort((a, b) => parseInt(a) - parseInt(b));

    const samples = [];
    for (const file of files) {
        samples.push({
            input: await fs.readFile(path.join(inputDir, file), "utf8"),
            output: await fs.readFile(path.join(outputDir, file), "utf8")
        });
    }
    return samples;
}

module.exports = {
    SAMPLE_COUNT,
    parseTests,
    validateTestPair,
    writeTestcaseFolder,
    removeTestcaseFolder,
    readSamples
};

