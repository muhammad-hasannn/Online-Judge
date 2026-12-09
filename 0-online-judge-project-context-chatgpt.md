# Online Judge Project --- Complete Project Context

> **Purpose:** Share this file in a new ChatGPT conversation to provide
> the project background, requirements, decisions, architecture
> discussions, Docker plan, and preferred collaboration style.

## 1. Project overview

I am planning to build a small **Online Judge (OJ)** platform,
conceptually similar to a simplified Codeforces.

Users will be able to browse programming problems, read statements and
sample tests, submit source code, have the system compile and execute it
against test cases, receive a verdict, and review previous submissions.

An administrator will create and manage problems and their test cases.

The goal is not to build a complete Codeforces clone or a visually
impressive frontend. The goal is to build a technically strong,
well-structured backend system demonstrating software engineering,
programming, algorithms, process management, asynchronous work, and
secure code execution.

## 2. My goals and preferences

I want this project to demonstrate:

-   Strong backend programming and clean, modular, maintainable code.
-   Separation of concerns and thoughtful database design.
-   API design, validation, and meaningful error handling.
-   Queues and background workers.
-   Compilation, process execution, output evaluation, and verdict
    generation.
-   Time and memory measurement/limits.
-   Concurrency, reliability, and security considerations when running
    untrusted code.

My preferences:

-   Quality over quantity.
-   Avoid overengineering and unnecessary features.
-   Build progressively: start with a dependable MVP, then extend it.
-   Explain architecture and design decisions rather than simply
    generating code.
-   I am more interested in backend development, core programming,
    algorithms, and system logic than frontend/UI development.
-   A group member will implement the React frontend; I will focus
    mainly on the backend.
-   Define API contracts early so frontend and backend can be developed
    independently.

**How ChatGPT should help:** Act as a development mentor. Explain
concepts in straightforward English, guide me step by step, and review
my code by identifying issues/improvements first. Do not rewrite
everything unless I explicitly ask. Do not introduce abstractions or
technologies without a clear reason. Treat undecided items as open
decisions, not settled facts.

## 3. My technical background and coding style

I am a BS Information Technology student at Bahria University, Karachi,
Pakistan. I have studied HTML, CSS, JavaScript, Node.js, Express.js,
MongoDB, and Mongoose. I have had some React exposure through a previous
project, but have not properly studied React yet.

For this project, the intended backend stack is:

-   Node.js
-   Express.js
-   MongoDB
-   Mongoose

Coding preferences:

-   JavaScript CommonJS (`require` and `module.exports`).
-   Semicolons and consistent indentation (usually four spaces).
-   Descriptive names and readable code.
-   Named, standalone controller functions; I generally prefer names
    such as `handle...`.
-   Separate routes, controllers, services, models, middleware,
    configuration, and utilities where separation is useful.
-   Explicit validation and meaningful HTTP status codes.
-   Comments that clarify intent rather than repeat code.
-   Maintainability and clarity over clever or overly compact code.

Do not assume I already understand advanced Docker, Linux process
management, sandboxing, or distributed-systems concepts. Explain them
when they become relevant.

## 4. Main workflows

### 4.1 Admin creates a problem

An administrator should be able to create a problem containing:

-   Problem code/identifier (for example, `A100`).
-   Title and statement.
-   Difficulty, if included in the MVP.
-   Input format and output format.
-   Constraints.
-   Time limit and memory limit.
-   Sample test cases.
-   Hidden test cases.
-   Publication status, if needed.

Admins should manage hidden test cases. Hidden test-case inputs and
expected outputs must never be exposed by public problem APIs.

### 4.2 User browses problems

Users can browse published problems and open a problem page showing:

-   Title and problem identifier.
-   Statement.
-   Input/output format.
-   Constraints.
-   Time and memory limits.
-   Sample input and sample output.

**Critical rule:** Users see sample test cases only. They must not
receive hidden test inputs or expected outputs through an API response
or frontend request.

### 4.3 User submits code

A user selects a language (initially C++17) and submits source code for
a problem.

The backend should:

1.  Validate the request.
2.  Confirm the problem exists and is available.
3.  Create a submission record with an initial status such as `Pending`.
4.  Add the submission to a queue.
5.  Return a submission ID and current status.

Compilation and execution should not happen inside the HTTP request
handler. Judging should happen asynchronously in a background worker.

### 4.4 Worker judges the submission

The worker retrieves a submission and:

