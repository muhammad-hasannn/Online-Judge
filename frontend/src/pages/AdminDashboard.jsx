import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { createProblem, getMe, isLoggedIn, LIMITS, logout, validateProblemForm } from "../lib/api.js";
import { formatDate } from "../lib/format.js";
import useAsync from "../hooks/useAsync.js";
import Roundbox from "../components/Roundbox.jsx";
import { ErrorView, Loading } from "../components/StateViews.jsx";

const EMPTY = {
  code: "", title: "", topic: "", statement: "", inputFormat: "", outputFormat: "",
  constraints: "", timeLimitMs: "", memoryLimitMB: "",
};
const FIELD_NAMES = Object.keys(EMPTY);
const DRAFT_KEY = "oj_problem_draft";

// If the session expires mid-form, the text fields are kept here (files cannot be kept).
function readDraft() {
  try {
    return JSON.parse(sessionStorage.getItem(DRAFT_KEY) || "null");
  } catch {
    return null;
  }
}
function saveDraft(fields) {
  try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(fields)); } catch { /* ignore */ }
}
function clearDraft() {
  try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
}

function Field({ label, htmlFor, error, hint, children }) {
  return (
    <div className="field">
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && <div className="form-hint">{hint}</div>}
      {error && <div className="field-error">{error}</div>}
    </div>
  );
}

