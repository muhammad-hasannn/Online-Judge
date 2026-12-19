/**
 * api.js: Online Judge API client (implements api-contract.md v1.0.0)
 *
 * Drop this file into the frontend (for example src/lib/api.js).
 * No dependencies. Works in any modern browser (uses fetch, FormData, AbortController).
 *
 * Every function returns the parsed JSON object described in the contract,
 * or throws an ApiError. See frontend-integration-guide.md section 8.
 */

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const BASE_URL = (
    (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.VITE_API_BASE_URL) ||
    "http://localhost:5000"
).replace(/\/+$/, "");

const TOKEN_KEY = "oj_admin_token";
const EXPIRES_KEY = "oj_admin_expires_at";

// Polling defaults (contract section 10.3)
const POLL_INTERVAL_MS = 1000;
const POLL_TIMEOUT_MS = 2 * 60 * 1000;
const POLL_MAX_CONSECUTIVE_FAILURES = 5;

// Client-side limits (mirror the server, contract sections 2.11 and 7.3)
export const LIMITS = Object.freeze({
    sourceCodeChars: 65536,
    testFileBytes: 2 * 1024 * 1024,
    timeLimitMs: { min: 100, max: 10000, default: 1000 },
    memoryLimitMB: { min: 16, max: 1024, default: 256 },
    titleChars: 150,
    topicChars: 80,
    announcementTextChars: 1000,   // contract 1.1.0
    announcementMaxProblems: 10,   // contract 1.1.0
});

export const PROBLEM_CODE_PATTERN = /^[A-Z]{2}[0-9]{3}$/;


// ---------------------------------------------------------------------------
// Error type
// ---------------------------------------------------------------------------

/**
 * One error class for every failure.
 *
 *   status  HTTP status, or 0 when there was no HTTP response at all
 *   kind    "http" | "network" | "timeout" | "aborted" | "invalid-response"
 *   code    error.code from the server (auth errors only), else null
 *   details error.details array ([{ field, message }]) when present, else []
 *   message human readable, always set, safe to show to the user
 */
export class ApiError extends Error {
    constructor({ message, status = 0, kind = "http", code = null, details = [] }) {
        super(message);
        this.name = "ApiError";
        this.status = status;
        this.kind = kind;
        this.code = code;
        this.details = details;
    }
}


// ---------------------------------------------------------------------------
// Admin token storage (sessionStorage: cleared when the tab closes)
// ---------------------------------------------------------------------------

function safeStorage() {
    try {
        return window.sessionStorage;
    } catch {
        return null; // storage can be unavailable (private mode, blocked)
    }
}

export function getToken() {
    const store = safeStorage();
    return store ? store.getItem(TOKEN_KEY) : null;
}

function saveToken(token, expiresAt) {
    const store = safeStorage();
    if (!store) return;
    store.setItem(TOKEN_KEY, token);
    store.setItem(EXPIRES_KEY, expiresAt);
}

export function clearToken() {
    const store = safeStorage();
    if (!store) return;
    store.removeItem(TOKEN_KEY);
    store.removeItem(EXPIRES_KEY);
}

/** True when a token is saved and its saved expiry has not passed. The server is still the authority. */
export function isLoggedIn() {
    const store = safeStorage();
    if (!store || !store.getItem(TOKEN_KEY)) return false;
    const expiresAt = store.getItem(EXPIRES_KEY);
    return !expiresAt || new Date(expiresAt).getTime() > Date.now();
}


// ---------------------------------------------------------------------------
// Core request helper
// ---------------------------------------------------------------------------

/**
 * @param {string} path               e.g. "/api/problems"
 * @param {object} [options]
 * @param {string} [options.method]   default "GET"
 * @param {object} [options.json]     body sent as JSON
 * @param {FormData} [options.formData] body sent as multipart (Content-Type is left to the browser)
 * @param {boolean} [options.admin]   attach the Bearer token; on 401 the token is cleared
 * @param {boolean} [options.noStore] bypass the HTTP cache (used for polling)
 * @param {AbortSignal} [options.signal]
 */