1.  Loads the problem's hidden test-case references.
2.  Prepares an isolated workspace.
3.  Compiles the submitted source code.
4.  Handles compilation errors.
5.  Executes the compiled program against test cases.
6.  Enforces time and memory limits.
7.  Captures output, exit status, and execution information.
8.  Compares actual output with expected output according to defined
    comparison rules.
9.  Determines the verdict.
10. Saves the result.
11. Cleans up temporary files and execution resources.

### 4.5 User views results and history

A user should be able to retrieve a submission's status and result, and
browse their previous submissions.

Potential result information:

-   Submission ID, problem, language, and submission time.
-   Current processing status and final verdict.
-   Execution time and memory usage, where reliably available.
-   Test cases passed/total.
-   Failed test-case number or safe diagnostic information.

Never expose hidden input data or expected output to users. A failed
test-case number may be shown if desired, but hidden test data must
remain private.

## 5. Verdicts and processing states

Possible final verdicts discussed:

  -----------------------------------------------------------------------
  Verdict                             Meaning
  ----------------------------------- -----------------------------------
  `AC` --- Accepted                   Passed all required test cases.

  `WA` --- Wrong Answer               Ran but produced incorrect output.

  `TLE` --- Time Limit Exceeded       Exceeded the allowed execution
                                      time.

  `MLE` --- Memory Limit Exceeded     Exceeded the allowed memory limit.

  `CE` --- Compilation Error          Source code could not be compiled.

  `RE` --- Runtime Error              Program terminated abnormally or
                                      returned an execution error.

  `IE` --- Internal Error             Judge infrastructure encountered an
                                      unexpected error.
  -----------------------------------------------------------------------

Processing status and verdict are different concepts:

-   Processing status could be `Pending`, `Queued`, `Processing`,
    `Completed`, or `Failed`.
-   Verdict is the judging result, such as `AC`, `WA`, `TLE`, `MLE`,
    `CE`, or `RE`.

The exact state machine and names still need to be designed. Do not
conflate queue/worker state with the judge verdict.

## 6. Initial database design direction

The initial discussion identified three main collections:

1.  `Users`
2.  `Problems`
3.  `Submissions`

Test-case files should be stored outside MongoDB; MongoDB can store
references and metadata rather than large input/output files. This is a
design direction, not a finalized schema.

### Users

Responsibilities likely include account information, authentication,
user/admin roles, and ownership of submissions. Exact fields and
authentication strategy remain open.

### Problems

Potential fields:

-   `code`
-   `title`
-   `difficulty`
-   `statement`
-   `inputFormat`
-   `outputFormat`
-   `constraints`
-   `timeLimit`
-   `memoryLimit`
-   Test-case references/metadata
-   Publication status
-   Timestamps

The design must distinguish sample and hidden test cases. Public problem
endpoints must return sample cases only.

### Submissions

Potential fields:

-   `userId`
-   `problemId`
-   `language`
-   `sourceCode`
-   `status`
-   `verdict`
-   `executionTime`
-   `memoryUsed`
-   Test-case pass/count information
-   Timestamps

The exact representation of per-test-case results, logs, and diagnostics
remains open.

### Test cases

A test case logically contains an input and expected output. The initial
direction is to keep test-case files outside MongoDB and store
references/metadata in the database.

Distinguish:

-   **Sample test cases:** visible to users.
-   **Hidden test cases:** accessible only to trusted judge processes
    and authorized admins.

The file format, directory layout, naming convention, and versioning
strategy are not finalized.

## 7. Backend architecture direction

The API server and judge worker should have separate responsibilities.

### API server

Handles HTTP concerns:

-   Authentication and authorization.
-   Problem browsing.
-   Admin problem management.
-   Submission creation.
-   Submission history and result retrieval.
-   Validation and response formatting.

It should not compile or execute submitted code directly inside an HTTP
request handler.

### Queue

After creating a submission, the API adds it to a queue. The queue
allows the API to accept work quickly while workers process it
asynchronously.

The queue technology has **not** been selected. Do not assume Redis,
RabbitMQ, or a particular library has already been chosen. Compare
sensible options when designing the architecture.

### Worker

A separate worker process consumes queued submissions and performs
judging. This separation makes responsibilities clearer and allows
additional workers to be run later if required.

### Judge pipeline

Conceptual responsibilities discussed:

-   `judge.service.js` --- coordinates the judging lifecycle.
-   `compiler.service.js` --- compiles submitted source code.
-   `executor.service.js` --- runs the compiled program.
-   `evaluator.service.js` --- compares output and determines test-case
    results/verdicts.
