/**
 * verdicts.js holds the list of verdict names in one place, so no other file hard-codes strings like "Wrong Answer"
 */

// One place for verdict names... so the judge, the worker and the API never disagree.
const VERDICTS = Object.freeze({
    ACCEPTED: "Accepted",
    WRONG_ANSWER: "Wrong Answer",
    TIME_LIMIT_EXCEEDED: "Time Limit Exceeded",
    MEMORY_LIMIT_EXCEEDED: "Memory Limit Exceeded", // produced by dockerSandbox (exit code 137 without our timeout)
    RUNTIME_ERROR: "Runtime Error",
    COMPILATION_ERROR: "Compilation Error"
});

module.exports = VERDICTS;

