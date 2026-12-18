import { Link, useParams } from "react-router-dom";
import { formatDate } from "../lib/format.js";
import { findMine } from "../lib/myHistory.js";
import useSubmissionPolling from "../hooks/useSubmissionPolling.js";
import Roundbox from "../components/Roundbox.jsx";
import SampleBox from "../components/SampleBox.jsx";
import SubmissionSummary, { PollProblem } from "../components/SubmissionSummary.jsx";
import { Loading } from "../components/StateViews.jsx";

export default function SubmissionResult() {
  const { id } = useParams();
  const { submission, error, retry } = useSubmissionPolling(id);

  // Source code is never sent by the API; only this browser may have a copy.
  const mine = findMine(id);

  return (
    <>
      <Roundbox title={`Submission ${id}`}>
        {error && <PollProblem error={error} onRetry={retry} />}
        {!error && !submission && <Loading />}
        {submission && (
          <>
            <dl className="info-list">
              <div>
                <dt>Problem</dt>
                <dd>
                  <Link to={`/problems/${submission.problemCode}`}>{submission.problemCode}</Link>
                </dd>
              </div>
              <div>
                <dt>Language</dt>
                <dd>GNU G++17</dd>
              </div>
              <div>
                <dt>Submitted</dt>
                <dd>{formatDate(submission.createdAt)}</dd>
              </div>
            </dl>
            <SubmissionSummary submission={submission} />
          </>
        )}
      </Roundbox>

      <Roundbox title="Your code">
        {mine && mine.sourceCode ? (
          <SampleBox label="main.cpp" text={mine.sourceCode} />
        ) : (
          <p className="muted">
            The server never returns source code. Your code is only available in the browser that submitted it.
          </p>
        )}
      </Roundbox>

      <p>
        <Link to="/status">&larr; All submissions</Link>
      </p>
    </>
  );
}