async function request(path, { method = "GET", json, formData, admin = false, noStore = false, signal } = {}) {
    const headers = { Accept: "application/json" };
    let body;

    if (json !== undefined) {
        headers["Content-Type"] = "application/json";
        body = JSON.stringify(json);
    } else if (formData !== undefined) {
        // IMPORTANT: do NOT set Content-Type here. The browser adds the multipart boundary.
        body = formData;
    }

    if (admin) {
        const token = getToken();
        if (token) headers.Authorization = `Bearer ${token}`;
    }

    let response;
    try {
        response = await fetch(BASE_URL + path, {
            method,
            headers,
            body,
            signal,
            cache: noStore ? "no-store" : "default",
        });
    } catch (err) {
        if (err && err.name === "AbortError") {
            throw new ApiError({ message: "Request cancelled.", kind: "aborted" });
        }
        // Server down, no internet, or blocked by CORS: the browser gives no further detail
        throw new ApiError({
            message: "Cannot reach the server. Check your connection and try again.",
            kind: "network",
        });
    }

    // Parse JSON (every real API response is JSON; anything else is a proxy/infrastructure page)
    let data = null;
    try {
        data = await response.json();
    } catch {
        data = null;
    }

    if (response.ok) {
        if (data === null || typeof data !== "object") {
            throw new ApiError({
                message: "The server sent an unexpected response.",
                status: response.status,
                kind: "invalid-response",
            });
        }
        return data;
    }

    // Failure: expected shape is { error: { message, code?, details? } }
    const err = data && data.error ? data.error : null;
    if (admin && response.status === 401) clearToken();

    throw new ApiError({
        message: (err && typeof err.message === "string" && err.message) || `Request failed (${response.status}).`,
        status: response.status,
        kind: "http",
        code: (err && err.code) || null,
        details: Array.isArray(err && err.details) ? err.details : [],
    });
}

/** Builds "?a=1&b=2" from an object, skipping undefined/null/empty values. */
function toQuery(params) {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params || {})) {
        if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
    }
    const text = search.toString();
    return text ? `?${text}` : "";
}


// ---------------------------------------------------------------------------
// Announcements
// ---------------------------------------------------------------------------

/** GET /api/announcements -> { announcements, pagination }   (limit is capped at 20 by the server) */
export function listAnnouncements({ page = 1, limit = 5, signal } = {}) {
    return request(`/api/announcements${toQuery({ page, limit })}`, { signal });
}


// ---------------------------------------------------------------------------
// Problems
// ---------------------------------------------------------------------------

/** GET /api/problems -> { problems }   (all problems, oldest first) */
export function listProblems({ signal } = {}) {
    return request("/api/problems", { signal });
}

/** GET /api/problems/:code -> { problem }   (includes the 2 sample tests) */
export function getProblem(code, { signal } = {}) {
    return request(`/api/problems/${encodeURIComponent(String(code).trim())}`, { signal });
}

/**
 * POST /api/problems (admin) -> { problem, tests, announcement }
 *
 * @param {object} fields  { code, title, topic, statement, inputFormat, outputFormat,
 *                           constraints?, timeLimitMs?, memoryLimitMB? }
 * @param {File} inputsFile   .txt file with all test inputs
 * @param {File} outputsFile  .txt file with all expected outputs
 */
export function createProblem(fields, inputsFile, outputsFile, { signal, withAnnouncement = true } = {}) {
    const form = new FormData();
    const names = [
        "code", "title", "topic", "statement", "inputFormat", "outputFormat",
        "constraints", "timeLimitMs", "memoryLimitMB",
    ];
    for (const name of names) {
        const value = fields[name];
        if (value !== undefined && value !== null && String(value) !== "") {
            form.append(name, String(value));
        }
    }
    // Contract 1.1.0: "false" skips the automatic "1 Problem Added" post, so the caller can
    // publish one announcement for the whole batch with createAnnouncement().
    if (withAnnouncement === false) form.append("createAnnouncement", "false");
    form.append("inputs", inputsFile);
    form.append("outputs", outputsFile);

    return request("/api/problems", { method: "POST", formData: form, admin: true, signal });
}

/**
 * POST /api/announcements (admin) -> { announcement }   (contract 1.1.0)
 * One announcement for a batch of problems that already exist.
 *
 * @param {{ problemCodes: string[], text?: string }} body  1 to 10 codes; text is optional plain text (max 1000 chars)
 */
export function createAnnouncement({ problemCodes, text }, { signal } = {}) {
    const json = {
        problemCodes: (problemCodes || []).map((c) => String(c).trim().toUpperCase()),
    };
    if (text !== undefined && String(text).trim() !== "") json.text = String(text).trim();
    return request("/api/announcements", { method: "POST", json, admin: true, signal });
}

