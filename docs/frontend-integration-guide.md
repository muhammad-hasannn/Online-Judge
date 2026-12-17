# Online Judge: Frontend Integration Guide

| | |
|---|---|
| **For** | Frontend developer |
| **Read together with** | `api-contract.md` (exact request/response shapes) |
| **Ready-made code** | `api.js` (API client, token storage, polling helper) |
| **Last updated** | 17 December 2026 |

The API contract says **what the server accepts and returns**. This guide says **how the UI should use it**: which page calls what, what states each page needs, and the rules that keep the app correct. If this guide and the contract ever disagree, the contract wins.

You do not need to know anything about the backend internals. Everything you need is in these two documents and `api.js`.

---

## 1. Setup

### 1.1 Environment variable

Keep the API address in one place:

```
# .env (Vite)
VITE_API_BASE_URL=http://localhost:5000
```

`api.js` reads `import.meta.env.VITE_API_BASE_URL` and falls back to `http://localhost:5000`. Never write the URL inside components.

### 1.2 Run order (local development)

The backend owner runs three things: MongoDB, the API (`npm start`, port 5000) and the judge worker (`npm run worker`). **If the worker is not running, submissions stay `pending` forever.** That is not a frontend bug; ask the backend owner to start the worker.

### 1.3 CORS

