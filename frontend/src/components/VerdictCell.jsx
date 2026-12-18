import { getVerdictInfo } from "../lib/api.js";

const TONE_CLASS = {
  ok: "verdict-ac",
  bad: "verdict-err",
  warn: "verdict-warn",
  neutral: "verdict-pending",
};

// Codeforces wording: "Wrong answer on test 3"
const ON_TEST = {
  "Wrong Answer": "Wrong answer on test",
  "Runtime Error": "Runtime error on test",
  "Time Limit Exceeded": "Time limit exceeded on test",
  "Memory Limit Exceeded": "Memory limit exceeded on test",
};

/** One-line verdict for any submission in any state (table cell or result header). */
export default function VerdictCell({ submission }) {
  // Used by "My submissions" when a saved id could not be loaded from the server.
  if (submission.status === "unavailable") {
    return <span className="verdict-pending">Unavailable</span>;
  }

  const info = getVerdictInfo(submission);
  let text = info.label;
  if (submission.status === "completed" && submission.failedTest != null && ON_TEST[submission.verdict]) {
    text = `${ON_TEST[submission.verdict]} ${submission.failedTest}`;
  }

  return (
    <span className={TONE_CLASS[info.tone]}>
      {info.inProgress && <span className="spinner" aria-hidden="true" />}
      {text}
    </span>
  );
}
