# Online Judge Backend Project: Full Context File

Last updated: 9 December 2026

## 0. How to use this file (note for Claude)

I (Muhammad Hasan) am sending you this file at the start of a new chat so you have the full context of everything I discussed with Claude while planning my project. Read all of it, treat it as the current state of my plans, and continue from section 17 ("Where we are now"). If something here conflicts with what I say in the new chat, what I say now wins.

---

## 1. About me

- Name: Muhammad Hasan
- Second-year (third-semester) BS Information Technology student at Bahria University, Karachi Campus
- Interested in software development and systems-level programming
- Strongest fit: backend development (systems and networking background)
- Into competitive programming a little
- GitHub: muhammad-hasannn
- I am building this project on **Windows**, not Arch Linux.

## 2. How I like to be helped

- I prefer **plain text explanations**. Only use visuals or interactive widgets when clearly necessary.
- When I ask for a project, I want **proper detail**, like a mental map: how everything works, what I am actually building, and what the functions are.
- I like **quality over quantity**: fewer features that work properly, not a pile of technologies.
- I ask follow-up questions one at a time, so answer what I ask and don't dump everything.

## 3. My learning journey (as of December 2026)

- For the last two to three months I have studied web systems and technologies.
- Order: HTML, CSS and JavaScript first, then Node, Express and MongoDB (the MERN stack without React).
- I have **not studied React yet**. I will in the future.
- I now want a project so that what I studied becomes clearer and I get practical experience.

## 4. My existing projects

### 4.1 mvc-pattern (Express server)

- Built gradually: first in pure Node, then with the Express framework, then made modular with good practices so it can scale.
- Structure: routes, controllers, models, middlewares, a database connection file and a request logger.

### 4.2 url-shortener

- Node, Express, MongoDB. I wrote the **backend myself**.
- The **React frontend was written by an LLM**, because I don't know React.

### 4.3 Issues Claude found when reviewing the code (to avoid repeating them)

1. An invalid ID on `GET /api/users/:id` gives a 500 instead of a 400. A central error-handling middleware should handle invalid IDs, validation errors and duplicate keys.
2. PATCH skips schema validation unless `runValidators: true` is passed, so a field can be set to an empty string. It also strips `id` but the real field is `_id`.
3. In the logger, a failed write sends a response and then still calls `next()`, so the route tries to respond a second time. It should just log the error and continue.
4. `short_url` should be `unique: true`, to prevent duplicates and index lookups.
5. Port and database URL should come from a `.env` file.

## 5. My coding style (observed by Claude in my code, not yet confirmed by me)

- Separate routes, controllers, models and DB connection; `index.js` only for setup
- CommonJS, `async/await`, early returns, `handle...` function names, proper HTTP status codes
- Numbered, explanatory comments
- Good use of atomic operations, such as recording a click with a single `findOneAndUpdate`

What I **told** Claude about my preferences:

- I only like complex backend and core coding, not frontend or UI.
- I want my code modular, well written and following best practices.

---

## 6. Project goals and constraints

- Goal: showcase core programming understanding, good code and good engineering. I want to show I am a good software engineer.
- I handle **pure backend**. A fellow group member will add the **React frontend later**.
- Because of that, the code must be modular and clean, and the API must be clear enough that the frontend developer can build against it without knowing the internals.
- Agree on the API early: endpoints, request bodies and error format. The frontend developer can then build against sample responses.

## 7. Ideas considered

1. **Online judge** (chosen): users submit code and get verdicts.
2. Job scheduler service: other apps submit jobs, workers claim and run them with retries. Strong on concurrency, but the frontend is only a dashboard.
3. Ticket booking system: seat holds, expiry and race conditions. The easiest of the three.

I picked the online judge because I am into competitive programming and it shows systems skills.

## 8. Why we won't scrape LeetCode or Codeforces

My first idea was that a user pastes a LeetCode or Codeforces problem and the app fetches its test cases. Research showed this won't work:

