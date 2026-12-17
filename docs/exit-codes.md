# Exit Codes

In this project exit codes fall into three groups: codes that Node processes return to the terminal, codes the Docker CLI returns, and codes that submitted C++ programs return. The judge handles each group differently, so they are kept separate. They also mean different things in different places, because an exit code is just a number a finished process hands back to whoever started it. `0` means success, and any other number means something went wrong.

---

## 1. Node Process Exit Codes (`process.exit(n)`)

Here `process.exit(n)` stops your own Node process. The number is for whoever launched it: your terminal, nodemon, a CI job, or a script.

| Code | Where | Meaning |
| :--- | :--- | :--- |
| `1` | `env.js` (3 places) | Startup configuration is invalid: a required variable is missing (`MONGO_URI`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`), `SANDBOX` is not `local` or `docker`, or `SANDBOX=local` was used with `NODE_ENV=production`. The server refuses to start rather than run misconfigured. |
| `1` | `index.js`, `worker.js` | MongoDB connection failed at startup (5-second timeout). Without a database neither process can do anything. |
| `0` | `index.js` | Clean shutdown after `Ctrl+C`: stop accepting requests, close the DB connection, exit. |
| `0` | `worker.js` | Clean shutdown: the worker finished its current submission, then closed the DB connection. |
| `1` | `worker.js` (second `Ctrl+C`) | Forced quit. The worker may leave a submission on `running`, but `recoverStuckSubmissions()` resets it to `pending` on the next start. |
| `0` / `1` | `scripts/e2e.js` | `0` if every check passed, `1` if any check failed or the script crashed. This lets the test run work in automation. |
| `1` | `try-judge.js`, `try-docker.js`, `debug-docker.js` | Bad usage (missing arguments) or the judge hit an infrastructure error. |

The convention is: `0` for success and `1` for a generic failure. Neither is a verdict. Verdicts only exist inside the judge.

---

## 2. Exit Codes from the Docker CLI

When Node runs `docker run ...`, the Docker CLI becomes the child process, and its exit code is normally the exit code of the program inside the container. Docker also reserves a few codes of its own:

| Code | Meaning | What the Judge Does |
| :--- | :--- | :--- |
| `125` | The `docker` command itself failed: daemon not running, image `judge-cpp` not built, or a bad flag. | `throwIfDockerFailed()` throws an error. The worker catches it and sets the submission to `status: "error"` with the generic public message. This is our fault, not the user's. |
| `126` | The container started but the command could not be executed (for example, not executable). | Not special-cased. Treated like any non-zero exit. |
| `127` | The command was not found inside the container. | Same as `126`. |

> **Note:** `docker` itself not being installed is a different case. Node's `spawn` raises an `error` event (`ENOENT`) instead of returning an exit code. `processRunner` turns that into a rejected promise, which the worker also marks as `error`.

---

## 3. Exit Codes from the Submitted C++ Program

The program runs through a small shell script in the container (`./main; code=$?; ...; exit $code`), so the program's own exit code passes through unchanged.

The rule `128 + N` means "killed by signal `N`" in shells and Docker:

| Code | Signal | Typical Cause | Verdict |
| :--- | :--- | :--- | :--- |
| `0` | none | Normal finish. The output is then compared with the expected output. | `Accepted` or `Wrong Answer` |
| `1`, `2`, ... | none | The program called `return 1;` or `exit(2)`. | `Runtime Error` |
| `134` | `SIGABRT` (6) | `abort()`, an uncaught C++ exception, or a failed `assert`. Your e2e test using `v.at(5)` ends this way. | `Runtime Error` |
| `136` | `SIGFPE` (8) | Integer division by zero. | `Runtime Error` |
| `139` | `SIGSEGV` (11) | Segmentation fault: invalid memory access, stack overflow, or bad pointer. | `Runtime Error` |
| `137` | `SIGKILL` (9) | The container was killed. If it wasn't our timer or output cap, the kernel killed it for exceeding `--memory`. | `Memory Limit Exceeded` *(only in this case)* |

`judge.js` treats any non-zero exit code as `Runtime Error`, except `137`, which `dockerSandbox.js` turns into `Memory Limit Exceeded` first.

---

## 4. How `137` Is Told Apart from Other Kills

`137` has several possible causes, so the code does not trust the number alone. In `dockerSandbox.run`, a run counts as **Memory Limit Exceeded** only when all three conditions hold:

- Our safety timer did not fire, so it is not a timeout.
- Our output cap did not fire, so it is not output overflow.
- The exit code is exactly `137`.

If the timer or the output cap fired, we killed the container ourselves with `docker kill`, so the code would also be `137`, but the verdict is `TLE` or `Runtime Error` instead.

> **Known limitation:** A program that deliberately sends itself `SIGKILL` would also be reported as `MLE`. That is acceptable for version 1.

---

## 5. Related Fields That Are Not Exit Codes

- **`exitCode` can be `null` in Node** when a process is killed by a signal. In that case `signal` carries the reason (for example `SIGKILL`). The flags `timedOut` and `outputExceeded` are what the judge trusts for our own kills.
- **`status: "error"`** in a submission means our side failed, such as exit code `125` or missing test files. It is separate from `verdict`, which is always `null` in that case.
- **HTTP status codes** (`400`, `401`, `404`, `409`, `413`, `500`) are a different thing from exit codes. They belong in the API contract.