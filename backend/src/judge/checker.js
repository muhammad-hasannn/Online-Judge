/**
 * checker.js compares the program's output with the expected output after normalising line endings and trailing
 * whitespace.
 */

/**
 * Makes two outputs comparable: \r\n -> \n, trailing spaces on each line removed,
 * blank lines at the end removed. Spaces inside a line still matter.
 */
function normalizeOutput(text) {
    return text
        .replace(/\r\n?/g, "\n")
        .split("\n")
        .map((line) => line.trimEnd())
        .join("\n")
        .replace(/\n+$/, "");
}

function compareOutput(actual, expected) {
    return normalizeOutput(actual) === normalizeOutput(expected);
}

module.exports = { normalizeOutput, compareOutput };