-   `sandbox.service.js` --- creates and controls the isolated execution
    environment.

These are conceptual responsibilities, not final file names or mandatory
abstractions.

### Candidate folder structure

``` text
project/
├── src/
│   ├── config/
│   ├── models/
│   ├── routes/
│   ├── controllers/
│   ├── services/
│   ├── judge/
│   │   ├── judge.service.js
│   │   ├── compiler.service.js
│   │   ├── executor.service.js
│   │   ├── evaluator.service.js
│   │   └── sandbox.service.js
│   ├── queues/
│   ├── workers/
│   ├── middlewares/
│   ├── validators/
│   ├── utils/
│   └── app.js
├── index.js
└── ...
```

**This is only a candidate, not the final structure.** The next task is
to design the actual project structure based on requirements and
responsibilities. Do not create empty folders simply because they appear
here. Add modules when they have a clear purpose.

## 8. Language choice and MVP

Start with **C++17 only**. Supporting multiple languages immediately
would add complexity: each language needs its own compiler/runtime
image, commands, execution rules, and resource handling. Consider more
languages after the C++17 judge is reliable.

### MVP features

1.  User authentication and basic roles.
2.  Admin problem creation and management.
3.  Sample and hidden test-case management.
4.  Public problem listing and details.
5.  C++17 code submission.
6.  Submission queue and background worker.
7.  C++17 compilation.
8.  Isolated program execution.
9.  Time and memory restrictions.
10. Output evaluation.
11. Verdict generation and persistence.
12. Submission status/result retrieval.
13. User submission history.

Postpone contests, leaderboards, advanced statistics, multiple
languages, and large social/community features until the core judge
works reliably.

Possible later additions: difficulty/tags, user statistics,
leaderboards, multiple languages, contests, real-time updates, detailed
diagnostics, and more advanced queue scheduling/worker scaling.

## 9. Docker discussion and planned approach

Docker initially seemed like extra complexity. However, after discussing
the risks of running arbitrary submitted programs, I agreed that Docker
is likely worthwhile for this project.

### Why isolation is necessary

Submitted code is untrusted. It may run forever, consume excessive
memory, spawn many processes, attempt to access files, attempt network
communication, or otherwise disrupt the machine.

A simple timeout around a child process is not sufficient security. The
judge needs isolation and resource controls.

### High-level Docker architecture

-   The host runs Node.js/Express and MongoDB.
-   Docker Desktop runs Linux containers using its WSL2 backend on my
    Windows 10 Pro machine.
-   Build a C++ execution image once, initially containing `g++`.
-   For each submission, the trusted worker creates a fresh temporary
    container from that image.
-   The worker provides source code and test input through a controlled
    temporary workspace.
-   Code is compiled and executed inside the container.
-   The worker collects output, exit status, timing/resource
    information, and compiler errors.
-   The evaluator determines the verdict.
-   The worker destroys the temporary container and cleans up temporary
    files.

The API server should not directly run untrusted source code. The worker
coordinates container execution.

### Illustrative Dockerfile discussed

This is a starting example, not a final production image:

``` dockerfile
FROM ubuntu:24.04

RUN apt-get update && \
    apt-get install -y g++ && \
    rm -rf /var/lib/apt/lists/*

WORKDIR /workspace
```

Build example:

``` bash
docker build -t online-judge-cpp .
```

The compiler version and image should eventually be pinned/documented
for reproducible judging.

### Resource/security options discussed

An illustrative command included:

``` bash
docker run --rm \
    --network none \
    --memory=256m \
    --cpus=1 \
    --pids-limit=32 \
    --read-only \
    --cap-drop=ALL \
    --security-opt=no-new-privileges \
    online-judge-cpp
```

**This is not a finished command to copy into the application.** A real
configuration also needs a carefully controlled writable workspace, a
non-root user, appropriate temporary storage, a wall-clock timeout
enforced by the worker, safe file mounts, and testing of the full
security profile.

Option meanings:

-   `--network none`: disables container network access.
-   `--memory`: limits container memory.
-   `--cpus`: limits CPU capacity; it is not a wall-clock time limit.
-   `--pids-limit`: limits the number of processes.
-   `--read-only`: makes the root filesystem read-only, so a controlled
    writable workspace must be provided.
