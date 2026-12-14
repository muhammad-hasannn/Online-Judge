// Usage: node scripts/e2e.js <problemCode>
// Needs the server and the worker running, and a "sum of two numbers" problem in the database.
const BASE_URL = process.env.BASE_URL || "http://localhost:5000";
const PROBLEM_CODE = (process.argv[2] || "AB101").toUpperCase();

// 1. One C++ program per verdict we want to provoke
const PROGRAMS = {
    accepted: `#include <iostream>
int main() { long long a, b; std::cin >> a >> b; std::cout << a + b << "\\n"; }`,

    wrongAnswer: `#include <iostream>
int main() { long long a, b; std::cin >> a >> b; std::cout << a - b << "\\n"; }`,

    compileError: `#include <iostream>
int main() { std::cout << "hi" }`,

    timeLimit: `int main() { volatile long long x = 0; while (true) x++; }`,

    runtimeError: `#include <vector>
int main() { std::vector<int> v; return v.at(5); }`,

    outputFlood: `#include <iostream>
int main() { while (true) std::cout << "spam spam spam spam\\n"; }`
};

// 2. The verdict each program should get
const CASES = [
    { name: "correct solution", code: PROGRAMS.accepted, expect: "Accepted" },
    { name: "wrong output", code: PROGRAMS.wrongAnswer, expect: "Wrong Answer" },
    { name: "missing semicolon", code: PROGRAMS.compileError, expect: "Compilation Error" },
    { name: "infinite loop", code: PROGRAMS.timeLimit, expect: "Time Limit Exceeded" },
    { name: "uncaught exception", code: PROGRAMS.runtimeError, expect: "Runtime Error" },
    { name: "endless output", code: PROGRAMS.outputFlood, expect: "Runtime Error" }
];

let failures = 0;

function report(ok, label, detail = "") {
    if (!ok) failures++;
    console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? "  (" + detail + ")" : ""}`);
}

async function api(method, path, body) {
    const res = await fetch(BASE_URL + path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body)
    });
    const data = await res.json().catch(() => null);
    return { status: res.status, data };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 3. Poll like the frontend will, until the worker finishes or 60 seconds pass
async function waitForResult(id) {
    for (let i = 0; i < 120; i++) {
        const { data } = await api("GET", `/api/submissions/${id}`);
        const status = data.submission.status;
        if (status === "completed" || status === "error") return data.submission;
        await sleep(500);
    }
    throw new Error(`Submission ${id} never finished`);
}

async function main() {
    console.log(`Testing ${BASE_URL} with problem ${PROBLEM_CODE}\n`);

    // 4. Send every program at once. This also tests that the worker takes them one by one.
    const created = [];
    for (const c of CASES) {
        const res = await api("POST", "/api/submissions", {
            problemCode: PROBLEM_CODE,
            sourceCode: c.code
        });
        const ok = res.status === 201 && res.data.submission.status === "pending";
        report(ok, `create: ${c.name}`, `HTTP ${res.status}`);
        created.push(ok ? res.data.submission.id : null);
    }

    // 5. Wait for each result and compare with the expected verdict
    console.log("\nWaiting for the worker...\n");
    for (let i = 0; i < CASES.length; i++) {
        if (!created[i]) continue;
        const sub = await waitForResult(created[i]);
        report(
            sub.verdict === CASES[i].expect,
            `judge: ${CASES[i].name}`,
            `got ${sub.verdict ?? sub.status}, expected ${CASES[i].expect}, ` +
            `tests ${sub.testsPassed}/${sub.totalTests}, ${sub.runtimeMs} ms`
        );
        if (sub.message) console.log(`        message: ${sub.message.split("\n")[0]}`);
        if ("sourceCode" in sub) report(false, "source code must never be returned");
    }

    // 6. Input validation and error responses
    console.log("\nChecking API errors...\n");
    let res = await api("POST", "/api/submissions", { problemCode: "ZZ999", sourceCode: "int main(){}" });
    report(res.status === 404, "unknown problem gives 404", `HTTP ${res.status}`);

    res = await api("POST", "/api/submissions", { problemCode: PROBLEM_CODE, sourceCode: "   " });
    report(res.status === 400, "empty source gives 400", `HTTP ${res.status}`);

    res = await api("POST", "/api/submissions", { problemCode: PROBLEM_CODE, sourceCode: "x", language: "python" });
    report(res.status === 400, "unsupported language gives 400", `HTTP ${res.status}`);

    res = await api("GET", "/api/submissions/not-a-real-id");
    report(res.status === 404, "malformed id gives 404", `HTTP ${res.status}`);

    res = await api("GET", "/api/submissions/aaaaaaaaaaaaaaaaaaaaaaaa");
    report(res.status === 404, "well-formed but missing id gives 404", `HTTP ${res.status}`);

    // 7. The global list
    res = await api("GET", `/api/submissions?limit=3&problemCode=${PROBLEM_CODE}`);
    const list = res.data && res.data.submissions;
    report(res.status === 200 && list.length === 3, "list respects limit", `HTTP ${res.status}`);
    report(list.every((s) => s.problemCode === PROBLEM_CODE), "list respects problemCode filter");
    report(list.every((s) => !("sourceCode" in s) && !("message" in s)), "list hides source code and message");

    res = await api("GET", "/api/submissions?page=0");
    report(res.status === 400, "page=0 gives 400", `HTTP ${res.status}`);

    console.log(failures === 0 ? "\nAll checks passed." : `\n${failures} check(s) failed.`);
    process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
    console.error("Test run crashed:", err.message);
    process.exit(1);
});