# Backend Flow: How the Online Judge Works

Last updated: 17 December 2026
Author: Muhammad Hasan
Project: Online-Judge (Node.js, Express 5, MongoDB, Docker, C++17 only)

This document explains the whole backend from the first request to the final verdict. It is written so that someone (including me, in two years) can read it from top to bottom and understand how everything fits together without opening the code first. Where a file or function is mentioned, its name is exact.

Related documents in `docs/`: `setup-guide.md` (how to install and run), `api-contract.md` (exact request/response shapes), `exit-codes.md` (exit codes explained).

---

## 1. The big picture in one minute

The system has two programs and one database:

1. **The API server** (`index.js`). It answers HTTP requests from the frontend: show problems, accept submissions, let the admin log in and add problems.
2. **The worker** (`startWorker.js`). It has no HTTP side. It keeps looking in the database for submissions that are waiting, judges them one at a time inside Docker, and writes the verdict back.
3. **MongoDB**. The only place where the two programs meet.

The API and the worker never call each other. The API only writes a submission into the database with `status: "pending"`. The worker, in its own time, finds it, judges it, and updates the same document. The frontend asks the API about that submission again and again until the verdict appears.

```
 Frontend (React, built by a teammate)
     |  HTTP + JSON  (multipart for problem upload)
     v
 API server  ------------------------------->  MongoDB  <-------------------------  Worker
 (index.js, Express)   writes "pending"        problems                (startWorker.js)
                       reads verdicts          submissions             claims "pending",
                                               announcements           judges, writes verdict
                                               adminsessions                |
                                                                            v
                                                                  Docker containers (judge-cpp)
                                                                  compile + run, one per step

 Both programs also share one folder on disk: src/testcases/<CODE>/...
 (the API writes test files into it, the worker reads them)
```

Two consequences of this design that are easy to forget:

- The API and the worker must run on **the same machine** (they share `src/testcases/` on the file system).
- There must be **exactly one worker**. Crash recovery (section 9) assumes this.

---

## 2. Folder structure

```
Online-Judge/
  index.js                 starts the API server
  startWorker.js           starts the worker (connects DB, handles Ctrl+C, runs the loop)
  package.json             scripts: start, worker, worker:dev
  .env / .env.example      configuration (section 3)
  docker/
    Dockerfile             recipe for the sandbox image "judge-cpp" (gcc:13)
  docs/                    project documents (this file lives here)
  scripts/                 developer tools, not used by the running system (see scripts/README.md)
  src/
    app.js                 builds the Express app (middleware order, routes). index.js starts it.
    config/
      env.js               reads and validates .env, exports settings
      db.js                connectDB / disconnectDB (Mongoose)
    routes/                URL -> controller mapping (no logic)
      auth.routes.js
      problem.routes.js
      submission.routes.js
      announcement.routes.js
    controllers/           read the request, do the work, send the response
      auth.controller.js
      problem.controller.js
      submission.controller.js
      announcement.controller.js
    middlewares/
      auth.middleware.js     requireAdmin
      upload.middleware.js   multer setup for the two .txt files
      notFound.middleware.js 404 for unknown routes
      error.middleware.js    one place that turns every error into a JSON response
    models/                Mongoose schemas
      problem.model.js
      submission.model.js
      announcement.model.js
      adminSession.model.js
    utils/
      ApiError.js          error class carrying an HTTP status code
      token.js             generateToken, hashToken, safeEqual
      testcases.js         parse uploaded tests, write/remove folders, read samples
    judge/                 everything that happens after a submission is saved
      worker.js            the loop: claim, judge, save
      judge.js             judges ONE submission from start to finish
      testLoader.js        reads all tests (samples + hidden) from disk for the judge
      checker.js           compares program output with expected output
      verdicts.js          the six verdict names in one place
      processRunner.js     low-level: start a child process with timeout and output cap
      dockerSandbox.js     compile/run inside Docker (the real sandbox)
      localSandbox.js      compile/run directly on this machine (development only)
    testcases/
      <CODE>/{sample,hidden}/{input,output}/N.txt
```