/**
 * Client-side pre-check for the admin form. Returns an object of { fieldName: message }.
 * An empty object means "looks fine". The server still validates everything.
 */
export function validateProblemForm(fields, inputsFile, outputsFile) {
    const errors = {};
    const code = String(fields.code || "").trim();

    if (!PROBLEM_CODE_PATTERN.test(code)) {
        errors.code = "Use two uppercase letters followed by three digits (for example AB101).";
    }
    for (const name of ["title", "topic", "statement", "inputFormat", "outputFormat"]) {
        if (!String(fields[name] || "").trim()) errors[name] = "This field is required.";
    }
    if (String(fields.title || "").length > LIMITS.titleChars) errors.title = `Max ${LIMITS.titleChars} characters.`;
    if (String(fields.topic || "").length > LIMITS.topicChars) errors.topic = `Max ${LIMITS.topicChars} characters.`;

    const t = fields.timeLimitMs;
    if (t !== undefined && t !== "" && !(Number(t) >= LIMITS.timeLimitMs.min && Number(t) <= LIMITS.timeLimitMs.max)) {
        errors.timeLimitMs = `Time limit must be between ${LIMITS.timeLimitMs.min} and ${LIMITS.timeLimitMs.max} ms.`;
    }
    const m = fields.memoryLimitMB;
    if (m !== undefined && m !== "" && !(Number(m) >= LIMITS.memoryLimitMB.min && Number(m) <= LIMITS.memoryLimitMB.max)) {
        errors.memoryLimitMB = `Memory limit must be between ${LIMITS.memoryLimitMB.min} and ${LIMITS.memoryLimitMB.max} MB.`;
    }

    for (const [key, file] of [["inputs", inputsFile], ["outputs", outputsFile]]) {
        if (!file) errors[key] = "Please choose a .txt file.";
        else if (!file.name.toLowerCase().endsWith(".txt")) errors[key] = "File must be a .txt file.";
        else if (file.size > LIMITS.testFileBytes) errors[key] = "File is larger than 2 MB.";
    }
    return errors;
}


// ---------------------------------------------------------------------------
// Submissions
// ---------------------------------------------------------------------------

/**
 * POST /api/submissions -> { submission }   (status "pending"; judging happens later)
 * `language` can be omitted (defaults to "cpp17").
 */
export function createSubmission({ problemCode, sourceCode, language }, { signal } = {}) {
    const json = {
        problemCode: String(problemCode || "").trim().toUpperCase(),
        sourceCode,
    };
    if (language !== undefined) json.language = language;
    return request("/api/submissions", { method: "POST", json, signal });
}

/** GET /api/submissions/:id -> { submission } */
export function getSubmission(id, { signal, noStore = true } = {}) {
    return request(`/api/submissions/${encodeURIComponent(String(id).trim())}`, { signal, noStore });
}

/**
 * GET /api/submissions -> { submissions, pagination }   (global list, newest first; limit capped at 50)
 * List rows have no `message` and no `updatedAt`.
 */
export function listSubmissions({ page = 1, limit = 20, problemCode, signal } = {}) {
    const code = problemCode ? String(problemCode).trim().toUpperCase() : undefined;
    return request(`/api/submissions${toQuery({ page, limit, problemCode: code })}`, { signal, noStore: true });
}

export const isTerminalStatus = (status) => status === "completed" || status === "error";

/**
 * Polls GET /api/submissions/:id until the status is "completed" or "error".
 * Implements contract section 10.3.
 *
 * @param {string} id
 * @param {object} [options]
 * @param {(submission:object)=>void} [options.onUpdate]  called after every successful poll
 * @param {AbortSignal} [options.signal]                  abort to stop (reject kind "aborted")
 * @param {number} [options.intervalMs=1000]
 * @param {number} [options.timeoutMs=120000]
 * @returns {Promise<object>} the final submission
 *
 * Rejects with ApiError:
 *   kind "aborted"  the signal was aborted (ignore this one on unmount)
 *   kind "timeout"  still pending/running after timeoutMs (show a "still in the queue" message)
 *   kind "http"     404 (wrong id) or other HTTP error
 *   kind "network"  too many consecutive failures
 */