function AddProblemForm() {
  const navigate = useNavigate();
  const [fields, setFields] = useState(() => ({ ...EMPTY, ...(readDraft() || {}) }));
  const [inputsFile, setInputsFile] = useState(null);
  const [outputsFile, setOutputsFile] = useState(null);
  const [fileKey, setFileKey] = useState(0); // changing it empties the file pickers
  const [errors, setErrors] = useState({});
  const [topError, setTopError] = useState("");
  const [success, setSuccess] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const hadDraft = Boolean(readDraft());

  function setField(name, value) {
    setFields((f) => ({ ...f, [name]: name === "code" ? value.toUpperCase() : value }));
  }

  function handleFailure(err, sent) {
    if (err.status === 401) {
      // api.js already deleted the token. Keep the text, go to login.
      saveDraft(sent);
      navigate("/admin/login", { replace: true, state: { expired: true } });
      return;
    }

    const fieldErrors = {};
    const extra = [];
    for (const d of err.details || []) {
      if (FIELD_NAMES.includes(d.field)) fieldErrors[d.field] = d.message;
      else extra.push(d.message);
    }
    if (err.status === 409) fieldErrors.code = "This problem code already exists.";
    setErrors(fieldErrors);

    let message;
    if (err.status === 409) message = "This problem code already exists. Choose another code.";
    else if (err.status === 413) message = "A file or the request is too large (max 2 MB per file).";
    else if (err.kind === "network") message = "Cannot reach the server. Please try again.";
    else if (err.status >= 500) message = "Something went wrong on our side. Please try again.";
    else if (Object.keys(fieldErrors).length > 0) message = "Please fix the highlighted fields.";
    else message = err.message; // 400 without details: shown as the server wrote it
    setTopError([message, ...extra].join(" "));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    setSuccess(null);
    setTopError("");

    const sent = { ...fields, code: fields.code.trim() };
    const problems = validateProblemForm(sent, inputsFile, outputsFile);
    setErrors(problems);
    if (Object.keys(problems).length > 0) {
      setTopError("Please fix the highlighted fields.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await createProblem(sent, inputsFile, outputsFile);
      setSuccess(result);
      setFields(EMPTY);
      setInputsFile(null);
      setOutputsFile(null);
      setFileKey((k) => k + 1);
      setErrors({});
      clearDraft();
    } catch (err) {
      handleFailure(err, sent);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Roundbox title="Add problem">
      {success && (
        <div className="success-box" role="status">
          Problem <strong>{success.problem.code}</strong> published ({success.tests.total} tests:{" "}
          {success.tests.samples} samples, {success.tests.hidden} hidden).{" "}
          <Link to={`/problems/${success.problem.code}`}>View problem</Link> &middot;{" "}
          <Link to="/">See the announcement</Link>
        </div>
      )}
      {hadDraft && !success && (
        <div className="form-hint">Your text was restored after the session expired. Choose the two files again.</div>
      )}

      <form className="admin-form" onSubmit={handleSubmit} noValidate>
        <div className="field-row">
          <Field label="Problem code" htmlFor="code" error={errors.code} hint="Two letters + three digits, e.g. AB107">
            <input id="code" type="text" value={fields.code} maxLength={5} autoComplete="off"
              onChange={(e) => setField("code", e.target.value)} />
          </Field>
          <Field label="Topic" htmlFor="topic" error={errors.topic}>
            <input id="topic" type="text" value={fields.topic} maxLength={LIMITS.topicChars}
              onChange={(e) => setField("topic", e.target.value)} />
          </Field>
        </div>

        <Field label="Title" htmlFor="title" error={errors.title}>
          <input id="title" type="text" value={fields.title} maxLength={LIMITS.titleChars}
            onChange={(e) => setField("title", e.target.value)} />
        </Field>

        <Field label="Statement" htmlFor="statement" error={errors.statement} hint="Plain text, not Markdown or HTML.">
          <textarea id="statement" rows={7} value={fields.statement}
            onChange={(e) => setField("statement", e.target.value)} />
        </Field>

        <Field label="Input format" htmlFor="inputFormat" error={errors.inputFormat}>
          <textarea id="inputFormat" rows={3} value={fields.inputFormat}
            onChange={(e) => setField("inputFormat", e.target.value)} />
        </Field>

        <Field label="Output format" htmlFor="outputFormat" error={errors.outputFormat}>
          <textarea id="outputFormat" rows={3} value={fields.outputFormat}
            onChange={(e) => setField("outputFormat", e.target.value)} />
        </Field>

        <Field label="Constraints (optional)" htmlFor="constraints" error={errors.constraints}>
          <textarea id="constraints" rows={3} value={fields.constraints}
            onChange={(e) => setField("constraints", e.target.value)} />
        </Field>

        <div className="field-row">
          <Field label="Time limit (ms)" htmlFor="timeLimitMs" error={errors.timeLimitMs}
            hint={`${LIMITS.timeLimitMs.min} to ${LIMITS.timeLimitMs.max}. Empty = ${LIMITS.timeLimitMs.default}`}>
            <input id="timeLimitMs" type="number" value={fields.timeLimitMs}
              onChange={(e) => setField("timeLimitMs", e.target.value)} />
          </Field>
          <Field label="Memory limit (MB)" htmlFor="memoryLimitMB" error={errors.memoryLimitMB}
            hint={`${LIMITS.memoryLimitMB.min} to ${LIMITS.memoryLimitMB.max}. Empty = ${LIMITS.memoryLimitMB.default}`}>
            <input id="memoryLimitMB" type="number" value={fields.memoryLimitMB}
              onChange={(e) => setField("memoryLimitMB", e.target.value)} />
          </Field>
        </div>

        <div className="file-help">
          <strong>Test files.</strong> Put all tests in one file. Separate tests with a line containing only{" "}
          <code>#####</code>. The first 2 tests become the public samples; the rest are hidden. You need at least 3
          tests. <code>outputs.txt</code> must have the same number of tests in the same order. Do not end the file
          with <code>#####</code>.
          <pre className="code-block">{"2 3\n#####\n10 -4\n#####\n1000000000 1000000000"}</pre>
        </div>

        <div className="field-row">
          <Field label="Inputs file (.txt)" htmlFor="inputs" error={errors.inputs}>
            <input key={"in" + fileKey} id="inputs" type="file" accept=".txt,text/plain"
              onChange={(e) => setInputsFile(e.target.files[0] || null)} />
          </Field>
          <Field label="Outputs file (.txt)" htmlFor="outputs" error={errors.outputs}>
            <input key={"out" + fileKey} id="outputs" type="file" accept=".txt,text/plain"
              onChange={(e) => setOutputsFile(e.target.files[0] || null)} />
          </Field>
        </div>

        {topError && (
          <div className="form-error form-error-flat" role="alert">
            {topError}
          </div>
        )}

        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? "Publishing..." : "Publish problem"}
        </button>
      </form>
    </Roundbox>
  );
}

function Dashboard() {
  const navigate = useNavigate();
  const me = useAsync((signal) => getMe({ signal }), []);
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await logout(); // the token is cleared even if this call fails
    } catch {
      /* nothing more to do: we are leaving anyway */
    }
    clearDraft();
    navigate("/admin/login", { replace: true });
  }

  // Token no longer valid (api.js already removed it)
  if (me.error && me.error.status === 401) {
    return <Navigate to="/admin/login" replace state={{ expired: true }} />;
  }
  if (me.loading) return <Loading />;
  if (me.error) return <ErrorView error={me.error} onRetry={me.reload} />;

  return (
    <>
      <Roundbox title="Admin">
        <div className="admin-bar">
          <span>
            Logged in as admin. Session expires {formatDate(me.data.expiresAt)}.
          </span>
          <button type="button" className="btn" onClick={handleLogout} disabled={loggingOut}>
            {loggingOut ? "Logging out..." : "Log out"}
          </button>
        </div>
      </Roundbox>
      <AddProblemForm />
    </>
  );
}

export default function AdminDashboard() {
  if (!isLoggedIn()) return <Navigate to="/admin/login" replace />;
  return <Dashboard />;
}
