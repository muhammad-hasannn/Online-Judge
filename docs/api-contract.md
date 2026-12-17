# Online Judge: API Contract

| | |
|---|---|
| **Contract version** | 1.0.0 |
| **Last updated** | 17 December 2026 |
| **Backend owner** | Muhammad Hasan |
| **Audience** | Frontend developer (no backend knowledge needed) |
| **Matches code at** | `Online-Judge-main` (Express 5, MongoDB, C++17 judge) |

This document is the single source of truth for how the frontend talks to the backend. Everything here was written from the actual backend code, so it describes what the server really does, not what we hope it does. Where the server has a quirk, the quirk is written down (section 11) so you are never surprised.

If something is not in this document, assume the backend does **not** support it.

The companion file `frontend-integration-guide.md` explains how to *use* this contract in the UI (pages, loading states, polling, admin flow). The file `api.js` is a ready-made client that implements this contract.

---

## Table of contents

1. [What the product does](#1-what-the-product-does)
2. [Global conventions](#2-global-conventions)
3. [Endpoint summary](#3-endpoint-summary)
4. [Data types](#4-data-types)
5. [Errors](#5-errors)
6. [Endpoints: Announcements](#6-announcements)
7. [Endpoints: Problems](#7-problems)
8. [Endpoints: Submissions](#8-submissions)
9. [Endpoints: Admin auth](#9-admin-auth)
10. [Submission lifecycle and verdicts](#10-submission-lifecycle-and-verdicts)
11. [Limits, quirks and things that do not exist](#11-limits-quirks-and-things-that-do-not-exist)
12. [Test file format (admin upload)](#12-test-file-format-admin-upload)
13. [Changelog](#13-changelog)

---

## 1. What the product does

An online judge: people read programming problems, submit **C++17** solutions, and get a verdict (Accepted, Wrong Answer, and so on).

Roles:

- **Visitor (everyone).** There are **no user accounts**. Anyone can browse problems, read announcements, submit code and look at submissions. Nobody logs in to do this.
- **Admin (one person).** The only login in the system. The admin can add problems (with test files). There is no registration, no password reset, no second admin.

Judging is **asynchronous**. Submitting code returns immediately with a `pending` submission. A separate worker process judges it a moment later. The frontend must **poll** `GET /api/submissions/:id` until the result appears (section 10).

---

## 2. Global conventions

### 2.1 Base URL

| Environment | Base URL |
|---|---|
| Local development | `http://localhost:5000` |
| Production | to be decided by the backend owner |

All endpoints start with `/api`. Keep the base URL in one place (an environment variable such as `VITE_API_BASE_URL`), never hard-code it in components.

There is no version prefix (`/api/v1`). Breaking changes will be announced in the changelog (section 13).

### 2.2 Data format

- Requests and responses are **JSON** (`Content-Type: application/json`), with **one exception**: creating a problem uses `multipart/form-data` (section 7.3).
- All JSON is UTF-8.
- JSON field names are **camelCase**.
- Every successful response is a JSON **object** (never a bare array or string), with a named key such as `problems` or `submission`.
- Responses to `POST` requests that create something use **201**; everything else that succeeds uses **200**. No endpoint returns 204.

### 2.3 Identifiers

| Thing | Identifier | Format | Example |
|---|---|---|---|
| Problem | `code` | exactly 2 uppercase letters + 3 digits, regex `^[A-Z]{2}[0-9]{3}$` | `AB101` |
| Submission | `id` | 24 lowercase hex characters (MongoDB ObjectId) | `675f0c1e2b7a4d3f9a1c8e22` |
| Announcement | `id` | 24 hex characters | `675f0a9e2b7a4d3f9a1c8e10` |

Problems are always addressed by `code` in URLs. Problems have **no `id`** in any response. Do not look for one.

Case handling for problem codes (important, it differs per endpoint):

| Where | Behaviour |
|---|---|
| `POST /api/problems` (admin creates) | Must already be uppercase. `ab101` is **rejected** with 400. |
| `GET /api/problems/:code` | Case-insensitive. `ab101` finds `AB101`. |
| `POST /api/submissions` body `problemCode` | Trimmed and uppercased by the server. |
| `GET /api/submissions?problemCode=` | Trimmed and uppercased by the server. |

Recommended: the frontend always uppercases and trims the code before sending and before displaying.

### 2.4 Dates and times

All timestamps are **ISO 8601 strings in UTC**, for example `"2026-12-11T09:20:31.482Z"`. Convert to the user's local time in the UI (`new Date(value)`). The server never sends relative times such as "8 hours ago"; compute those on the client.

### 2.5 Numbers and units

| Field | Unit |
|---|---|
| `timeLimitMs` | milliseconds (integer-like number, e.g. `1000`) |
| `memoryLimitMB` | megabytes (e.g. `256`) |
| `runtimeMs` | milliseconds |

To show "1.0 second" in the UI, divide `timeLimitMs` by 1000. The API never sends seconds.

### 2.6 Text content

All free text (problem `statement`, `inputFormat`, `outputFormat`, `constraints`, sample input/output, compiler `message`) is **plain text**, not Markdown and not HTML.

- Render it as text (React does this by default). **Never** use `dangerouslySetInnerHTML` with it.
- To preserve line breaks use CSS `white-space: pre-wrap` for statements and `<pre>` for samples and compiler output.
- Math is written plainly (for example `1 <= n <= 2 * 10^5`). There is no LaTeX.

### 2.7 Authentication

Only admin endpoints need authentication, using a **Bearer token**:

```
Authorization: Bearer <token>
```

- Obtain the token with `POST /api/admin/login` (section 9.1).
- Tokens are valid for **12 hours** from login. There is no refresh and no sliding expiry: after 12 hours the admin must log in again.
- Cookies are **not** used. CORS is configured without credentials. Do not set `credentials: "include"`.
- Public endpoints ignore the header. Sending it to them is harmless.

### 2.8 CORS

The browser may only call the API from allowed origins. The allowed list comes from the backend's `FRONTEND_ORIGIN` setting (default `http://localhost:5173`, which is Vite's default dev port). If you run the frontend on another origin or port, tell the backend owner so it can be added; otherwise the browser will block every request with a CORS error that looks like a network failure.

Allowed methods are the Express/`cors` defaults (`GET, HEAD, PUT, PATCH, POST, DELETE`). Preflight (`OPTIONS`) requests are handled automatically.

### 2.9 Caching

The server sets no `Cache-Control` headers. Express adds `ETag` headers, so browsers may revalidate. For polling endpoints use `fetch(url, { cache: "no-store" })` so you always see fresh data (the supplied `api.js` does this).

### 2.10 Rate limiting

There is **none** at the moment. Please be polite: poll once per second (section 10.3), not in a tight loop.

### 2.11 Request size limits

| Limit | Value | Failure |
|---|---|---|
| JSON request body | 5 MB | 413 `Request body is too large` |
| Source code | 65,536 characters (64 KB) | 400 validation error on `sourceCode` |
| Uploaded `.txt` test file | 2 MB each | 413 `Uploaded file is too large (max 2 MB per file)` |
| Multipart text field | 1 MB each | 400 `Upload error: Field value too long` |

---

## 3. Endpoint summary

| # | Method | Path | Auth | Purpose |
|---|---|---|---|---|
| 1 | GET | `/api/announcements` | public | Home page posts, newest first, paginated |
| 2 | GET | `/api/problems` | public | Problemset table (all problems, oldest first) |
| 3 | GET | `/api/problems/:code` | public | One problem with its **sample** tests |
| 4 | POST | `/api/problems` | **admin** | Create a problem + test files (multipart) |
| 5 | POST | `/api/submissions` | public | Submit code; returns a `pending` submission |
| 6 | GET | `/api/submissions/:id` | public | One submission (poll this for the verdict) |
| 7 | GET | `/api/submissions` | public | Global submissions list, paginated, filterable by problem |
| 8 | POST | `/api/admin/login` | public | Exchange username + password for a token |
| 9 | POST | `/api/admin/logout` | **admin** | Invalidate the current token |
| 10 | GET | `/api/admin/me` | **admin** | "Is my token still valid?" |

There are **no** endpoints for: registering users, editing or deleting problems, deleting submissions, rejudging, leaderboards, fetching source code, or a health check. See section 11.

---

## 4. Data types

Types are written in TypeScript notation for precision. You do not have to use TypeScript; the shapes are the same in plain JavaScript.

### 4.1 Enumerations

```ts
type Language = "cpp17";   // the only supported value

type SubmissionStatus =
  | "pending"      // saved, waiting for the judge
  | "running"      // the judge is working on it right now
  | "completed"    // judging finished; `verdict` is set
  | "error";       // OUR judge failed; `verdict` is null (not the user's fault)

type Verdict =
  | "Accepted"
  | "Wrong Answer"
  | "Time Limit Exceeded"
  | "Memory Limit Exceeded"
  | "Runtime Error"
  | "Compilation Error";
```

Verdict strings are exact, case-sensitive, and contain spaces. Compare against these strings; do not invent abbreviations in the data layer (abbreviations like `AC` / `WA` are fine for display only).

### 4.2 Pagination

```ts
interface Pagination {
  page: number;        // current page, starts at 1
  limit: number;       // page size actually used (after clamping)
  total: number;       // total matching items across all pages
  totalPages: number;  // Math.ceil(total / limit); 0 when total is 0
}
```

Requesting a page beyond `totalPages` is **not** an error: you get an empty array with the same `pagination` object.

### 4.3 Problem types

```ts
// Used by GET /api/problems (list rows)
interface ProblemSummary {
  code: string;            // "AB101"
  title: string;
  topic: string;           // "Basics", "Binary Search" ...
  timeLimitMs: number;
  memoryLimitMB: number;
  createdAt: string;       // ISO 8601 UTC
}

// Used by GET /api/problems/:code
interface ProblemDetail {
  code: string;
  title: string;
  topic: string;
  statement: string;       // plain text, may contain line breaks
  inputFormat: string;     // plain text
  outputFormat: string;    // plain text
  constraints: string;     // plain text; "" when the admin left it empty
  timeLimitMs: number;
  memoryLimitMB: number;
  createdAt: string;
  updatedAt: string;
  samples: Sample[];       // always exactly 2 items
}

interface Sample {
  input: string;           // ends with exactly one "\n"
  output: string;          // ends with exactly one "\n"
}
```

Facts about problems:

- `samples` always contains **exactly 2** items, in order. Hidden tests are never sent (section 11.4).
- Sample `input` / `output` strings end with one trailing newline (`"2 3\n"`). Show them as-is inside `<pre>`; when implementing a Copy button, copy the string exactly as given.
- `createdAt` is the "added" date shown in the problemset table.
- The "Problem Created" response (section 7.3) returns a `Problem` that has all `ProblemDetail` fields **except `samples`**.

### 4.4 Submission types

```ts
// Used by POST /api/submissions and GET /api/submissions/:id
interface Submission {
  id: string;
  problemCode: string;
  language: Language;
  status: SubmissionStatus;
  verdict: Verdict | null;
  failedTest: number | null;    // 1-based index of first failing test; null if none
  testsPassed: number | null;   // null until judged
  totalTests: number | null;    // null until judged
  runtimeMs: number | null;     // slowest single test that ran; null until judged
  message: string;              // "" or compiler output / short note (max 4000 chars)
  createdAt: string;
  updatedAt: string;
}

// Used by GET /api/submissions (list rows). Same as Submission but WITHOUT
// `message` and `updatedAt`.
interface SubmissionListItem {
  id: string;
  problemCode: string;
  language: Language;
  status: SubmissionStatus;
  verdict: Verdict | null;
  failedTest: number | null;
  testsPassed: number | null;
  totalTests: number | null;
  runtimeMs: number | null;
  createdAt: string;
}
```

`sourceCode` is **never** present in any response, anywhere. Not on create, not on get, not in lists. If the UI wants to show the user "your code" later, the frontend must keep its own copy (guide, section on submissions).

The exact values of the result fields in every state are in the table in section 10.2.

### 4.5 Announcement type

```ts
interface Announcement {
  id: string;
  type: "problems_added";       // the only type today; more may be added later
  title: string;                // "1 Problem Added", "5 Problems Added"
  createdAt: string;
  problems: AnnouncementProblem[];
}

interface AnnouncementProblem {
  code: string;
  title: string;
  topic: string;
}
```

Facts about announcements:

- They are created **automatically by the backend** when the admin creates a problem. There is no endpoint to write one by hand.
- Each admin "create problem" action currently creates one announcement with exactly one problem (`"1 Problem Added"`). The type allows many problems per post, so render `problems` as a list and never assume length 1. Also tolerate an **empty** `problems` array (it can happen if a referenced problem was removed from the database by hand).
- There is **no** greeting text, intro sentence, "by admin" line or per-problem description in the data. The frontend builds any such wording itself from `title`, `createdAt` and `problems`.
- Problems inside an announcement have no `id`.

### 4.6 Admin types

```ts
interface LoginResponse {
  token: string;        // 64 hex characters. Shown ONCE; cannot be recovered
  expiresAt: string;    // ISO 8601 UTC, 12 hours after login
}

interface MeResponse {
  role: "admin";
  expiresAt: string;
}
```

---

## 5. Errors

### 5.1 Error body

Every failed request returns a JSON object with an `error` key:

```ts
interface ErrorResponse {
  error: {
    message: string;                          // ALWAYS present, human readable, safe to show to the user
    code?: string;                            // ONLY on login/auth errors (see 5.3)
    details?: { field: string; message: string }[];  // ONLY on validation errors
  };
}
```

Rules for the frontend:

1. **Always branch on the HTTP status code first.** It is the reliable signal.
2. `error.message` is always a string and is written for humans. It is fine to show it directly in the UI.
3. **Do not parse or compare `message` text in logic.** Wording may change. Use status code, and `error.code` where it exists.
4. `error.code` exists **only** on the three auth errors in section 5.3. Do not expect it elsewhere.
5. `error.details` exists only on validation errors (section 5.4). Use it to put a message next to the right form field via `field`.
6. If the response body is not valid JSON (for example a proxy error page, or the server is down), treat it as a generic network/server failure. The supplied `api.js` handles this.

### 5.2 Status code reference

| Status | When it happens | Example `message` |
|---|---|---|
| 400 | Bad input: validation, bad query, bad upload, invalid JSON | `Validation failed`, `Problem code is required` |
| 401 | Missing, wrong or expired admin token; wrong login | `Admin login required.`, `Invalid or expired token.`, `Invalid username or password.` |
| 404 | Problem or submission not found, **or unknown route** | `Problem not found`, `Submission not found`, `Route not found: GET /api/x` |
| 409 | Duplicate problem code | `Problem AB101 already exists` |
| 413 | Body or file too large | `Request body is too large`, `Uploaded file is too large (max 2 MB per file)` |
| 500 | Unexpected server failure | `Internal server error` |

Not used: 403 (there is a single admin role, so an authenticated admin is never "forbidden"), 405 (an unsupported method on a known path returns **404 Route not found**), 429 (no rate limiting yet).

### 5.3 Auth errors (the only errors with `error.code`)

| Status | `error.code` | `error.message` | Meaning | UI action |
|---|---|---|---|---|
| 400 | `VALIDATION_ERROR` | `Username and password are required.` | Login body missing or fields not non-empty strings | Show message on the login form |
| 401 | `INVALID_CREDENTIALS` | `Invalid username or password.` | Wrong login (same message for either field) | Show message on the login form |
| 401 | `UNAUTHORIZED` | `Admin login required.` | No `Authorization: Bearer` header | Redirect to login |
| 401 | `UNAUTHORIZED` | `Invalid or expired token.` | Token unknown, logged out, or older than 12 hours | Delete saved token, redirect to login |

Example:

```json
{ "error": { "code": "INVALID_CREDENTIALS", "message": "Invalid username or password." } }
```

**Rule:** on **any** 401 from an admin endpoint, delete the stored token and send the admin to the login page.

### 5.4 Validation errors (400 with `details`)

Returned when text fields fail schema validation (create problem, create submission). `details` has one entry per failed field. `field` is the JSON/form field name.

```json
{
  "error": {
    "message": "Validation failed",
    "details": [
      { "field": "title", "message": "Title is required" },
      { "field": "timeLimitMs", "message": "Time limit must be at least 100 ms" }
    ]
  }
}
```

`details[].message` is human readable and can be shown next to the field. The set of field names that can appear: `title`, `topic`, `statement`, `inputFormat`, `outputFormat`, `constraints`, `timeLimitMs`, `memoryLimitMB`, `sourceCode`.

Most other 400 errors have **no** `details`; just a `message`.

### 5.5 Full catalogue of error messages by endpoint

Use this to know every failure you can get.

**`POST /api/admin/login`**: 400 `VALIDATION_ERROR`; 401 `INVALID_CREDENTIALS`; 400 `Request body is not valid JSON`; 413.

**`POST /api/admin/logout`, `GET /api/admin/me`**: 401 `UNAUTHORIZED` (two messages above).

**`GET /api/announcements`**: 400 `'page' must be a positive whole number`; 400 `'limit' must be a positive whole number`.

**`GET /api/problems`**: none (only 500).

**`GET /api/problems/:code`**: 404 `Problem not found` (covers both a malformed code and a code that does not exist); 500 if the problem's test folder is missing on the server.

**`POST /api/problems`**: 401 (auth); 400 `Problem code must be two uppercase letters followed by three digits (e.g. AB101)`; 400 `Both 'inputs' and 'outputs' .txt files are required`; 400 `'inputs' must be a .txt file` (same for `'outputs'`); 400 `Test N in 'inputs' is empty` (same for `'outputs'`, with an extra hint about a trailing `#####` line); 400 `'inputs' has X tests but 'outputs' has Y. The counts must match`; 400 `At least 3 tests are required (2 samples + 1 hidden), got N`; 400 `Validation failed` with `details`; 409 `Problem AB101 already exists`; 400 `Upload error: ...`; 413 file too large.

**`POST /api/submissions`**: 400 `Problem code is required`; 400 `Source code is required and cannot be empty`; 400 `Unsupported language. Supported: cpp17`; 400 `Validation failed` (source over 64 KB); 404 `Problem not found`; 400 `Request body is not valid JSON`; 413.

**`GET /api/submissions/:id`**: 404 `Submission not found` (also for a malformed id).

**`GET /api/submissions`**: 400 `'page' must be a whole number of 1 or more`; 400 `'limit' must be a whole number of 1 or more`; 400 `'problemCode' must be a single non-empty value`.

**Any endpoint**: 404 `Route not found: <METHOD> <path>`; 500 `Internal server error`.

---

## 6. Announcements

### 6.1 `GET /api/announcements`

Public. Home page posts, **newest first**.

**Query parameters**

| Name | Type | Default | Rules |
|---|---|---|---|
| `page` | integer | `1` | Whole number >= 1. Anything else is a 400. |
| `limit` | integer | `5` | Whole number >= 1. Values above **20** are silently reduced to 20 (the response's `pagination.limit` tells you what was actually used). Non-numbers are a 400. |

**Success: 200**

```json
{
  "announcements": [
    {
      "id": "675f0a9e2b7a4d3f9a1c8e10",
      "type": "problems_added",
      "title": "1 Problem Added",
      "createdAt": "2026-12-11T18:10:04.221Z",
      "problems": [
        { "code": "AB106", "title": "Shortest Path in Unweighted Graph", "topic": "BFS & Graphs" }
      ]
    }
  ],
  "pagination": { "page": 1, "limit": 5, "total": 2, "totalPages": 1 }
}
```

**Errors:** 400 (bad `page` or `limit`), 500.

Notes:

- Newest first is guaranteed and stable: two posts with the same timestamp keep a fixed order, so pages never repeat or skip a post.
- `totalPages` drives the page-number buttons at the bottom of the home page.
- Each `problems[].code` can be used to link to the problem page (`/problems/AB106` in your router).

---

## 7. Problems

### 7.1 `GET /api/problems`

Public. The problemset table. Returns **all** problems at once, **oldest first** (the order they were added). There is no pagination, filtering or searching on the server. Search in the UI by filtering this list on the client (code, title, topic).

**Query parameters:** none (anything you send is ignored).

**Success: 200**

```json
{
  "problems": [
    {
      "code": "AB101",
      "title": "Sum of Two Numbers",
      "topic": "Basics & I/O",
      "timeLimitMs": 1000,
      "memoryLimitMB": 256,
      "createdAt": "2026-12-10T10:15:02.114Z"
    },
    {
      "code": "AB102",
      "title": "Maximum Subarray Sum",
      "topic": "Arrays & Kadane",
      "timeLimitMs": 1000,
      "memoryLimitMB": 256,
      "createdAt": "2026-12-10T11:30:47.903Z"
    }
  ]
}
```

An empty database returns `{ "problems": [] }` (status 200). Show an empty state, not an error.

**Errors:** 500 only.

### 7.2 `GET /api/problems/:code`

Public. One problem with the full statement and its two sample tests.

**Path parameter:** `code`, case-insensitive (`ab101` works).

**Success: 200**

```json
{
  "problem": {
    "code": "AB101",
    "title": "Sum of Two Numbers",
    "topic": "Basics & I/O",
    "statement": "Given two integers a and b, compute and print their sum a + b.",
    "inputFormat": "The only line of input contains two space-separated integers a and b (-10^9 <= a, b <= 10^9).",
    "outputFormat": "Print a single integer, the sum of a and b.",
    "constraints": "Use 64-bit integers if needed.",
    "timeLimitMs": 1000,
    "memoryLimitMB": 256,
    "createdAt": "2026-12-10T10:15:02.114Z",
    "updatedAt": "2026-12-10T10:15:02.114Z",
    "samples": [
      { "input": "2 3\n", "output": "5\n" },
      { "input": "10 -4\n", "output": "6\n" }
    ]
  }
}
```

**Errors**

| Status | Message | Cause |
|---|---|---|
| 404 | `Problem not found` | Code does not match the format, or no such problem. The two cases are deliberately indistinguishable. |
| 500 | `Internal server error` | Server-side data problem (for example the sample files are missing). Show a generic error with a retry button. |

### 7.3 `POST /api/problems` (admin)

Creates a problem **and** its test files in one request, and automatically posts a "1 Problem Added" announcement on the home page.

**Auth:** `Authorization: Bearer <token>` required.

**Content type:** `multipart/form-data`. Build the body with `FormData`.

> **Do not set the `Content-Type` header yourself.** Let the browser set it. A manually written `multipart/form-data` header is missing the required `boundary` and the upload will fail. Only set `Authorization`.

**Form fields**

| Field | Kind | Required | Rules |
|---|---|---|---|
| `code` | text | yes | Exactly `^[A-Z]{2}[0-9]{3}$`. Uppercase only; lowercase is rejected, not corrected. Must be unique. |
| `title` | text | yes | Max 150 characters. Trimmed by the server. |
| `topic` | text | yes | Max 80 characters. Trimmed. |
| `statement` | text | yes | Plain text. |
| `inputFormat` | text | yes | Plain text. |
| `outputFormat` | text | yes | Plain text. |
| `constraints` | text | no | Plain text. Defaults to `""`. |
| `timeLimitMs` | text (number) | no | Number from **100 to 10000**. Default **1000**. |
| `memoryLimitMB` | text (number) | no | Number from **16 to 1024**. Default **256**. |
| `inputs` | file | yes | `.txt` file, max 2 MB. All test inputs (format in section 12). |
| `outputs` | file | yes | `.txt` file, max 2 MB. Matching expected outputs, same order. |

Other rules:

- Numbers are sent as strings in multipart. That is expected; the server converts them. A non-numeric value gives a 400 validation error on that field.
- An **empty string** for an optional field is treated as "not provided" and the default is used. An empty string for a required field fails validation as "is required".
- Only the field names above are accepted for files. Any other file field name, or more than one file in a field, gives `400 Upload error: Unexpected field`.
- The file name must end in `.txt` (case-insensitive).
- Test count: the two files must contain the **same number of tests**, and at least **3** (2 samples + 1 hidden). The first two tests become the public samples; the rest are hidden.

**Order of checks** (so you know which error wins if several things are wrong): auth, file type/size, `code` format, both files present, test file parsing and pairing, text field validation, duplicate code. Because of this order, a request with broken text fields but valid files returns the `details` list, while a request with a bad code returns only the code message.

**Success: 201**

```json
{
  "problem": {
    "code": "AB101",
    "title": "Sum of Two Numbers",
    "topic": "Basics & I/O",
    "statement": "Given two integers a and b, compute and print their sum a + b.",
    "inputFormat": "Two space-separated integers.",
    "outputFormat": "One integer.",
    "constraints": "",
    "timeLimitMs": 1000,
    "memoryLimitMB": 256,
    "createdAt": "2026-12-10T10:15:02.114Z",
    "updatedAt": "2026-12-10T10:15:02.114Z"
  },
  "tests": { "total": 4, "samples": 2, "hidden": 2 },
  "announcement": { "id": "675f0a9e2b7a4d3f9a1c8e10", "title": "1 Problem Added" }
}
```

The returned `problem` has **no `samples` field**. Fetch `GET /api/problems/:code` if you need them.

**Errors:** 400 (see catalogue in 5.5), 401, 409, 413, 500.

The operation is all-or-nothing on the server: if anything fails, nothing is left half-created, so the admin can safely fix the input and resubmit.

**curl example**

```bash
curl -X POST http://localhost:5000/api/problems \
  -H "Authorization: Bearer <token>" \
  -F code=AB101 -F title="Sum of Two Numbers" -F topic="Basics" \
  -F statement="Print a + b." -F inputFormat="Two integers" -F outputFormat="One integer" \
  -F timeLimitMs=1000 -F memoryLimitMB=256 \
  -F inputs=@inputs.txt -F outputs=@outputs.txt
```

---

## 8. Submissions

### 8.1 `POST /api/submissions`

Public. Saves the code and returns immediately. Judging happens afterwards in the background.

**Content type:** `application/json`

**Request body**

| Field | Type | Required | Rules |
|---|---|---|---|
| `problemCode` | string | yes | Non-empty. Trimmed and uppercased by the server. Must be an existing problem. |
| `sourceCode` | string | yes | Non-empty (not just whitespace). At most 65,536 characters. |
| `language` | string | no | If sent, must be `"cpp17"`. Defaults to `"cpp17"`. |

```json
{
  "problemCode": "AB101",
  "language": "cpp17",
  "sourceCode": "#include <iostream>\nint main() { long long a, b; std::cin >> a >> b; std::cout << a + b << \"\\n\"; }"
}
```

**Success: 201** (the submission is `pending` and nothing is judged yet)

```json
{
  "submission": {
    "id": "675f1c3a2b7a4d3f9a1c8e55",
    "problemCode": "AB101",
    "language": "cpp17",
    "status": "pending",
    "verdict": null,
    "failedTest": null,
    "testsPassed": null,
    "totalTests": null,
    "runtimeMs": null,
    "message": "",
    "createdAt": "2026-12-12T08:01:12.340Z",
    "updatedAt": "2026-12-12T08:01:12.340Z"
  }
}
```

Save `submission.id`: it is the only handle you will ever have for this submission. Start polling (section 10.3) with it.

**Errors**

| Status | Message | Cause |
|---|---|---|
| 400 | `Problem code is required` | Missing, empty or non-string `problemCode` |
| 400 | `Source code is required and cannot be empty` | Missing, non-string or whitespace-only `sourceCode` |
| 400 | `Unsupported language. Supported: cpp17` | `language` sent with another value |
| 400 | `Validation failed` + `details: [{field: "sourceCode", message: "Source code cannot exceed 64 KB"}]` | Too long |
| 404 | `Problem not found` | No problem with that code |
| 400 | `Request body is not valid JSON` | Malformed JSON |
| 413 | `Request body is too large` | Body over 5 MB |

Validate on the client first (non-empty, <= 65,536 characters, code format) to avoid needless round trips, but still handle the server errors.

### 8.2 `GET /api/submissions/:id`

Public. One submission. **This is the polling endpoint.**

**Path parameter:** `id`, 24 hex characters.

**Success: 200**

```json
{
  "submission": {
    "id": "675f1c3a2b7a4d3f9a1c8e55",
    "problemCode": "AB101",
    "language": "cpp17",
    "status": "completed",
    "verdict": "Wrong Answer",
    "failedTest": 3,
    "testsPassed": 2,
    "totalTests": 4,
    "runtimeMs": 14,
    "message": "",
    "createdAt": "2026-12-12T08:01:12.340Z",
    "updatedAt": "2026-12-12T08:01:14.002Z"
  }
}
```

**Errors:** 404 `Submission not found` (unknown id **or** malformed id; both look the same), 500.

### 8.3 `GET /api/submissions`

Public. The global submissions list (everyone's submissions, there are no per-user lists), **newest first**.

**Query parameters**

| Name | Type | Default | Rules |
|---|---|---|---|
| `page` | integer | `1` | Digits only, >= 1. Anything else (including `1.5`, `-1`, `abc`, an empty value) is a 400. |
| `limit` | integer | `20` | Digits only, >= 1. Values above **50** are silently reduced to 50. |
| `problemCode` | string | none | Filters to one problem. Trimmed and uppercased. Must be a single non-empty value (repeating the parameter gives a 400). **Not validated for existence**: an unknown code just returns an empty list. |

**Success: 200**

```json
{
  "submissions": [
    {
      "id": "675f1c3a2b7a4d3f9a1c8e55",
      "problemCode": "AB101",
      "language": "cpp17",
      "status": "completed",
      "verdict": "Accepted",
      "failedTest": null,
      "testsPassed": 4,
      "totalTests": 4,
      "runtimeMs": 15,
      "createdAt": "2026-12-12T08:01:12.340Z"
    }
  ],
  "pagination": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 }
}
```

List rows deliberately omit `message` and `updatedAt` to keep the response small. To show a compiler error, open the single submission with `GET /api/submissions/:id`.

Rows in the list can be in any status, including `pending` and `running`. The list is **not** live: re-fetch it to see changes (it does not need to be polled as aggressively as a single submission).

**Errors:** 400 (bad `page`, `limit` or `problemCode`), 500.

---

## 9. Admin auth

There is exactly one admin account, whose username and password are configured on the server. The backend only provides the API; the "Admin link, login page, dashboard" experience is built by the frontend. Hiding the dashboard in the UI is for convenience only; real protection is the server rejecting requests without a valid token.

### 9.1 `POST /api/admin/login`

Public.

**Request body (JSON)**

```json
{ "username": "admin", "password": "the-password" }
```

Both must be non-empty strings.

**Success: 200**

```json
{
  "token": "9f2c1b0e7a5d4c3b2a1908f7e6d5c4b3a291807f6e5d4c3b2a1908f7e6d5c4b3",
  "expiresAt": "2026-12-12T20:05:41.000Z"
}
```

The raw `token` is shown **once** and cannot be recovered later. Store it (the guide recommends `sessionStorage`) and send it as `Authorization: Bearer <token>` on every admin request. Use `expiresAt` to know when to proactively send the admin back to login.

**Errors:** 400 `VALIDATION_ERROR`, 401 `INVALID_CREDENTIALS` (section 5.3), plus the generic 400 invalid JSON and 413.

### 9.2 `POST /api/admin/logout`

**Auth:** admin. **Body:** none.

**Success: 200**

```json
{ "message": "Logged out." }
```

The token stops working immediately. Always delete the saved token on the client afterwards. If this call itself returns 401, the token was already invalid; delete it anyway and go to login.

### 9.3 `GET /api/admin/me`

**Auth:** admin. Used when the app loads to check whether a saved token is still valid.

**Success: 200**

```json
{ "role": "admin", "expiresAt": "2026-12-12T20:05:41.000Z" }
```

**Errors:** 401 `UNAUTHORIZED` (`Admin login required.` or `Invalid or expired token.`).

---

## 10. Submission lifecycle and verdicts

### 10.1 State machine

```
POST /api/submissions
        |
        v
    pending  ----------->  running  ----------->  completed   (verdict is set)
        ^                     |  \
        |                     |   \---------->  error         (verdict stays null)
        +---------------------+
   (only if the judge restarts mid-judging: running goes back to pending)
```

- `status` answers: **where is the process?** (`pending`, `running`, `completed`, `error`).
- `verdict` answers: **is the code correct?**
- **Terminal states** (stop polling): `completed` and `error`. `pending` and `running` are non-terminal.
- `status: "error"` means **our judge failed** (for example Docker was down). It is never the user's fault, has `verdict: null`, and the `message` is always `"Internal judge error. Please try again later."`. Show it as a neutral "Judge error, please try again", not as a failed solution.
- A `running` submission can go back to `pending` if the judge process was restarted. Treat a status moving "backwards" as normal; keep polling.

### 10.2 Field values in every state

| State | `verdict` | `failedTest` | `testsPassed` | `totalTests` | `runtimeMs` | `message` |
|---|---|---|---|---|---|---|
| `pending` | `null` | `null` | `null` | `null` | `null` | `""` |
| `running` | `null` | `null` | `null` | `null` | `null` | `""` |
| `completed`, **Accepted** | `"Accepted"` | `null` | N (= total) | N | slowest test, ms | `""` |
| `completed`, **Wrong Answer** | `"Wrong Answer"` | test number k | k - 1 | N | slowest so far | `""` |
| `completed`, **Time Limit Exceeded** | `"Time Limit Exceeded"` | k | k - 1 | N | about the time limit | `""` |
| `completed`, **Memory Limit Exceeded** | `"Memory Limit Exceeded"` | k | k - 1 | N | slowest so far | `""` |
| `completed`, **Runtime Error** | `"Runtime Error"` | k | k - 1 | N | slowest so far | `"Program crashed or returned a non-zero exit code"` or `"Program printed too much output"` |
| `completed`, **Compilation Error** | `"Compilation Error"` | `null` | `0` | `0` | `0` | compiler output (max 4000 chars), or `"Compilation took too long"` |
| `error` | `null` | `null` | `null` | `null` | `null` | `"Internal judge error. Please try again later."` |

Meaning of the numbers:

- `failedTest` is **1-based** and counts the two public samples first, then the hidden tests. With 2 samples, `failedTest: 3` means "the first hidden test". The user is told the number but **never** the hidden input or expected output.
- `testsPassed` is how many tests passed **before** the first failure. The judge stops at the first failure, so later tests are not run and not counted as passed.
- `totalTests` is the number of tests the problem has (it is `0` for a compilation error because no tests were loaded).
- `runtimeMs` is the slowest **single test that was run**, measured for the user's program only. It is never a sum.
- `message` for Compilation Error is the compiler's raw text, with paths like `main.cpp:3:5: error: ...`. Show it in a `<pre>` block. It may be long.

### 10.3 Polling rules (the frontend must follow these)

1. After `POST /api/submissions` succeeds, take `submission.id` and call `GET /api/submissions/:id`.
2. Repeat **every 1000 ms** (1 second) while `status` is `pending` or `running`.
3. **Stop** when `status` is `completed` or `error`.
4. Use `cache: "no-store"` on these requests.
5. If a poll fails with a **network error or 5xx**, do not give up immediately. Retry on the next tick, and give up with a visible error after about 5 consecutive failures.
6. A **404** while polling means the id is wrong; stop and show an error.
7. Stop polling when the user leaves the page (clear the timer on unmount) so no background requests pile up.
8. Put a ceiling on total polling time (suggested **2 minutes**). The judge processes submissions **one at a time**, so when many people submit, yours may wait in `pending`. After the ceiling, stop the loop, keep the submission id, and show "Still waiting in the queue, check again later" with a manual refresh button.

Timing: each test runs in its own container (a few hundred milliseconds of start-up each), so even on an empty queue a verdict takes a few seconds, and longer for problems with many tests.

---

## 11. Limits, quirks and things that do not exist

### 11.1 Limits that apply to users

| Thing | Limit |
|---|---|
| Language | C++17 only (compiled with `g++ -std=c++17 -O2`) |
| Source size | 65,536 characters |
| Program output | 4 MB per test (more is a Runtime Error) |
| Compile time | 30 seconds (else Compilation Error `Compilation took too long`) |
| Run time / memory | Per problem: `timeLimitMs` and `memoryLimitMB` on the problem |
| Network inside the program | None |

### 11.2 Output comparison

Output is compared **exactly**, after ignoring differences in line endings (`\r\n` vs `\n`), trailing spaces at the end of each line, and blank lines at the end of the output. Spaces **inside** a line and the order of lines matter. There is no special checker, so problems with several valid answers are not supported. Worth saying in the UI: "output must match exactly".

### 11.3 Behaviours that can surprise you

1. **Unknown routes and unsupported methods both return `404 Route not found`.** There is no 405.
2. **Two error shapes.** Auth errors carry `error.code`; all other errors do not (section 5). Code defensively: read `error.message` always, `error.code` if present.
3. **Problem list has no pagination.** It returns every problem.
4. **Submissions are global and anonymous.** There is no "my submissions" endpoint and no author field. If you want a "my submissions" view, keep the ids of submissions this browser created (for example in `localStorage`) and fetch each with `GET /api/submissions/:id`.
5. **Source code is never returned.** Not even to the person who submitted it. Keep a local copy if the UI needs it.
6. **A `404` for a problem can mean "malformed code" or "not found".** Treat both as "not found".
7. **A submission for a problem can be listed even if the problem later disappears.** Handle a `problemCode` in a list that has no matching problem in your cached problem list (just show the code).
8. **`limit` over the maximum is clamped, not rejected.** Always read `pagination.limit` from the response instead of assuming your requested value.
9. **`GET /api/problems/:code` can return 500** if a problem's test files are missing on the server. Show an error state with retry.
10. **An empty `message` is the empty string, never `null`.** Result numbers (`failedTest`, `testsPassed`, `totalTests`, `runtimeMs`) **are** `null` until judged.
11. **Time and memory limits shown to users** come from the problem record. (Backend owner note: enforcement of the per-problem memory limit inside the judge is being fixed; display the field as-is regardless.)

### 11.4 Security guarantees

- Hidden test inputs and expected outputs are **never** returned by any endpoint. Only the first two tests (the samples) are public.
- Source code is never returned by any endpoint.
- Admin tokens are stored on the server only as a hash.
- The frontend must never contain the admin username or password.

### 11.5 Endpoints that do NOT exist (do not build UI that needs them)

Register / user login, "my submissions", edit problem, delete problem, delete or rejudge submission, fetch source code, leaderboard, contests, search endpoint, per-test results, WebSocket / live updates (use polling), health check, file download.

---

## 12. Test file format (admin upload)

The admin uploads two `.txt` files. **One file holds all tests.** A line containing only `#####` separates one test from the next.

`inputs.txt`:

```
2 3
#####
10 -4
#####
1000000000 1000000000
#####
-5 -7
```

`outputs.txt` (same number of tests, same order):

```
5
#####
6
#####
2000000000
#####
-12
```

Rules:

- The first **2** tests become the public samples; every test after that is hidden.
- Minimum **3** tests in total.
- Do **not** put a `#####` line at the very end of the file. It creates an empty last test and the upload is rejected (the error message hints at this).
- Both files must have the **same number of tests**.
- Blank lines at the start and end of each test are trimmed. Blank lines in the middle are kept.
- Windows line endings (`\r\n`) and a leading BOM are handled automatically.
- Every test is stored ending with exactly one newline.
- The separator line is matched after trimming spaces, so `  #####  ` also works. A line like `#####x` does not.
- An empty test (nothing between two separators) is rejected.

The admin UI should show this format as help text next to the file pickers.

---

## 13. Changelog

| Version | Date | Change |
|---|---|---|
| 1.0.0 | 17 Dec 2026 | First complete contract: announcements, problems, submissions, admin auth |

**Change policy.** Adding new fields to responses is **not** considered breaking: the frontend must ignore fields it does not know. Removing or renaming fields, changing types or status codes **is** breaking and will be listed here before it ships.