export async function pollSubmission(id, {
    onUpdate,
    signal,
    intervalMs = POLL_INTERVAL_MS,
    timeoutMs = POLL_TIMEOUT_MS,
} = {}) {
    const startedAt = Date.now();
    let failures = 0;

    for (;;) {
        if (signal && signal.aborted) {
            throw new ApiError({ message: "Polling cancelled.", kind: "aborted" });
        }

        try {
            const { submission } = await getSubmission(id, { signal });
            failures = 0;
            if (onUpdate) onUpdate(submission);
            if (isTerminalStatus(submission.status)) return submission;
        } catch (err) {
            if (!(err instanceof ApiError)) throw err;
            if (err.kind === "aborted") throw err;
            if (err.kind === "http" && err.status >= 400 && err.status < 500) throw err; // 404 etc: retrying cannot help
            failures += 1; // network error or 5xx: try again next tick
            if (failures >= POLL_MAX_CONSECUTIVE_FAILURES) throw err;
        }

        if (Date.now() - startedAt >= timeoutMs) {
            throw new ApiError({
                message: "Still waiting in the judge queue. Please check again in a moment.",
                kind: "timeout",
            });
        }
        await sleep(intervalMs, signal);
    }
}

function sleep(ms, signal) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            if (signal) signal.removeEventListener("abort", onAbort);
            resolve();
        }, ms);
        function onAbort() {
            clearTimeout(timer);
            reject(new ApiError({ message: "Polling cancelled.", kind: "aborted" }));
        }
        if (signal) {
            if (signal.aborted) return onAbort();
            signal.addEventListener("abort", onAbort, { once: true });
        }
    });
}


// ---------------------------------------------------------------------------
// Admin auth
// ---------------------------------------------------------------------------

/** POST /api/admin/login -> { token, expiresAt }. Saves the token for you. */
export async function login({ username, password }, { signal } = {}) {
    const data = await request("/api/admin/login", { method: "POST", json: { username, password }, signal });
    saveToken(data.token, data.expiresAt);
    return data;
}

/** POST /api/admin/logout. Always clears the local token, even if the call fails. */
export async function logout({ signal } = {}) {
    try {
        return await request("/api/admin/logout", { method: "POST", admin: true, signal });
    } finally {
        clearToken();
    }
}

/** GET /api/admin/me -> { role: "admin", expiresAt }. Throws ApiError (401) when the token is no longer valid. */
export function getMe({ signal } = {}) {
    return request("/api/admin/me", { admin: true, signal });
}


// ---------------------------------------------------------------------------
// Display helpers
// ---------------------------------------------------------------------------

/** tone: "ok" | "bad" | "warn" | "neutral". Map tone to your CSS classes. */
export const VERDICT_INFO = Object.freeze({
    "Accepted":              { label: "Accepted",              short: "AC",  tone: "ok" },
    "Wrong Answer":          { label: "Wrong Answer",          short: "WA",  tone: "bad" },
    "Runtime Error":         { label: "Runtime Error",         short: "RE",  tone: "bad" },
    "Compilation Error":     { label: "Compilation Error",     short: "CE",  tone: "bad" },
    "Time Limit Exceeded":   { label: "Time Limit Exceeded",   short: "TLE", tone: "warn" },
    "Memory Limit Exceeded": { label: "Memory Limit Exceeded", short: "MLE", tone: "warn" },
});

/**
 * What to show for any submission in any state (guide section 3.1).
 * Returns { label, short, tone, inProgress }.
 */
export function getVerdictInfo(submission) {
    switch (submission.status) {
        case "pending":
            return { label: "In queue...", short: "...", tone: "neutral", inProgress: true };
        case "running":
            return { label: "Running...", short: "...", tone: "neutral", inProgress: true };
        case "error":
            return { label: "Judge error, please try again", short: "ERR", tone: "warn", inProgress: false };
        case "completed": {
            const info = VERDICT_INFO[submission.verdict];
            return { ...(info || { label: String(submission.verdict), short: "?", tone: "neutral" }), inProgress: false };
        }
        default:
            return { label: String(submission.status), short: "?", tone: "neutral", inProgress: false };
    }
}

/** "1000" -> "1 s", 1500 -> "1.5 s" */
export function formatTimeLimit(timeLimitMs) {
    const seconds = timeLimitMs / 1000;
    return `${Number.isInteger(seconds) ? seconds : seconds.toFixed(1)} s`;
}

/** Shows a dash for null/undefined result numbers (they are null until judged). */
export function formatRuntime(runtimeMs) {
    return runtimeMs === null || runtimeMs === undefined ? "-" : `${runtimeMs} ms`;
}