The pattern is: **routes** say which URL goes where, **controllers** do the work for one request, **models** describe the data, **middlewares** run before or after controllers, **utils** hold small shared helpers, **judge/** is a separate subsystem used only by the worker.

---

## 3. Configuration (`.env`)

`src/config/env.js` loads `.env` with dotenv and checks it **before anything else starts**. If something is wrong, it prints a message and exits with code 1, so the program never runs half-configured.

| Variable | Required | Default | Meaning |
|---|---|---|---|
| `MONGO_URI` | yes | none | MongoDB connection string, e.g. `mongodb://127.0.0.1:27017/online-judge` |
| `ADMIN_USERNAME` | yes | none | The single admin's username |
| `ADMIN_PASSWORD` | yes | none | The single admin's password |
| `PORT` | no | 5000 | Port of the API server |
| `NODE_ENV` | no | development | Set to `production` on a real server |
| `SANDBOX` | no | docker | `docker` (isolated) or `local` (no isolation, development only) |
| `FRONTEND_ORIGIN` | no | `http://localhost:5173` | Allowed browser origin(s) for CORS. Comma-separate for several. |

Startup refuses to continue when: a required variable is missing, `SANDBOX` is neither `local` nor `docker`, or `SANDBOX=local` is combined with `NODE_ENV=production`.

Both `index.js` and the worker load `env.js`, so both are protected by these checks.

---

## 4. Data stored in MongoDB

There are four collections. There are **no user accounts**: anyone can browse and submit; only the admin has a login.

### 4.1 Problem (`problems`)

| Field | Notes |
|---|---|
| `code` | Unique. Exactly two uppercase letters + three digits (`AB101`). Also the name of the test case folder. |
| `title` | Required, max 150 chars |
| `topic` | Required, max 80 chars (e.g. "Binary Search") |
| `statement`, `inputFormat`, `outputFormat` | Required text |
| `constraints` | Optional text, default empty |
| `timeLimitMs` | Default 1000, allowed 100 to 10000 |
| `memoryLimitMB` | Default 256, allowed 16 to 1024 |
| `createdAt`, `updatedAt` | Automatic timestamps |

Tests are **not** stored in the database. They live on disk (section 5.3).

### 4.2 Submission (`submissions`)

| Field | Notes |
|---|---|
| `problemCode` | Same string as `Problem.code` |
| `language` | Only `cpp17` for now (default) |
| `sourceCode` | Required, max 64 KB. **Never returned by any endpoint.** |
| `status` | `pending` -> `running` -> `completed`, or `error` |
| `verdict` | Accepted, Wrong Answer, Time Limit Exceeded, Memory Limit Exceeded, Runtime Error, Compilation Error. `null` until judged, and `null` forever if `status` is `error`. |
| `failedTest` | 1-based number of the first failing test (samples counted first, then hidden). `null` if nothing failed. |
| `testsPassed`, `totalTests` | How many tests passed before stopping / how many tests the problem has |
| `runtimeMs` | Slowest single test among the tests that ran |
| `message` | Compiler text for Compilation Error, or a short note such as "Program printed too much output" |
| `createdAt`, `updatedAt` | Automatic |

**Status versus verdict.** They answer different questions. `status` is about the *process* (has the judge looked at this yet?). `verdict` is about the *code* (is it right?). `status: "error"` means **our** side broke (Docker down, test files missing). It is never the user's fault and has no verdict.

Indexes: `{status, createdAt}` (the worker's "oldest pending" query), `{createdAt desc, _id desc}` (global list), `{problemCode, createdAt desc, _id desc}` (list filtered by problem). `_id` is a tie-breaker so pages never repeat or skip rows.

### 4.3 Announcement (`announcements`)

One home page post, created automatically whenever the admin adds a problem. Fields: `type` (only `problems_added`), `title` ("1 Problem Added"), `problems` (list of references to Problem documents, at least one), `createdAt`. Because it stores references, the home page always shows the current code/title/topic (via `populate`).

### 4.4 AdminSession (`adminsessions`)

Fields: `tokenHash` (unique), `expiresAt`. Only the **hash** of the login token is stored. A TTL index lets MongoDB delete expired sessions automatically (it checks about once a minute, so the code also checks `expiresAt` itself).

---

## 5. How a request travels through the API

### 5.1 The middleware chain (`src/app.js`)

Order matters. Every request goes through these, top to bottom:

1. `cors({ origin: frontendOrigins })` is first, so even error responses carry CORS headers and the browser can read them.
2. `express.json({ limit: "5mb" })` parses JSON bodies. (Problem upload uses multipart, which multer handles instead.)
3. `GET /api/health` returns `{status: "ok"}`. This was added as a temporary setup test and is still there. It is harmless.
4. The four route groups: `/api/admin`, `/api/problems`, `/api/submissions`, `/api/announcements`.
5. `handleNotFound` runs if no route matched and creates a 404 `ApiError`.
6. `handleError` is last and catches everything that was thrown or passed to `next(err)`.

Express 5 forwards errors thrown inside `async` functions automatically. That is why controllers simply write `throw new ApiError(404, "...")` and never need try/catch for that.

### 5.2 The error handler (one error format for the whole API)

All errors leave the server as:

```json
{ "error": { "message": "...", "details": [ ... ] } }
```

`details` appears only when there is something to list (for example which fields failed validation). `handleError` converts each kind of error like this:

| What happened | HTTP status | Message |
|---|---|---|
| `ApiError` thrown on purpose | the status given | the message given (and details if any) |
| Mongoose `CastError` (bad ObjectId or wrong type) | 400 | `Invalid value for '<field>'` |
| Mongoose `ValidationError` | 400 | `Validation failed` + `details: [{field, message}]` |
| Duplicate key (error code 11000) | 409 | `A record with this <field> already exists` |
| Invalid JSON body | 400 | `Request body is not valid JSON` |
| Body larger than the JSON limit | 413 | `Request body is too large` |
| Multer: file over 2 MB | 413 | `Uploaded file is too large (max 2 MB per file)` |
| Multer: any other upload problem | 400 | `Upload error: ...` |
| Anything unexpected | 500 | `Internal server error` (the real error is only logged to the console) |

Note: the login and `requireAdmin` responses are built by hand and carry an extra `code` field (`UNAUTHORIZED`, `INVALID_CREDENTIALS`, `VALIDATION_ERROR`). See section 14.

### 5.3 Endpoint overview

| Method and URL | Who | What it does |
|---|---|---|
| `POST /api/admin/login` | public | Exchange username + password for a token |
| `POST /api/admin/logout` | admin | Delete the current session |
| `GET /api/admin/me` | admin | "Am I still logged in?" Returns `{role: "admin", expiresAt}` |
| `GET /api/problems` | public | List all problems (oldest first) |
| `GET /api/problems/:code` | public | One problem with its sample tests |
| `POST /api/problems` | admin | Create a problem with its test files (multipart) |
| `POST /api/submissions` | public | Submit code; returns the new submission as `pending` |
| `GET /api/submissions/:id` | public | One submission (the frontend polls this) |
| `GET /api/submissions` | public | Global list, paginated, optional `problemCode` filter |
| `GET /api/announcements` | public | Home page posts, newest first, paginated |
| `GET /api/health` | public | Simple "server is up" check |

Exact shapes belong in `api-contract.md`.

---

## 6. Admin flow

The backend only provides the API. The "Admin link -> login page -> dashboard" experience is built by the frontend using these endpoints.

### 6.1 Login (`POST /api/admin/login`)

1. Body must contain string `username` and `password`, otherwise 400.
2. Both are compared with `.env` using `safeEqual`. It hashes both sides with SHA-256 and then uses `crypto.timingSafeEqual`, so the comparison takes the same time whether the first or the last character is wrong. **Both** fields are always checked before deciding, so timing cannot reveal which one was wrong.
3. If either is wrong: 401 `INVALID_CREDENTIALS` (the same message for both).
4. If both are right: `generateToken()` makes 32 random bytes as 64 hex characters. `AdminSession` stores only `hashToken(token)` (SHA-256) and `expiresAt` = now + 12 hours.
5. The raw token is returned once: `{ token, expiresAt }`. It cannot be recovered later. If it is lost, log in again.

### 6.2 Protected routes (`requireAdmin`)

1. Expects the header `Authorization: Bearer <token>`. Missing or wrong format: 401.
2. Hashes the token and looks for a session with that hash and `expiresAt` in the future. None found: 401 "Invalid or expired token."
3. Puts the session on `req.adminSession` and continues.

Why the token is stored as a hash: if the database leaked, the hashes alone cannot be used to log in.

### 6.3 What the frontend should do

- Click **Admin**: if no token is saved, show the login page; if one is saved, call `GET /api/admin/me` first.
- After login, save the token (for example in `sessionStorage`) and open the dashboard.
- Every admin call carries the Bearer header.
- On any 401, delete the saved token and go back to the login page.
- Logout: call `POST /api/admin/logout`, then delete the saved token.

Hiding the dashboard in the frontend is only for convenience. The real protection is `requireAdmin` on the server.

---

## 7. Adding a problem (`POST /api/problems`)

Route: `requireAdmin` -> `uploadTestFiles` -> `handleCreateProblem`. Auth runs **before** the upload, so strangers cannot upload files.

### 7.1 The request

`multipart/form-data` with:

- Text fields: `code`, `title`, `topic`, `statement`, `inputFormat`, `outputFormat`, optional `constraints`, `timeLimitMs`, `memoryLimitMB`.
- Two file fields: `inputs` and `outputs`. Each is a `.txt` file, max 2 MB, held in memory (nothing is saved to disk yet).

Example:

```
curl -X POST http://localhost:5000/api/problems \
  -H "Authorization: Bearer <token>" \
  -F code=AB101 -F title="Sum of Two Numbers" -F topic="Basics" \
  -F statement="Print a + b." -F inputFormat="Two integers" -F outputFormat="One integer" \
  -F timeLimitMs=1000 -F memoryLimitMB=256 \
  -F inputs=@inputs.txt -F outputs=@outputs.txt
```

### 7.2 The test file format

One file holds **all** tests. A line containing only `#####` separates one test from the next:

```
2 3
#####
10 -4
#####
1000000000 1000000000
#####
-5 -7
```

`outputs.txt` has the matching answers in the same order. There must be **no** `#####` line at the very end (that would create an empty last test, and the error message hints at exactly this).

### 7.3 Steps inside `handleCreateProblem`

1. **Code format.** Must match `^[A-Z]{2}[0-9]{3}$` exactly. Lowercase is rejected, not fixed.
2. **Both files present**, otherwise 400.
3. **Parse** each file with `parseTests`: remove a BOM (Windows Notepad adds one), turn `\r\n` into `\n`, split on `#####` lines, trim blank lines around each test, reject empty tests, and end every test with exactly one `\n`.
4. **Validate the pair**: same number of inputs and outputs, and at least 3 tests (2 samples + at least 1 hidden).
5. **Validate the text fields** by building a `Problem` and calling `validate()`. Nothing is saved yet.
6. **Duplicate check** (`Problem.exists`). 409 if the code is taken. (The unique index is the final safety net.)
7. **Write the test folder** (`writeTestcaseFolder`): build the whole folder under a temporary name `.tmp-<CODE>-<random>`, then rename it to `src/testcases/<CODE>`. A crash halfway never leaves a half-written folder. An old folder with the same name (leftovers) is replaced. Test 1 and 2 go to `sample/`, test 3 onward goes to `hidden/` with numbering restarting at 1.
8. **Save** the Problem, then create the Announcement "1 Problem Added".
9. **Rollback.** If step 8 fails after the folder was written, the problem (if saved) is deleted and the folder is removed, then the error is rethrown. Nothing is left half-added.
10. Response **201**: the problem, `tests: {total, samples, hidden}`, and the announcement id and title.

The order is deliberate: everything that can be checked cheaply is checked **before** touching disk or database.

### 7.4 Test folder layout

```
src/testcases/AB101/
  sample/
    input/1.txt  2.txt
    output/1.txt 2.txt
  hidden/
    input/1.txt  2.txt ...
    output/1.txt 2.txt ...
```

If a `.tmp-...` folder is ever found inside `src/testcases/`, it is a leftover from a crash and can be deleted.

---

## 8. Reading problems and announcements

**`GET /api/problems`**: returns `{ problems: [...] }` oldest first, with only `code, title, topic, timeLimitMs, memoryLimitMB, createdAt`. No pagination yet.

**`GET /api/problems/:code`**: the code is uppercased first (so `ab101` works). A code that is not in the valid format, or not found, gives 404. The response is the problem plus `samples: [{input, output}]`. `readSamples` reads **only** the `sample/` folder, so hidden tests can never leak through this endpoint.

**`GET /api/announcements?page=1&limit=5`**: default limit 5, maximum 20; non-numbers give 400. Sorted newest first, with each post's problems populated as `{code, title, topic}`. The response has `announcements` and `pagination: {page, limit, total, totalPages}`.

---

## 9. Submitting and judging (the heart of the system)

### 9.1 Step 1: the API accepts the submission (`POST /api/submissions`)

Public, no login. Body: `{ problemCode, sourceCode, language? }`.

1. `problemCode` is trimmed and uppercased; empty gives 400.
2. `sourceCode` must be a non-empty string (the schema enforces the 64 KB cap).
3. `language` is optional; if present it must be `cpp17`.
4. The problem must exist, otherwise 404.
5. The submission is saved with `status: "pending"`.
6. Response **201** returns the new submission **immediately**, without waiting for the judge, and without the source code.

The user never waits for compilation inside this request. That is the whole reason the worker exists.

### 9.2 Step 2: the frontend polls

`GET /api/submissions/:id` returns the submission (without `sourceCode`). The frontend repeats this about once a second until `status` is `completed` or `error`. A malformed id (not 24 hex characters) is simply a 404.

`GET /api/submissions` lists newest first (`page`, `limit` up to 50, default 20, optional `problemCode`). The list is lean on purpose: it omits `sourceCode` and `message` (messages can be 4000 characters per row).

### 9.3 Step 3: the worker loop (`src/judge/worker.js`)

Started by `startWorker.js`, which first connects to MongoDB (exit 1 on failure), then installs the Ctrl+C handler, then calls `runWorker()`.

**On start**: `recoverStuckSubmissions()` sets every `running` submission back to `pending`. These can only be leftovers from a worker that died mid-judging. This is only safe because there is exactly one worker.

**The loop** (until `stopWorker()` is called):

1. `claimNextSubmission()`: one atomic `findOneAndUpdate` that finds the oldest `pending` submission (sorted by `createdAt`, then `_id`) and marks it `running` in the same database operation. Even with two workers, the same submission could never be taken twice.
2. Nothing to do, or a database hiccup: sleep 1 second (`POLL_INTERVAL_MS`) and try again.
3. Got one: `processSubmission()`, then immediately loop again (no sleep while there is work).

**Ctrl+C**: first press sets `stopping`, so the worker finishes the submission it is judging and then exits cleanly (DB closed, exit code 0). A second press exits immediately (code 1); the stuck `running` submission is repaired at the next start.

**`processSubmission()`**:

1. Load the problem's `timeLimitMs` and `memoryLimitMB`. If the problem is gone, mark the submission `error`.
2. Call `judgeSubmission(...)` with the chosen sandbox (section 9.4).
3. Save: `status: "completed"`, `verdict`, `failedTest`, `testsPassed`, `totalTests`, `runtimeMs` (the judge calls it `timeMs`), `message`.
4. If anything throws (Docker down, test files missing, database error): log the real error to the console, save `status: "error"`, `verdict: null`, and the generic public message "Internal judge error. Please try again later."

The real reason for an `error` is never shown to the public; it is only in the worker's console.

The sandbox is chosen **once at startup**: `SANDBOX=docker` uses `dockerSandbox`, otherwise `localSandbox`.

### 9.4 Step 4: judging one submission (`src/judge/judge.js`)

`judgeSubmission({ code, problemCode, timeLimitMs, memoryLimitMB }, sandbox)` returns `{ verdict, failedTest, testsPassed, totalTests, timeMs, message }`. It throws **only** for our own problems, never for bad user code.

A **sandbox** is any object with two functions: `compile(workDir)` and `run(workDir, input, limits)`. That is why the judge logic does not care whether the code runs locally or in Docker.

Steps:

1. Create a private temp folder (`fs.mkdtemp` in the OS temp directory, prefix `judge-`). Two submissions never share a `main.cpp`.
2. Write the code to `main.cpp`.
3. **Compile** via the sandbox. If it fails: verdict **Compilation Error**, `message` = compiler text (first 4000 characters), `totalTests` 0.
4. **Load tests** (`loadTests`): samples first, then hidden, each sorted **numerically** (so `10.txt` comes after `2.txt`). If a problem has no tests at all, it throws (our problem, becomes `error`).
5. **Run each test in order** and stop at the first failure. For each test, the sandbox is given the input text, the time limit, the memory limit, and a 4 MB output cap.
6. Track the slowest test time (`timedOut` counts as the full time limit).
7. Decide the verdict for that test, **in this exact order**:

| Order | Condition | Verdict | Message |
|---|---|---|---|
| 1 | `timedOut` | Time Limit Exceeded | none |
| 2 | `outputExceeded` | Runtime Error | "Program printed too much output" |
| 3 | `memoryExceeded` | Memory Limit Exceeded | none |
| 4 | `exitCode !== 0` | Runtime Error | "Program crashed or returned a non-zero exit code" |
| 5 | output differs after normalisation | Wrong Answer | none |

8. If every test passes: **Accepted** with `testsPassed = totalTests`.
9. In a `finally` block the temp folder is **always** deleted (with retries, because on Windows a just-killed `.exe` can stay locked for a moment).

`failedTest` is the 1-based number counted across samples first, then hidden. With 2 samples, "test 3" is the first hidden test. The user is told the number but never shown the hidden input or output.

### 9.5 Comparing output (`checker.js`)

`compareOutput(actual, expected)` normalises both sides and compares them:

- `\r\n` and `\r` become `\n`
- trailing spaces on every line are removed
- blank lines at the very end are removed

Spaces **inside** a line and the order of lines still matter. This is exact-match checking: there is no special checker for problems with several valid answers.

### 9.6 The Docker sandbox (`dockerSandbox.js`)

The image `judge-cpp` is built once from `docker/Dockerfile` (`FROM gcc:13`, `WORKDIR /sandbox`). The submission's temp folder is mounted into the container at `/sandbox`.

**Compile**: one container running `g++ -std=c++17 -O2 main.cpp -o main`, with a 30-second limit and 1024 MB memory. The folder is mounted read-write so `main` can be written. Failure text is cut to 4000 characters.

**Run**: a **new container for every test**. The folder is mounted **read-only**.

Flags on the run container and what they do:

| Flag | Effect |
|---|---|
| `--rm` | Container is deleted when it stops |
| `--name judge-<random>` | Unique name so exactly this container can be killed later |
| `-i` | Keeps stdin open so the test input can be piped in |
| `--network none` | No network at all |
| `--memory N` and `--memory-swap N` (same value) | Memory cap with no swap |
| `--cpus 1` | At most one CPU |
| `--pids-limit 64` (128 for compile) | Stops fork bombs |
| `--cap-drop ALL` | Drops all Linux capabilities |
| `--security-opt no-new-privileges` | Program cannot gain privileges |
| `--read-only` (run only) | The container's own file system is read-only |
| `--mount type=bind,...,readonly` | Mount used instead of `-v`, because a Windows path contains a colon that `-v` can misread |
| `-w /sandbox` | Working directory |

**Timing.** The command run inside the container is a small shell script that records the time before and after `./main` and prints `__JUDGE_TIME_MS__=<ms>` to stderr. This measures **only the user's program**, not Docker's startup time (a few hundred milliseconds per `docker run`). The program's own stderr is thrown away so that the marker is the only thing read.

**Safety timer.** Node also runs its own timer of `timeLimitMs + 1500 ms` (startup grace). If it fires, or the output cap is hit, Node kills the `docker` command and then runs `docker kill <name>`, because killing the CLI alone does not stop the container.

**Deciding the flags returned to the judge**:

- `timedOut` = the safety timer fired, **or** the program finished but the measured time was over the limit.
- `memoryExceeded` = not timed out, output not exceeded, and exit code exactly **137** (SIGKILL). If we did not kill it, the kernel's memory limit did.
- `exitCode`, `stdout`, `timeMs` (measured inside the container, falling back to wall time).

**Docker failures.** Exit code 125 means the `docker` command itself failed (daemon not running, image not built). That throws an error, which the worker turns into `status: "error"`. This check is only made when the time marker is missing, so a user program that happens to return 125 is correctly treated as a Runtime Error. See `exit-codes.md` for all exit codes.

### 9.7 Why the hidden tests are safe

- Hidden test files stay on the host. They are read by Node and **piped through stdin**; they are never mounted into the container.
- The container sees only `main.cpp` and the compiled `main`.
- No endpoint reads `hidden/`. Only `readSamples` (samples only) is used by the API, and `loadTests` is used only by the judge.
- No endpoint returns source code.
- The container has no network, so a program cannot send anything out.

### 9.8 The local sandbox (`localSandbox.js`)

Same two functions, but runs `g++` and the program **directly on the machine with no isolation and no memory limit**. It exists so the judge logic could be built and tested before Docker. `env.js` blocks it in production.

### 9.9 `processRunner.js`

The low-level helper used by both sandboxes. `runProcess` starts a command with async `spawn` (so Node stays free while the program runs), sends the input to stdin, and gathers facts: `exitCode`, `signal`, `stdout`, `stderr`, `timedOut`, `outputExceeded`, `timeMs`. It **never decides a verdict**. It kills the process with SIGKILL on timeout or when stdout passes the cap, and it rejects only if the command could not start at all (for example `g++` or `docker` not installed).

---

## 10. A full example, start to finish

Admin adds `AB101` (2 samples + 2 hidden tests), then a user submits a correct solution:

1. Admin: `POST /api/admin/login` -> token. `POST /api/problems` with the form and two `.txt` files -> 201. Folder `src/testcases/AB101/` now exists; a home page announcement was created.
2. User: opens the home page (`GET /api/announcements`), the problem (`GET /api/problems/AB101`, samples shown, hidden never).
3. User: `POST /api/submissions` `{problemCode: "AB101", sourceCode: "..."}` -> 201, submission `S1`, `status: "pending"`.
4. Frontend: polls `GET /api/submissions/S1` every second. It sees `pending`.
5. Worker: within about a second, claims `S1` (`running`), loads limits (1000 ms, 256 MB), creates `/tmp/judge-xxxx/main.cpp`.
6. Worker: `docker run ... g++ ...` compiles. OK.
7. Worker: loads 4 tests. Runs test 1 (sample), 2 (sample), 3 (hidden 1), 4 (hidden 2), each in its own container, each output matches.
8. Worker: saves `status: "completed"`, `verdict: "Accepted"`, `testsPassed: 4`, `totalTests: 4`, `runtimeMs: <slowest>`. Temp folder deleted.
9. Frontend: the next poll sees `completed` and shows **Accepted**.

If the code had a missing semicolon, step 6 would stop with **Compilation Error**, the compiler text in `message`, and no tests would run.

---

## 11. Starting and stopping

Two terminals:

```
npm start          # API (nodemon index.js)
npm run worker     # judge  (node startWorker.js)
```

`npm run worker:dev` runs the worker under nodemon.

**API start**: `index.js` loads `env.js`, connects to MongoDB (5-second timeout; exit 1 on failure), then listens on `PORT`. On Ctrl+C it closes the server and the database connection, exit 0.

**Worker start**: connects to MongoDB (exit 1 on failure), recovers stuck submissions, prints `Worker started (sandbox: docker)`, then loops.

First-time setup also needs the Docker image: `docker build -t judge-cpp docker/` (see `setup-guide.md`).

---

## 12. What happens when something breaks

| Situation | What happens |
|---|---|
| MongoDB not running at startup | Both programs print the error and exit with code 1 after 5 seconds |
| `.env` missing a required value | Immediate exit 1 with the name of the missing variable |
| Docker not running or image not built | `docker run` exits 125, judge throws, submission becomes `error` with the generic message; real reason is in the worker console |
| Test folder missing for a problem | `loadTests` throws, submission becomes `error`. `GET /api/problems/:code` would also fail with a 500 because the samples cannot be read |
| Worker crashes while judging | Submission stays `running` until the worker is restarted; it is then reset to `pending` and judged again |
| API crashes after saving a submission | Nothing is lost; the worker will still judge it |
| Admin upload fails halfway | Rollback removes the problem record and the test folder |
| Student code loops forever | Killed by the time limit (and by `docker kill` if needed): Time Limit Exceeded |
| Student code prints endlessly | Stopped at 4 MB: Runtime Error "Program printed too much output" |
| Student code uses too much memory | Container killed with 137: Memory Limit Exceeded |
| Student code tries to use the network or delete files | No network; the file system is read-only; nothing to damage |

---

## 13. Why it is built this way

- **Separate worker instead of judging inside the request**: compiling and running can take seconds. The API stays fast and the user gets an id at once.
- **Database as the queue**: simple, survives restarts, and `findOneAndUpdate` makes claiming safe. A real message queue is unnecessary at this scale.
- **Polling**: simplest option. Cost is at most about one second of extra delay.
- **Tests as files, not database fields**: large inputs are awkward in documents, and files make it easy to guarantee hidden tests never reach a user endpoint.
- **A fresh container per test**: tests cannot affect each other, at the price of container start time. A later optimisation is one container per submission with `docker exec` per test.
- **Docker flags instead of OS tricks**: the project is developed on Windows, where `ulimit` and low-privilege users are not available. Docker's flags do the same job on every platform.
- **`status` and `verdict` kept separate**: "our judge failed" must never look like "your code is wrong".
- **Only token hashes stored**: a leaked database does not leak working logins.

---

## 14. Known limitations and things to fix

These are real findings from the code as of 17 December 2026. Delete a line when it is fixed.

1. **Per-problem memory limit is ignored in Docker.** `dockerSandbox.run` destructures the option as `memoryLimitMb` (small "b") but `judge.js` sends `memoryLimitMB`. The default of 256 MB is therefore always used. Fix: use `memoryLimitMB` in `dockerSandbox.run`.
2. **Wrong error when no sandbox is given.** `judgeSubmission` still has the default parameter `sandbox = localSandbox`, but `localSandbox` is not imported in `judge.js`. Calling it without a sandbox throws `ReferenceError` instead of the intended "needs a sandbox" message. Fix: remove `= localSandbox`.
3. **Two error shapes.** Login and `requireAdmin` return `{error: {code, message}}`; the central handler returns `{error: {message, details?}}` with no `code`. Choose one shape for the API contract.
4. **No edit or delete for problems.** The admin can only create. A mistake needs a manual fix in MongoDB (and in `src/testcases/`).
5. **No rate limiting on `POST /api/submissions`**, which is public. Planned in a code comment.
6. **One worker, one machine.** Do not start two workers (crash recovery would reset a live submission). The API and worker must share `src/testcases/`.
7. **Exit code 137 is ambiguous.** A program that sends itself SIGKILL is reported as Memory Limit Exceeded.
8. **Exact-match checker only.** Problems with several correct answers are not supported.
9. **Problem list has no pagination.**
10. **Small leftovers.** `express.json`'s comment mentions admins uploading JSON, but uploads are multipart. `nodemon` is listed under dependencies instead of devDependencies.

---

## 15. Planned later (not built)

Leaderboard, contests, practice mode (random generator versus a slow correct solution), more languages, per-test results, and one container per submission to cut start-up time.

