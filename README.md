# Online-Judge

Backend for an online judge: users submit C++17 solutions and get a verdict.
Submitted code runs inside a Docker container with no network and limited memory, CPU and processes.

## Setup

1. Install Node.js, MongoDB and Docker Desktop (on Windows, with the WSL 2 backend).
2. `npm install`
3. Copy `.env.example` to `.env` and fill in `ADMIN_USERNAME` and `ADMIN_PASSWORD`.
4. Build the sandbox image (once): `docker build -t judge-cpp docker/`
5. Start the API: `npm start`
6. Start the worker in a second terminal: `npm run worker`

## Checking everything works

With the API and worker running and a "sum of two numbers" problem added:
`node scripts/e2e.js AB101`