- Codeforces pages show only a few samples, not the full tests. Its Cloudflare protection has also made scraping statements difficult for other judging services (https://codeforces.com/topic/115837).
- LeetCode hides some test cases, and its terms forbid scraping (https://leetcode.com/terms).
- Passing only the samples does not prove a solution is right.

Decision: the judge has **its own problems and test cases**, added by an admin.

A possible later feature ("practice mode"): the user pastes sample tests plus a slow but correct solution and a random input generator, and the system runs both solutions until the outputs differ.

---

## 9. Version 1 concept

1. The **admin** adds a problem with a **unique problem code** (like `SUM01`), statement, time and memory limits, sample tests and hidden tests.
2. A **problem page** shows the problem and **only the sample test cases**. Hidden tests stay secret, otherwise users could just print expected answers.
3. A **submission page** lets the user enter the problem code and paste their code.
4. The backend compiles it, runs it against all tests and shows the verdict.

Version 1 scope:

- C++ only
- Login with admin and user roles
- Problems and test cases
- Submissions and submission history

Left for later, after the above works properly: leaderboard, contests, practice mode, more languages.

## 10. How a submission flows

1. The user picks a problem and sends C++ code.
2. The API validates it, saves it as `pending` and immediately returns a submission ID.
3. A worker (a separate Node process) claims the oldest pending submission with an atomic `findOneAndUpdate` and marks it `running`.
4. It compiles the code inside a Docker container. A compile failure gives Compilation Error.
5. It runs the program on each test case, feeding the input and comparing output.
6. It stops at the first failure and saves the verdict.
7. The frontend checks the submission ID until the verdict appears.

## 11. Data models

- **User:** name, email, password hash, role
- **Problem:** title, problem code (unique), statement, difficulty, time and memory limits
- **TestCase:** problem ID, input, expected output, whether it is a visible sample
- **Submission:** user, problem, code, status, verdict, runtime, timestamps

## 12. Modules, functions and endpoints

| Part | Main functions | Endpoints |
|---|---|---|
| Auth | `register`, `login`, `requireAuth`, `requireAdmin` | `POST /api/auth/register`, `/login` |
| Problems | `createProblem`, `listProblems`, `getProblem`, `addTestCases` | `/api/problems`, `/api/problems/:id` |
| Submissions | `createSubmission`, `getSubmission`, `listMySubmissions` | `/api/submissions`, `/api/submissions/:id` |
| Judge | `claimNextSubmission`, `compileCode`, `runTestCase`, `compareOutput` | none (runs in the background) |
| Leaderboard (later) | `getLeaderboard` | `GET /api/leaderboard` |

## 13. Folder structure

```
src/
  routes/        URL definitions
  controllers/   read request, send response
  services/      main logic
  models/        database schemas
  middlewares/   auth, validation, errors
  judge/         worker, compiler, runner, checker
```

---

## 14. How compiling and running works

The server does what I do in a terminal: save code as `main.cpp`, compile with `g++ main.cpp -o main`, run `./main`, give input and compare output. Node does this through `child_process`.

The user's program never knows it is being judged. It reads with `cin` and writes with `cout`. The judge supplies the input and captures the output.

Basic idea (a local test, needs g++ installed; in the real project each step runs inside Docker):

```js
const { spawnSync } = require("child_process");

const tests = [
    { input: "2 3\n", expected: "5" },
    { input: "10 -4\n", expected: "6" }
];

function judge() {
    const compile = spawnSync("g++", ["main.cpp", "-o", "main"]);
    if (compile.status !== 0) return "Compilation Error";

    for (const test of tests) {
        const run = spawnSync("./main", {
            input: test.input,
            encoding: "utf-8",
            timeout: 2000,
            killSignal: "SIGKILL"
        });

        if (run.error?.code === "ETIMEDOUT") return "Time Limit Exceeded";
        if (run.status !== 0) return "Runtime Error";
        if (run.stdout.trim() !== test.expected) return "Wrong Answer";
    }
    return "Accepted";
}
```

For the real project:

- Use the asynchronous `spawn`, because `spawnSync` freezes Node until the program finishes.
- Give every submission its own temporary folder so two users don't overwrite each other's `main.cpp`.
- Practice by breaking the code on purpose: wrong output, `while (true) {}`, a missing semicolon.

## 15. Docker decision

I first asked to avoid Docker, then changed my mind: malicious or infinite-loop code could crash my machine, so submitted code must run isolated. I have **never used Docker before**.

Without Docker, limits like timeouts don't isolate anything. Submitted code can read files, delete them or use the network with my user's permissions.

Only two ideas are needed:

- **Image:** a packaged mini Linux with the tools you need (here, the C++ compiler).
- **Container:** a running copy of that image, isolated from the machine, which disappears when done.

The judge works as before, except Node runs `docker run ... ./main` using the same `spawn` and timeout code.

### Setup on Windows

Docker Desktop runs a small Linux system through WSL 2. The `gcc` image and `docker run` flags behave the same as on Linux. Docker Desktop is free for personal and educational use.

1. Turn on virtualization in the BIOS if it is off.
2. In administrator PowerShell, run `wsl --install` and restart.
3. Install Docker Desktop and choose the WSL 2 option.
4. Test with `docker run hello-world`.

### Dockerfile

```
FROM gcc:13
WORKDIR /sandbox
```

Build once: `docker build -t judge-cpp .`

### Compile and run (PowerShell)

```
docker run --rm -v "${PWD}:/sandbox" judge-cpp g++ main.cpp -o main

docker run --rm -i --network none --memory 256m --cpus 1 --pids-limit 64 -v "${PWD}:/sandbox:ro" judge-cpp ./main
```

- `-v` shares the folder; `:ro` makes it read-only for the run step
- `-i` allows input
- `--network none` blocks the internet
- `--memory`, `--cpus`, `--pids-limit` cap resources

### Things to watch out for

- Killing the `docker` command on timeout does not necessarily stop the container. Give it a name with `--name` and run `docker kill <name>` when time runs out.
- A container killed for memory exits with code 137, and so does a timeout kill. Use my own timeout flag to tell them apart.
- Each `docker run` takes a few hundred milliseconds to start. Fine for version one. Later optimisation: one container per submission and `docker exec` for each test.
- Windows tools often save text with `\r\n`. Strip `\r` from expected and actual output before comparing, or correct solutions get Wrong Answer.
- Docker Desktop can use a lot of RAM through WSL 2. A `.wslconfig` file in my user folder can cap it.
- The first image download is about 1 GB.
- Don't rely on `ulimit` or a Linux low-privilege user, since I am on Windows. Docker's flags do that job.

### How to learn Docker

Do these in order, then touch the Node code: install, build the image, then run compile and run by hand until the three outcomes (works, times out, runs out of memory) are clear. About an evening.

## 16. Verdicts and test case rules

Verdicts: Accepted, Wrong Answer, Time Limit Exceeded, Memory Limit Exceeded, Runtime Error, Compilation Error.

- Stop at the first failing test.
- Normalise line endings and trailing whitespace when comparing output.
- Cap output size so a program can't flood the server.
- Show only sample tests to users. Hidden tests are never returned by any user endpoint.

---

## 17. Where we are now

Build order:

1. Problems and test cases
2. A judge that works on one local file, tried with my own code
3. Docker isolation
4. Submissions and the worker
5. Login, roles and leaderboard
6. Extras: practice mode, contests, more languages

Next step: **design the project structure** (folders, models, API contract), then start with step 1 above.

## 18. Not yet decided

- How to handle authentication (for example JWT vs sessions)
- Exact API request and response formats for the frontend developer
- How to store and queue jobs in detail (MongoDB-based claiming was suggested)
- Which C++ standard and compiler flags to use
- Time and memory limits per problem
- How long I have to finish the project (Claude asked; not answered yet)
