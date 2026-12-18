import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  createSubmission,
  isTerminalStatus,
  LIMITS,
  listProblems,
  listSubmissions,
  PROBLEM_CODE_PATTERN,
} from "../lib/api.js";
import { CPP_TEMPLATE } from "../lib/cppTemplate.js";
import { normalizeCode } from "../lib/format.js";
import { addMine } from "../lib/myHistory.js";
import useAsync from "../hooks/useAsync.js";
import useSubmissionPolling from "../hooks/useSubmissionPolling.js";
import Roundbox from "../components/Roundbox.jsx";
import SubmissionSummary, { PollProblem } from "../components/SubmissionSummary.jsx";
import SubmissionsTable from "../components/SubmissionsTable.jsx";
import { ErrorView, Loading } from "../components/StateViews.jsx";

export default function Submit() {
  const params = useParams();
  const [code, setCode] = useState(normalizeCode(params.code));
  const [source, setSource] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState(null); // { message, details }
  const [currentId, setCurrentId] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  // /submit/AB101 -> /submit/AB102 keeps this component mounted, so follow the URL.
  useEffect(() => {
    if (params.code) setCode(normalizeCode(params.code));
  }, [params.code]);

  const problems = useAsync((signal) => listProblems({ signal }), []);
  const problemList = problems.data ? problems.data.problems : null;
  const chosen = problemList ? problemList.find((p) => p.code === code) : null;

  const poll = useSubmissionPolling(currentId);
  const busy = submitting || (currentId !== null && !poll.finished);

  // Refresh the "recent submissions" table whenever the tracked submission is judged.
  const status = poll.submission ? poll.submission.status : null;
  useEffect(() => {
    if (status && isTerminalStatus(status)) setRefreshKey((k) => k + 1);
  }, [status]);

  const recentCode = chosen ? chosen.code : "";
  const recent = useAsync(
    (signal) => listSubmissions({ page: 1, limit: 10, problemCode: recentCode, signal }),
    [recentCode, refreshKey]
  );

  function validate() {
    if (!PROBLEM_CODE_PATTERN.test(code) || (problemList && !chosen)) {
      return "Please choose a valid problem code (for example AB101).";
    }
    if (source.trim() === "") return "Source code cannot be empty.";
    if (source.length > LIMITS.sourceCodeChars) return "Source code is too long (max 64 KB).";
    return null;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;

    const problem = validate();
    if (problem) {
      setFormError({ message: problem, details: [] });
      return;
    }

    setFormError(null);
    setSubmitting(true);
    try {
      const { submission } = await createSubmission({ problemCode: code, sourceCode: source });
      addMine({
        id: submission.id,
        problemCode: submission.problemCode,
        sourceCode: source,
        createdAt: submission.createdAt,
      });
      setCurrentId(submission.id); // starts polling
      setRefreshKey((k) => k + 1); // the new pending row shows up in the table
    } catch (err) {
      // The source stays in the textarea so nothing is lost.
      setFormError({
        message: err.kind === "network" ? "Cannot reach the server. Please try again." : err.message,
        details: err.details || [],
      });
    } finally {
      setSubmitting(false);
    }
  }

  function loadTemplate() {
    if (source.trim() !== "" && source !== CPP_TEMPLATE && !window.confirm("Replace your code with the template?")) {
      return;
    }
    setSource(CPP_TEMPLATE);
  }

  return (
    <>
      <Roundbox title="Submit solution">
        <form className="submit-form" onSubmit={handleSubmit}>
          <div className="form-row">
            <label htmlFor="problem-code">Problem</label>
            <input
              id="problem-code"
              type="text"
              list="problem-codes"
              value={code}
              onChange={(e) => setCode(normalizeCode(e.target.value))}
              placeholder="e.g. AB101"
              maxLength={5}
              autoComplete="off"
              disabled={busy}
            />
            <datalist id="problem-codes">
              {problemList && problemList.map((p) => (
                <option key={p.code} value={p.code}>{p.title}</option>
              ))}
            </datalist>
            <span className="form-hint">
              {chosen ? (
                <Link to={`/problems/${chosen.code}`}>{chosen.title}</Link>
              ) : problems.loading ? (
                "Loading problems..."
              ) : problems.error ? (
                "Could not load the problem list (you can still type a code)."
              ) : (
                "Type a code or pick one from the list."
              )}
            </span>
          </div>

          <div className="form-row">
            <label htmlFor="language">Language</label>
            <select id="language" value="cpp17" disabled>
              <option value="cpp17">GNU G++17</option>
            </select>
          </div>

          <div className="form-row form-row-top">
            <label htmlFor="source">Source code</label>
            <div className="form-field-wide">
              <textarea
                id="source"
                className="source-box"
                rows={18}
                value={source}
                onChange={(e) => setSource(e.target.value)}
                spellCheck={false}
                placeholder="Paste your C++17 solution here"
                disabled={busy}
              />
              <div className="form-hint">
                {source.length.toLocaleString()} / {LIMITS.sourceCodeChars.toLocaleString()} characters
              </div>
            </div>
          </div>

          {formError && (
            <div className="form-error" role="alert">
              {formError.message}
              {formError.details.length > 0 && (
                <ul>
                  {formError.details.map((d, i) => (
                    <li key={i}>{d.message}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {submitting ? "Submitting..." : busy ? "Judging..." : "Submit"}
            </button>
            <button type="button" className="btn" onClick={loadTemplate} disabled={busy}>
              Load C++17 template
            </button>
          </div>
        </form>
      </Roundbox>

      {currentId && (
        <Roundbox title="Your submission">
          {poll.submission && <SubmissionSummary submission={poll.submission} />}
          {!poll.submission && !poll.error && <Loading text="Sent. Waiting for the first update..." />}
          {poll.error && <PollProblem error={poll.error} onRetry={poll.retry} />}
          <p className="small">
            <Link to={`/submissions/${currentId}`}>Open the submission page</Link>
          </p>
        </Roundbox>
      )}

      <Roundbox title={recentCode ? `Recent submissions for ${recentCode} (everyone)` : "Recent submissions (everyone)"}>
        {recent.loading ? (
          <Loading />
        ) : recent.error ? (
          <ErrorView error={recent.error} onRetry={recent.reload} />
        ) : (
          <SubmissionsTable rows={recent.data.submissions} />
        )}
        <p className="small">
          <Link to="/status">See all submissions &rarr;</Link>
        </p>
      </Roundbox>
    </>
  );
}