-   `--cap-drop=ALL`: drops Linux capabilities.
-   `--security-opt=no-new-privileges`: prevents processes from gaining
    additional privileges.

The worker must separately enforce a wall-clock deadline and stop/kill
execution when it expires. CPU quota and wall-clock timeout are
different controls.

### Important Docker safety rules

-   Never run submitted code in a privileged container.
-   Never mount sensitive host directories into the execution container.
-   Never expose the Docker daemon socket to submitted code.
-   Do not let request parameters control arbitrary Docker arguments,
    images, or host mounts.
-   Use a controlled workspace and clean it up after each submission.
-   Keep the worker and Docker daemon under trusted application control.
-   Treat source code, filenames, output, and process behavior as
    untrusted.
-   Test resource limits and cleanup, including abnormal termination.

Docker reduces risk but is not an absolute security guarantee:
containers share the host kernel. A serious public-facing judge may
require stronger isolation (for example, gVisor, Isolate, or
microVM-based isolation) and a dedicated execution host. This is beyond
the initial MVP but must be understood.

### Development environment and learning scope

My primary development machine is Windows 10 Pro. The discussed local
setup is Docker Desktop with WSL2, running Linux containers. I do not
need to replace Windows with Ubuntu to begin.

Learn only what this project initially needs:

1.  Images and containers.
2.  Basic Dockerfile creation.
3.  Building and running an image.
4.  Bind mounts/volumes for a controlled workspace.
5.  Container networking basics, especially disabling network access.
6.  Memory, CPU, and process limits.
7.  Stopping/removing containers and cleaning temporary files.
8.  Calling Docker from a trusted Node.js worker.

No need for Kubernetes, Docker Swarm, or complex orchestration in the
initial project.

First prototype Docker independently of Express/MongoDB: build a small
C++ image, compile/run a simple program, test timeout/resource limits,
and understand how files move in and out. Then integrate Docker into the
worker.

**Development safety boundary:** Keep execution restricted to
trusted/local testing during early development. Do not expose an
internet-accessible endpoint that executes arbitrary user submissions
until isolation has been carefully hardened and reviewed.

## 10. Important engineering principles and risks

### Security

-   Treat all submitted source code as hostile.
-   Keep hidden test cases inaccessible through public APIs.
-   Run code only in an isolated environment with resource limits.
-   Do not trust source filenames, user input, process output, or
    requested resource settings.
-   Ensure one submission cannot read another submission's files or test
    cases.
-   Ensure execution containers cannot access the host or network.
-   Protect admin-only problem and test-case management routes.

### Reliability

-   A submission should not be silently lost if a worker crashes.
-   Consider what happens if a worker starts a job and then crashes.
-   Prevent or safely handle duplicate queue delivery.
-   Ensure submissions eventually reach a terminal state or a clearly
    recorded infrastructure-failure state.
-   Clean up containers and temporary files after errors and timeouts.
-   Keep judging outside the API request lifecycle.

### Correctness

-   Define output comparison rules deliberately, including whitespace
    and line endings.
-   Decide whether floating-point tolerance is needed and how it is
    configured.
-   Do not report abnormal program termination as Wrong Answer.
-   Distinguish compile errors, runtime errors, timeouts, memory limits,
    and judge infrastructure errors.
-   Avoid leaking sensitive infrastructure details through compiler
    diagnostics or error responses.

### Maintainability

-   Keep routes/controllers focused on HTTP concerns.
-   Put business logic in services.
-   Keep compiler, executor, evaluator, and sandbox responsibilities
    understandable and separate.
-   Avoid a single huge function for the entire judging lifecycle.
-   Do not introduce folders, abstractions, or dependencies without a
    clear purpose.

## 11. Decisions made vs. decisions still open

### Current decisions / strong directions

  -----------------------------------------------------------------------
  Topic                               Current direction
  ----------------------------------- -----------------------------------
  Project                             Small Online Judge platform

  Main focus                          Backend and judging engine

  Frontend                            React, implemented by a group
                                      member

  Backend                             Node.js + Express.js

  Database                            MongoDB + Mongoose

  Initial language                    C++17 only

  Judge execution                     Background worker, not inside API
                                      request handler

  Queue                               Required; technology not selected

  Isolation                           Docker is the planned initial
                                      development approach

  Test cases                          Sample cases public; hidden cases
                                      private

  Test-case storage                   Files outside MongoDB;
                                      references/metadata in DB

  MVP philosophy                      Focused and reliable; avoid
                                      overengineering

  Approach                            Design structure and contracts,
                                      then implement progressively
  -----------------------------------------------------------------------