Your dev server must run on the origin the backend allows (default `http://localhost:5173`, which is Vite's default). If you see requests failing with a CORS error in the browser console, tell the backend owner your exact origin (protocol, host and port) so it can be added.

### 1.4 What `api.js` gives you

```js
import {
  listAnnouncements, listProblems, getProblem, createProblem,
  createSubmission, getSubmission, listSubmissions, pollSubmission,
  login, logout, getMe, isLoggedIn, clearToken,
  ApiError, VERDICT_INFO, getVerdictInfo, isTerminalStatus,
} from "./api";
```

Every function returns the parsed JSON object from the contract, or throws an `ApiError` (section 8).

---

## 2. Pages and what they call

Suggested routes (React Router). The prototype's `home / problemset / problem / submit` maps onto these.

| Route | Page | Calls |
|---|---|---|
| `/` | Home (announcements) | `listAnnouncements({ page, limit })` |
| `/problemset` | Problem table + search | `listProblems()` |
| `/problems/:code` | Problem page | `getProblem(code)` |
| `/submit` and `/submit/:code` | Submit code + recent submissions | `listProblems()` (for the dropdown), `createSubmission()`, `pollSubmission()`, `listSubmissions()` |
| `/submissions/:id` | One submission result | `getSubmission(id)` / `pollSubmission(id)` |
| `/admin/login` | Admin login | `login()` |
| `/admin` | Admin dashboard, "Add problem" form | `getMe()`, `createProblem()`, `logout()` |

Every data-loading page needs **four states**: loading, error (with a retry button), empty, and success. Details per page follow.

### 2.1 Home (`/`)

- Call `listAnnouncements({ page, limit: 5 })`.
- Render each announcement as a post: `title` as the heading, `createdAt` formatted as the date line, and `problems` as a list. Each problem is a link to `/problems/<code>` showing `code`, `title` and `topic`.
- Build the sentence text yourself. The API has **no** greeting, intro line, author or per-problem description. Example:
  - Heading: `announcement.title` (for instance "1 Problem Added")
  - Meta line: `by admin, ` + date from `createdAt` (relative or absolute, your choice)
  - Intro: a fixed greeting, then "A problem on {topic} was added." built from `problems[0].topic`, or a generic "New problems were added:" when there are several.
  - Items: one line per problem: `{code} - {title} ({topic})`.
- `problems` may in rare cases be empty. Render the post with just its title and no list rather than crashing.
- Pagination controls: use `pagination.totalPages`. Show "Previous / Next" and page numbers; disable at the ends. When `total` is 0, show "No announcements yet."
- Always trust `pagination.limit` from the response, not the value you asked for.

### 2.2 Problemset (`/problemset`)

- Call `listProblems()` once and keep the array in state.
- The server returns **oldest first**. Keep that order (it is "chronological order added").
- Columns: `code` (link), `title` (link) with `topic` under it, limits, `createdAt`, and a "Submit" button that goes to `/submit/<code>`.
- Limits display: `${timeLimitMs / 1000} s / ${memoryLimitMB} MB` (so `1000` becomes `1 s`, and `1500` becomes `1.5 s`).
- **Search is client-side.** The navbar search box filters this array on `code`, `title` or `topic`, case-insensitive. If the typed text equals a problem code exactly (case-insensitive), go straight to that problem page. There is no search endpoint.
- Empty list: "No problems yet." Search with no match: "No problems match 'xyz'."

### 2.3 Problem page (`/problems/:code`)

- Call `getProblem(code)`. The code in the URL may be any case; the server accepts both. Normalize to uppercase for display.
- Show: `code. title`, "time limit per test", "memory limit per test", then `statement`, **Input** (`inputFormat`), **Output** (`outputFormat`), **Constraints** (`constraints`, hide the section if it is an empty string), then **Sample Tests**.
- Samples: `problem.samples` always has two items. Show each as "Input" and "Output" boxes in `<pre>`. The strings already end with a newline; copy them exactly as given. The prototype's Copy buttons work with this unchanged.
- Render `statement`, `inputFormat`, `outputFormat`, `constraints` as plain text with `white-space: pre-wrap`. **Never** inject them as HTML.
- A "Submit Code" button goes to `/submit/<code>`.
- On **404**: show "Problem not found" with a link back to the problemset. On **500**: show a generic error with Retry.

### 2.4 Submit page (`/submit`, `/submit/:code`)

Fields: problem (dropdown filled from `listProblems()`, plus a free-text code box like the prototype), language (a fixed single option "GNU G++17", value `cpp17`), and a source code textarea.

Client-side checks **before** calling the API (the server checks again, but fail fast for the user):

| Check | Rule | Message to show |
|---|---|---|
| Problem code | matches `^[A-Z]{2}[0-9]{3}$` after trim + uppercase, and exists in the loaded list | "Please choose a valid problem code (for example AB101)." |
| Source code | not empty after trim | "Source code cannot be empty." |
| Source length | at most 65,536 characters | "Source code is too long (max 64 KB)." |

Then:

1. Disable the Submit button immediately (prevents double submissions) and show "Submitting...".
2. `createSubmission({ problemCode, sourceCode })`. Language can be omitted (defaults to `cpp17`).
3. On success, you get a `pending` submission. Save its `id` (see section 5 about local history), add it to the top of the "Recent Submissions" table, and start `pollSubmission(id, { onUpdate })`.
4. On each `onUpdate`, update that row (status text, then verdict).
5. When polling ends (`completed` or `error`), re-enable the form.
6. On failure, show the error under the form and re-enable the button. The user's source stays in the textarea.

Never clear the textarea on failure. Keeping a draft in component state (or `sessionStorage`) is nice to have.

"Recent Submissions" table: `listSubmissions({ page: 1, limit: 20 })`, or filtered with `problemCode`. Remember this list is **global** (everyone's submissions). See section 5 for a "my submissions" approach.

### 2.5 Submission result (`/submissions/:id` or a panel on the submit page)

Call `getSubmission(id)` (or `pollSubmission`). Show:

- Header: submission id, problem code (link), language, submitted time.
- Status line (section 3 has the exact mapping).
- If `completed`: verdict, "Failed on test N" (when `failedTest` is not null), "Passed X of Y tests", runtime.
- If `message` is not empty: show it in a `<pre>` block (compiler output for Compilation Error, or a short note for Runtime Error).
- A 404 means a wrong id: "Submission not found."

### 2.6 Admin login (`/admin/login`)

- Form with username and password. Both required.
- `login({ username, password })` saves the token for you (section 6).
- 401 `INVALID_CREDENTIALS` or 400 `VALIDATION_ERROR`: show `error.message` on the form.
- On success, go to `/admin`.

### 2.7 Admin dashboard (`/admin`)

- On load: if `isLoggedIn()` is false, redirect to `/admin/login`. Otherwise call `getMe()`; on 401 redirect to login.
- Show a "Logout" button.
- The "Add problem" form is described in section 7.

---

## 3. Showing status and verdict

Two fields tell the story: `status` (process) and `verdict` (result). Use this mapping everywhere a submission is displayed (table row, result page).

### 3.1 What to display

| `status` | `verdict` | Display text | Style |
|---|---|---|---|
| `pending` | null | "In queue..." (or "Pending") | neutral gray, with a spinner |
| `running` | null | "Running..." | neutral gray, with a spinner |
| `completed` | any of the six | the verdict text | by verdict (below) |
| `error` | null | "Judge error, please try again" | warning style, **not** red "failed" |

For `status: "error"`, tell the user it is not their fault and let them resubmit. Do not show the `Wrong Answer`-style failure styling.

### 3.2 Verdict styles and short codes

| `verdict` (exact API string) | Short code | Suggested colour |
|---|---|---|
| `Accepted` | AC | green |
| `Wrong Answer` | WA | red |
| `Runtime Error` | RE | red |
| `Compilation Error` | CE | red |
| `Time Limit Exceeded` | TLE | amber/orange |
| `Memory Limit Exceeded` | MLE | amber/orange |

`api.js` exports `VERDICT_INFO` and `getVerdictInfo(submission)` returning `{ label, short, tone }` where `tone` is one of `ok`, `bad`, `warn`, `neutral`. Map `tone` to CSS classes (the prototype's `verdict-ac`, `verdict-err`, `verdict-warn`, `verdict-pending` classes match 1:1).

The prototype used short codes (`AC`, `WA`...) inside its data. The API sends the **full** strings. Keep the full string in your state and convert to short codes only for display.

### 3.3 Extra lines for a completed submission

| Verdict | Show |
|---|---|
| Accepted | "Passed all {totalTests} tests", "Runtime {runtimeMs} ms" |
| Wrong Answer | "Wrong answer on test {failedTest}", "Passed {testsPassed} of {totalTests} tests" |
| Time Limit Exceeded | "Time limit exceeded on test {failedTest}" |
| Memory Limit Exceeded | "Memory limit exceeded on test {failedTest}" |
| Runtime Error | "Runtime error on test {failedTest}" plus `message` |
| Compilation Error | `message` in a `<pre>` (the compiler output). No test numbers. |

Important: test numbers count the two public samples first. "Test 3" is the first hidden test. **Do not** try to show the input or expected output of a failed test; the API does not provide them, by design. For tests 1 and 2 the user can look at the samples on the problem page.

While a submission is `pending` or `running`, the result numbers are `null`. Render a dash, not "null" or "0".

---

## 4. The polling flow

```
user clicks Submit
   |
   v
POST /api/submissions  ->  201 { submission: { id, status: "pending", ... } }
   |
   v
every 1 second:  GET /api/submissions/:id
   |-- status pending/running -> update row, keep polling
   |-- status completed       -> show verdict, STOP
   |-- status error           -> show judge-error message, STOP
   |-- network error / 5xx    -> retry next tick; after ~5 in a row, STOP with an error
   |-- 404                    -> STOP with "Submission not found"
   `-- 2 minutes passed       -> STOP with "Still in the queue, check again later" + manual refresh
```

`pollSubmission(id, options)` in `api.js` implements exactly this. Options: `onUpdate(submission)`, `signal` (an `AbortSignal` to cancel), `intervalMs` (default 1000), `timeoutMs` (default 120000). It resolves with the final submission, or rejects with an `ApiError` (`error.kind` tells you why; see section 8).

React usage sketch:

```jsx
useEffect(() => {
  if (!submissionId) return;
  const controller = new AbortController();

  pollSubmission(submissionId, {
    signal: controller.signal,
    onUpdate: (s) => setSubmission(s),
  }).catch((err) => {
    if (err.kind === "aborted") return;          // component unmounted, ignore
    setPollError(err.message);
  });

  return () => controller.abort();                // ALWAYS cancel on unmount
}, [submissionId]);
```

Rules (also in the contract, section 10.3):

- One poll per second, never faster.
- Always cancel the loop when the user leaves the page.
- Do not poll a submission that is already `completed` or `error`.
- For the **list** table, do not poll every row. Poll only the submission the user just created; refresh the list on demand or when a poll finishes.

---

## 5. Submissions: "my submissions" and source code

The backend has **no user accounts**. Two consequences:

1. **`GET /api/submissions` is everyone's submissions.** It cannot be filtered by user.
2. **Source code is never returned by the API.**

If the UI wants "My submissions" and "View my code", keep it in the browser:

```js
// after a successful createSubmission():
const mine = JSON.parse(localStorage.getItem("mySubmissions") || "[]");
mine.unshift({ id: submission.id, problemCode, sourceCode, createdAt: submission.createdAt });
localStorage.setItem("mySubmissions", JSON.stringify(mine.slice(0, 50)));
```

Then render "My submissions" by calling `getSubmission(id)` for each saved id (or only the visible page of them). This is private to the browser and survives refresh. Wrap `localStorage` access in `try/catch` (it can be unavailable). This is optional; the base product works without it.

---

## 6. Admin authentication flow

There is one admin and a Bearer token. The rules:

1. **Login:** `login({ username, password })`. On success, `api.js` stores the token in `sessionStorage` (cleared when the tab closes, safer than `localStorage`) and returns `{ token, expiresAt }`.
2. **Every admin call** sends `Authorization: Bearer <token>`. `api.js` does this automatically for admin functions.
3. **Page load:** if a token is saved, call `getMe()` to confirm it still works before showing the dashboard.
4. **Any 401 from an admin call:** `api.js` deletes the saved token for you and throws an `ApiError` with `status === 401`. Catch it and redirect to `/admin/login`.
5. **Logout:** `logout()` calls the API and always clears the token locally, even if the call fails.
6. **Expiry:** the token lives 12 hours. You may compare `expiresAt` with the current time to warn the admin or redirect early, but the server is the authority.
7. **Where is the Admin link?** The prototype has an "Admin" link in the header. It is fine to show it to everyone; the server is what protects the actions. Optionally show "Admin" or "Dashboard" vs "Login" depending on `isLoggedIn()`.

Never put the admin username or password in the frontend code, an `.env` file that gets bundled, or the repository.

---

## 7. Admin: "Add problem" form

This is the only complex request. Fields:

| Form control | Sent as | Notes |
|---|---|---|
| Problem code | `code` | Force uppercase as the user types. Validate `^[A-Z]{2}[0-9]{3}$`. The prototype used codes like `A107`, which would be rejected. Use two letters, e.g. `AB107`. |
| Title | `title` | Required, max 150 characters |
| Topic | `topic` | Required, max 80 characters |
| Statement | `statement` | Required, textarea |
| Input format | `inputFormat` | Required, textarea. **Missing from the prototype modal; add it.** |
| Output format | `outputFormat` | Required, textarea. **Missing from the prototype modal; add it.** |
| Constraints | `constraints` | Optional textarea. Missing from the prototype modal. |
| Time limit | `timeLimitMs` | Number 100 to 10000 (milliseconds). If the UI asks in seconds like the prototype, **multiply by 1000** before sending (`1.5` seconds becomes `1500`). Optional; default 1000. |
| Memory limit | `memoryLimitMB` | Number 16 to 1024. Optional; default 256. |
| Inputs file | `inputs` | `.txt` file, required |
| Outputs file | `outputs` | `.txt` file, required |

The prototype's single "Sample Input / Sample Output" text boxes **do not exist in the API**. Samples come from the first two tests inside the uploaded files. Replace those boxes with the two file pickers.

Show this help text next to the file pickers (copy from the contract, section 12):

> Put all tests in one file. Separate tests with a line containing only `#####`. The first 2 tests become the public samples; the rest are hidden. You need at least 3 tests. `outputs.txt` must have the same number of tests in the same order. Do not end the file with `#####`.

Sending the request: use `createProblem(fields, inputsFile, outputsFile)` from `api.js`. It builds the `FormData` and does **not** set `Content-Type` (the browser must set the multipart boundary itself).

Client-side checks (fast feedback; the server re-checks): code pattern, required fields filled, both files chosen, file names end in `.txt`, each file at most 2 MB.

Handling the response:

- **201:** show success ("Problem AB107 published"), optionally show `tests.total / samples / hidden`, reset the form, and navigate to the home page or problem page. The home page will now show a new announcement.
- **400 with `error.details`:** put each `details[i].message` under the field named `details[i].field`. 
- **400 without `details`:** show `error.message` at the top of the form. Several of these concern the files (wrong counts, empty test, trailing `#####`).
- **409:** "This problem code already exists." Highlight the code field.
- **401:** token expired. Redirect to login (`api.js` already cleared the token). Tell the admin the form data may need re-entering, or keep the draft in state so it is not lost.
- **413:** a file is over 2 MB.

Disable the submit button while the request runs. The operation is all-or-nothing on the server, so retrying after a failure is safe.

---

## 8. Error handling strategy

`api.js` converts every failure into one class so your components have a single thing to handle:

```js
class ApiError extends Error {
  status;    // HTTP status, or 0 when there was no response (network down, CORS, aborted)
  kind;      // "http" | "network" | "timeout" | "aborted" | "invalid-response"
  code;      // error.code when the server sent one (auth errors only), else null
  details;   // error.details array when present, else []
  message;   // human readable, always set, safe to show
}
```

Recommended handling by situation:

| Situation | What to do |
|---|---|
| `kind: "network"` (status 0) | "Cannot reach the server. Check your connection." + Retry button |
| `status` 401 on admin calls | Redirect to login (token already cleared) |
| `status` 400 with `details` | Field-level messages |
| `status` 400 other | Show `message` near the form |
| `status` 404 on a problem or submission | Dedicated "not found" view |
| `status` 409 | Duplicate problem code message |
| `status` 413 | "File or request too large" |
| `status` 5xx | "Something went wrong on our side. Please try again." + Retry |

A global rule of thumb: **never show raw stack traces, never log the admin token, never show an empty white page**. Wrap page components in an error boundary as a last resort.

Do not write logic that depends on the exact wording of `error.message`; use `status`, `kind`, `code` and `details` for logic and `message` only for display.

---

## 9. Mapping from the prototype (`online_judge.html`) to the real API

The static prototype used mock data. When you wire it up, these are the differences:

| Prototype | Real API |
|---|---|
| Problem codes like `A101` | Format is exactly 2 letters + 3 digits, e.g. `AB101` |
| `timeLimit: "1.0 second"`, `memoryLimit: "256 megabytes"` (strings) | `timeLimitMs: 1000`, `memoryLimitMB: 256` (numbers). Format them in the UI |
| `addedAt: "2026-12-10 10:15"` | `createdAt` ISO UTC string; format it in the UI |
| `samples: [{input, output}]` | Same shape. Strings end with `\n` |
| Problem fields `statement, inputFormat, outputFormat, constraints` | Same names. `constraints` may be `""` |
| Announcement: `title, meta, greeting, intro, items[{code, description}]` | Only `id, type, title, createdAt, problems[{code, title, topic}]`. Build greeting, "by admin" meta, intro, and item text on the client |
| Verdict values `AC`, `WA`, `TLE`, `RE`, `CE`, `MLE` | Full strings: `Accepted`, `Wrong Answer`, ... Convert for display |
| Status values `Pending`, `Running`, `Completed` (capitalised) | Lowercase: `pending`, `running`, `completed`, plus `error` |
| Language `"GNU G++17"` | `"cpp17"` in the API; show "GNU G++17" as the label |
| Submission fields `id` (number 1001+), `time` ("15 ms"), `submittedAt` | `id` is a 24-char string; `runtimeMs` number or null; `createdAt` ISO string |
| Verdict faked in the browser from the source text | Real verdict from the server by polling |
| Admin modal with one sample in/out | Replace with `inputs` and `outputs` `.txt` files and the extra fields in section 7 |
| Problems and announcements in local arrays | Load from `listProblems()` and `listAnnouncements()` |
| Nav search: exact code opens the problem, else filter | Keep this behaviour; do it on the loaded problem list |

---

## 10. Security rules for the frontend

1. Render all server text as **text**, never as HTML (`dangerouslySetInnerHTML` is forbidden for statements, samples, compiler messages and titles). React escapes by default; just do not bypass it.
2. Store the admin token in `sessionStorage` only (done by `api.js`). Not in `localStorage`, not in a cookie, not in a URL.
3. Never put the token in a URL query string or log it.
4. Do not trust the UI as a security boundary. Hiding the admin dashboard is convenience only.
5. Do not implement any feature that tries to show hidden tests or other people's source code. The API does not provide them, and that is intended.

---

## 11. Manual QA checklist

Run through this before calling the frontend done. The backend owner can provide a problem `AB101` (sum of two numbers) to test with.

**Home**
- [ ] Shows announcements newest first, with working links to problem pages
- [ ] Pagination buttons work and disable correctly; page 1 of 1 shows no extra pages
- [ ] Empty state, loading state and error state all render

**Problemset**
- [ ] Problems are in oldest-first order, limits shown as `1 s / 256 MB`
- [ ] Search by code, title and topic works; exact code opens the problem
- [ ] Submit button pre-selects that problem on the submit page

**Problem page**
- [ ] Lowercase URL `/problems/ab101` works
- [ ] Unknown code shows the not-found view
- [ ] Both samples show with working Copy buttons; no hidden tests visible anywhere
- [ ] `constraints` section hidden when empty

**Submit**
- [ ] Empty code and invalid problem code are blocked on the client
- [ ] Correct solution ends as **Accepted**
- [ ] Solution with a missing semicolon ends as **Compilation Error** with the compiler text shown in a `<pre>`
- [ ] Wrong output ends as **Wrong Answer** with the failed test number
- [ ] `while (true) {}` ends as **Time Limit Exceeded**
- [ ] Button is disabled during submission; no double submission
- [ ] Leaving the page mid-judging does not keep polling in the background (check the Network tab)
- [ ] Stopping the judge worker leaves it `pending`; the UI shows the queue message after the timeout and does not spin forever

**Admin**
- [ ] Wrong password shows the error message
- [ ] Correct login opens the dashboard; refresh keeps you logged in (same tab)
- [ ] Closing the tab and reopening requires login again
- [ ] Logout returns to login and the old token no longer works
- [ ] Add problem with 4 tests: success, shows `total 4, samples 2, hidden 2`, new announcement appears on Home
- [ ] Same code again shows the 409 message
- [ ] Lowercase code is blocked on the client
- [ ] Files with mismatched test counts show the server message
- [ ] A trailing `#####` shows the server message about an empty test

**Errors**
- [ ] Turn off the backend: pages show "cannot reach the server" with Retry (no blank page, no endless spinner)
