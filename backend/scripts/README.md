# scripts/

Developer tools. None of these are used by the running server or worker.

| File | Purpose | Needs |
|---|---|---|
| try-local-judge.js | Judge one .cpp file against a problem using the local sandbox (g++ on this machine, no isolation). Quick check while developing. | g++, test cases on disk |
| try-docker.js | Same as above but through the Docker sandbox, with total wall time printed. | Docker running, judge-cpp image built |
| debug-docker.js | Compiles and runs a fixed sum program several times in Docker and prints timings. Used to diagnose Docker startup time and exit codes. | Docker running, judge-cpp image built |
| e2e.js | End-to-end test over HTTP. Submits six programs (accepted, wrong answer, compile error, infinite loop, uncaught exception, endless output), waits for the worker, and checks each verdict. Exit code 0 if all pass, 1 otherwise. | Server and worker running, problem AB101 in the database |

Usage: <br>
    node scripts/try-local-judge.js <file.cpp> <PROBLEM_CODE> [timeLimitMs] <br>
    node scripts/try-docker.js <file.cpp> <PROBLEM_CODE> [timeLimitMs] <br>
    node scripts/debug-docker.js <br>
    node scripts/e2e.js [PROBLEM_CODE] <br>