### Still open

1.  Exact project folder structure and module boundaries.
2.  Exact API endpoints, request/response bodies, and error format.
3.  Authentication approach and password/session/token handling.
4.  Admin authorization design.
5.  Exact Mongoose schemas and indexes.
6.  Test-case directory/file format and naming/versioning.
7.  Queue technology and retry/acknowledgement behavior.
8.  Worker lifecycle and number of workers initially.
9.  Submission state machine and allowed transitions.
10. Exact C++17 compiler command and compiler version.
11. Exact Docker image and secure runtime configuration.
12. How to enforce and measure time and memory limits.
13. Output comparison rules.
14. Which execution details are safe to show users.
15. Handling worker crashes, retries, duplicate jobs, and internal
    errors.
16. Whether frontend checks status by polling or another mechanism.
17. Deployment environment and monitoring.

Do not silently treat these open questions as settled. Explain
trade-offs and make decisions deliberately.

## 12. Suggested order of work

### Phase 1 --- Requirements and architecture

-   Confirm MVP requirements.
-   Define user roles and workflows.
-   Define problem and submission lifecycle.
-   Design the project structure.
-   Define API contracts for the React teammate.
-   Sketch database relationships and test-case storage.

### Phase 2 --- Backend foundation

-   Initialize Node.js project.
-   Configure Express.
-   Connect MongoDB with Mongoose.
-   Add centralized error handling and request validation.
-   Implement authentication and role-based access.
-   Implement problem management and public problem retrieval.
-   Ensure public routes never return hidden test cases.

### Phase 3 --- Submission flow without real judging

-   Implement submission creation.
-   Store submissions with initial status.
-   Add a queue abstraction.
-   Create a worker that consumes a job and updates status.
-   Test API → queue → worker → database using a placeholder result.

### Phase 4 --- Docker prototype

-   Build a minimal C++17 image.
-   Compile and run a sample program.
-   Pass files through a controlled workspace.
-   Test no-network execution.
-   Test memory and process limits.
-   Implement wall-clock timeout and cleanup.
-   Confirm the worker can manage the container lifecycle safely.

### Phase 5 --- Judging pipeline

-   Implement compilation.
-   Implement execution.
-   Implement test-case iteration.
-   Implement output comparison.
-   Implement verdict generation.
-   Store execution results.
-   Handle compile errors, runtime errors, timeouts, and infrastructure
    failures.

### Phase 6 --- End-to-end integration and testing

-   Connect the judge to the queue worker.
-   Submit C++17 solutions through the API.
-   Verify verdicts with controlled test programs.
-   Test concurrent submissions.
-   Test worker restarts and cleanup.
-   Verify hidden tests and expected outputs never leak.

### Phase 7 --- Improvements

Only after the MVP is reliable, consider user statistics, queue
scheduling/worker scaling, additional languages, leaderboards, contests,
and other optional features.

## 13. Initial test scenarios

  -----------------------------------------------------------------------
  Scenario                            Expected result
  ----------------------------------- -----------------------------------
  Correct solution                    `AC`

  Incorrect output                    `WA`

  Invalid C++ source                  `CE`

  Abnormal program termination        `RE`

  Program runs indefinitely           `TLE`

  Program exceeds memory limit        `MLE`

  Judge/container infrastructure      `IE` or a clearly designed
  failure                             infrastructure-failure state

  Program attempts network access     Network unavailable

  Program attempts to access files    Denied by isolation design
  outside workspace                   

  Program spawns excessive processes  Process limit prevents unbounded
                                      creation

  Worker stops unexpectedly           Job is recoverable or receives a
                                      clear failure state; no silent
                                      permanent `Processing` state
  -----------------------------------------------------------------------

The exact behavior for infrastructure/security scenarios depends on the
final sandbox configuration.

## 14. Immediate next task in a new chat

The next task is:

**Design the actual project structure for the Online Judge backend.**

Do not immediately generate the entire application. First organize
modules and responsibilities based on the requirements. Explain:

-   Why each folder/file exists.
-   What belongs in it.
-   How modules communicate.
-   Which parts run in the API process and which run in the worker
    process.
-   How the API contract will support the React frontend.

Then proceed incrementally. If this document does not specify a
decision, ask or recommend an option with trade-offs instead of
pretending it has already been decided.

------------------------------------------------------------------------

*End of project context.*
