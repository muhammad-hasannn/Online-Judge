const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const dockerSandbox = require("../src/judge/dockerSandbox");

const SOURCE = `#include <iostream>
using namespace std;
int main() {
    long long a, b;
    cin >> a >> b;
    cout << a + b << endl;
}
`;

async function main() {
    const workDir = await fs.mkdtemp(path.join(os.tmpdir(), "judge-debug-"));
    try {
        await fs.writeFile(path.join(workDir, "main.cpp"), SOURCE);

        let t = Date.now();
        const compiled = await dockerSandbox.compile(workDir);
        console.log("compile:", compiled, `(${Date.now() - t} ms wall)`);

        // A generous 10 s limit, so the safety timer cannot interfere
        for (let i = 1; i <= 3; i++) {
            t = Date.now();
            const result = await dockerSandbox.run(workDir, "2 3\n", {
                timeLimitMs: 10000,
                maxOutputBytes: 4 * 1024 * 1024,
                memoryLimitMB: 256
            });
            console.log(`run ${i}:`, result, `(${Date.now() - t} ms wall)`);
        }
    } finally {
        await fs.rm(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
}

main().catch((err) => {
    console.error("Error:", err.message);
    process.exit(1);
});

