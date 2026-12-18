import { formatRuntime } from "../lib/api.js";
import VerdictCell from "./VerdictCell.jsx";
import { ErrorView } from "./StateViews.jsx";

/** Verdict plus the extra lines for the current state (guide section 3.3). */
export default function SubmissionSummary({ submission: s }) {
  const dash = (v) => (v === null || v === undefined ? "-" : v);
  const lines = [];

  if (s.status === "pending" || s.status === "running") {
    lines.push("Waiting for the judge. This page updates by itself.");
  } else if (s.status === "error") {
    lines.push("This was a problem on our side, not with your code. Please submit again.");
  } else if (s.verdict === "Accepted") {
    lines.push(`Passed all ${dash(s.totalTests)} tests`);
    lines.push(`Runtime: ${formatRuntime(s.runtimeMs)}`);
  } else if (s.verdict !== "Compilation Error") {
    lines.push(`Passed ${dash(s.testsPassed)} of ${dash(s.totalTests)} tests`);
    lines.push(`Slowest test: ${formatRuntime(s.runtimeMs)}`);
  }

  return (
    <div className="submission-summary">
      <div className="verdict-big">
        <VerdictCell submission={s} />
      </div>
      {lines.map((line) => (
        <div key={line}>{line}</div>
      ))}
      {s.failedTest > 2 && (
        <div className="muted small">
          Tests 1 and 2 are the samples. Test {s.failedTest} is a hidden test, so its data is not shown.
        </div>
      )}
      {s.message && <pre className="code-block message-block">{s.message}</pre>}
    </div>
  );
}

/** What to show when polling stopped with an error. */
export function PollProblem({ error, onRetry }) {
  if (error.kind === "timeout") {
    return (
      <div className="state-view">
        <p>Still waiting in the judge queue. Check again in a moment.</p>
        <button type="button" className="btn" onClick={onRetry}>
          Check again
        </button>
      </div>
    );
  }
  if (error.status === 404) {
    return <div className="state-view state-error">Submission not found.</div>;
  }
  return <ErrorView error={error} onRetry={onRetry} />;
}
