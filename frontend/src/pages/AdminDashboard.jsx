import { useRef, useState } from "react";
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
const DRAFT_KEY = "oj_problem_drafts";
const MAX_PROBLEMS = 10; // sensible cap for one batch

// If the session expires mid-form, the text fields of the unsent problems are kept here
// (files cannot be kept, so the admin chooses them again).
function readDrafts() {
  try {
    const value = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || "null");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}
function saveDrafts(list) {
  try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(list)); } catch { /* ignore */ }
}
function clearDrafts() {
  try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
}

function hasContent(fields) {
  return FIELD_NAMES.some((name) => String(fields[name] || "").trim() !== "");
}

// Turns an ApiError into field errors and one readable message (contract section 5).
function describeFailure(err) {
  const fieldErrors = {};
  const extra = [];
  for (const d of err.details || []) {
    if (FIELD_NAMES.includes(d.field)) fieldErrors[d.field] = d.message;
    else extra.push(d.message);
  }
  if (err.status === 409) fieldErrors.code = "This problem code already exists.";

  let message;
  if (err.status === 409) message = "This problem code already exists. Choose another code.";
  else if (err.status === 413) message = "A file or the request is too large (max 2 MB per file).";
  else if (err.kind === "network") message = "Cannot reach the server. Please try again.";
  else if (err.status >= 500) message = "Something went wrong on our side. Please try again.";
  else if (Object.keys(fieldErrors).length > 0) message = "Please fix the highlighted fields.";
  else message = err.message; // 400 without details: shown as the server wrote it
  return { fieldErrors, message: [message, ...extra].join(" ") };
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

const STATUS_LABEL = { publishing: "Publishing...", published: "Published", failed: "Failed" };

// One "Add problem" box.
function ProblemCard({ card, index, disabled, onField, onFile, onRemove }) {
  const { uid, fields, errors, status } = card;
  const id = (name) => `p${uid}-${name}`;
  const published = status === "published";

  return (
    <div className={`problem-card${published ? " problem-card-published" : ""}`}>
      <div className="problem-card-head">
        <span>
          Problem {index + 1}
          {fields.code.trim() && ` - ${fields.code.trim()}`}
          {STATUS_LABEL[status] && (
            <span className={`status-badge status-${status}`}>{STATUS_LABEL[status]}</span>
          )}
        </span>
        <button type="button" className="btn btn-danger" onClick={onRemove} disabled={disabled}>
          {published ? "Remove from list" : "Delete"}
        </button>
      </div>

      {published ? (
        <div className="problem-card-body">
          <div className="success-box" role="status">
            Problem <strong>{card.result.problem.code}</strong> published ({card.result.tests.total} tests:{" "}
            {card.result.tests.samples} samples, {card.result.tests.hidden} hidden).{" "}
            <Link to={`/problems/${card.result.problem.code}`}>View problem</Link>
          </div>
        </div>
      ) : (
        <div className="problem-card-body">
          {card.message && (
            <div className="form-error form-error-flat" role="alert">{card.message}</div>
          )}
          <fieldset className="plain-fieldset" disabled={disabled}>
            <div className="field-row">
              <Field label="Problem code" htmlFor={id("code")} error={errors.code} hint="Two letters + three digits, e.g. AB107">
                <input id={id("code")} type="text" value={fields.code} maxLength={5} autoComplete="off"
                  onChange={(e) => onField("code", e.target.value)} />
              </Field>
              <Field label="Topic" htmlFor={id("topic")} error={errors.topic}>
                <input id={id("topic")} type="text" value={fields.topic} maxLength={LIMITS.topicChars}
                  onChange={(e) => onField("topic", e.target.value)} />
              </Field>
            </div>

            <Field label="Title" htmlFor={id("title")} error={errors.title}>
              <input id={id("title")} type="text" value={fields.title} maxLength={LIMITS.titleChars}
                onChange={(e) => onField("title", e.target.value)} />
            </Field>

            <Field label="Statement" htmlFor={id("statement")} error={errors.statement} hint="Plain text, not Markdown or HTML.">
              <textarea id={id("statement")} rows={7} value={fields.statement}
                onChange={(e) => onField("statement", e.target.value)} />
            </Field>

            <Field label="Input format" htmlFor={id("inputFormat")} error={errors.inputFormat}>
              <textarea id={id("inputFormat")} rows={3} value={fields.inputFormat}
                onChange={(e) => onField("inputFormat", e.target.value)} />
            </Field>

            <Field label="Output format" htmlFor={id("outputFormat")} error={errors.outputFormat}>
              <textarea id={id("outputFormat")} rows={3} value={fields.outputFormat}
                onChange={(e) => onField("outputFormat", e.target.value)} />
            </Field>

            <Field label="Constraints (optional)" htmlFor={id("constraints")} error={errors.constraints}>
              <textarea id={id("constraints")} rows={3} value={fields.constraints}
                onChange={(e) => onField("constraints", e.target.value)} />
            </Field>

            <div className="field-row">
              <Field label="Time limit (ms)" htmlFor={id("timeLimitMs")} error={errors.timeLimitMs}
                hint={`${LIMITS.timeLimitMs.min} to ${LIMITS.timeLimitMs.max}. Empty = ${LIMITS.timeLimitMs.default}`}>
                <input id={id("timeLimitMs")} type="number" value={fields.timeLimitMs}
                  onChange={(e) => onField("timeLimitMs", e.target.value)} />
              </Field>
              <Field label="Memory limit (MB)" htmlFor={id("memoryLimitMB")} error={errors.memoryLimitMB}
                hint={`${LIMITS.memoryLimitMB.min} to ${LIMITS.memoryLimitMB.max}. Empty = ${LIMITS.memoryLimitMB.default}`}>
                <input id={id("memoryLimitMB")} type="number" value={fields.memoryLimitMB}
                  onChange={(e) => onField("memoryLimitMB", e.target.value)} />
              </Field>
            </div>

            <div className="file-help">
              <strong>Test files.</strong> Put all tests in one file. Separate tests with a line containing only{" "}
              <code>#####</code>. The first 2 tests become the public samples; the rest are hidden. You need at
              least 3 tests. <code>outputs.txt</code> must have the same number of tests in the same order. Do not
              end the file with <code>#####</code>.
              <pre className="code-block">{"2 3\n#####\n10 -4\n#####\n1000000000 1000000000"}</pre>
            </div>

            <div className="field-row">
              <Field label="Inputs file (.txt)" htmlFor={id("inputs")} error={errors.inputs}>
                <input id={id("inputs")} type="file" accept=".txt,text/plain"
                  onChange={(e) => onFile("inputsFile", e.target.files[0] || null)} />
              </Field>
              <Field label="Outputs file (.txt)" htmlFor={id("outputs")} error={errors.outputs}>
                <input id={id("outputs")} type="file" accept=".txt,text/plain"
                  onChange={(e) => onFile("outputsFile", e.target.files[0] || null)} />
              </Field>
            </div>
          </fieldset>
        </div>
      )}
    </div>
  );
}

function AddProblemsForm() {
  const navigate = useNavigate();
  const nextUid = useRef(0);

  function newCard(fields = {}) {
    return {
      uid: nextUid.current++,
      fields: { ...EMPTY, ...fields },
      inputsFile: null,
      outputsFile: null,
      errors: {},
      status: "draft", // draft | publishing | published | failed
      message: "",
      result: null,
    };
  }

  const [hadDraft] = useState(() => readDrafts().length > 0);
  const [cards, setCards] = useState(() => {
    const drafts = readDrafts();
    return (drafts.length > 0 ? drafts : [{}]).map((fields) => newCard(fields));
  });
  const [topError, setTopError] = useState("");
  const [publishing, setPublishing] = useState(false);

  const publishedCount = cards.filter((c) => c.status === "published").length;
  const pendingCount = cards.length - publishedCount;
  const allPublished = cards.length > 0 && pendingCount === 0;

  function updateCard(uid, patch) {
    setCards((list) => list.map((c) => (c.uid === uid ? { ...c, ...patch } : c)));
  }
  function setField(uid, name, value) {
    setCards((list) =>
      list.map((c) =>
        c.uid === uid
          ? { ...c, fields: { ...c.fields, [name]: name === "code" ? value.toUpperCase() : value } }
          : c
      )
    );
  }
  function addCard() {
    setCards((list) => (list.length >= MAX_PROBLEMS ? list : [...list, newCard()]));
  }
  function removeCard(uid) {
    const card = cards.find((c) => c.uid === uid);
    const needsConfirm = card && card.status !== "published" && (hasContent(card.fields) || card.inputsFile || card.outputsFile);
    if (needsConfirm && !window.confirm("Delete this problem? What you typed will be lost.")) return;
    // never leave the page without a box: removing the last one gives a fresh empty box
    setCards((list) => {
      const rest = list.filter((c) => c.uid !== uid);
      return rest.length > 0 ? rest : [newCard()];
    });
  }
  function startNewBatch() {
    setCards([newCard()]);
    setTopError("");
  }

  async function handlePublish(event) {
    event.preventDefault();
    if (publishing) return;
    setTopError("");

    const pending = cards.filter((c) => c.status !== "published");
    if (pending.length === 0) return;

    // Step 1: check every unsent problem on the client. Nothing is sent unless all of them look fine.
    const seen = new Set(cards.filter((c) => c.status === "published").map((c) => c.result.problem.code));
    const sentByUid = new Map();
    const errorsByUid = new Map();
    let invalid = 0;
    for (const card of pending) {
      const sent = { ...card.fields, code: card.fields.code.trim() };
      const errors = validateProblemForm(sent, card.inputsFile, card.outputsFile);
      if (!errors.code && seen.has(sent.code)) errors.code = "Another problem in this form already uses this code.";
      if (sent.code) seen.add(sent.code);
      sentByUid.set(card.uid, sent);
      errorsByUid.set(card.uid, errors);
      if (Object.keys(errors).length > 0) invalid += 1;
    }
    setCards((list) =>
      list.map((c) => (errorsByUid.has(c.uid) ? { ...c, errors: errorsByUid.get(c.uid), message: "", status: "draft" } : c))
    );
    if (invalid > 0) {
      setTopError(`Please fix the highlighted fields (${invalid} problem${invalid === 1 ? "" : "s"} need attention). Nothing was published.`);
      return;
    }

    // Step 2: publish one by one, in order. Each request is all-or-nothing on the server.
    setPublishing(true);
    const done = new Set();
    let failed = 0;
    let stoppedEarly = false;
    for (const card of pending) {
      const sent = sentByUid.get(card.uid);
      updateCard(card.uid, { status: "publishing", errors: {}, message: "" });
      try {
        const result = await createProblem(sent, card.inputsFile, card.outputsFile);
        done.add(card.uid);
        updateCard(card.uid, { status: "published", result });
      } catch (err) {
        if (err.status === 401) {
          // api.js already deleted the token. Keep the text of everything not yet published.
          saveDrafts(pending.filter((c) => !done.has(c.uid)).map((c) => sentByUid.get(c.uid)));
          navigate("/admin/login", { replace: true, state: { expired: true } });
          return;
        }
        const { fieldErrors, message } = describeFailure(err);
        failed += 1;
        updateCard(card.uid, { status: "failed", errors: fieldErrors, message });
        // Problems with this one problem (400, 409, 413): carry on with the next.
        // Server or network trouble would hit all of them: stop and let the admin retry.
        if (err.kind === "network" || err.status >= 500) {
          stoppedEarly = true;
          break;
        }
      }
    }
    setPublishing(false);

    if (failed === 0) {
      clearDrafts();
    } else if (stoppedEarly) {
      setTopError("Publishing stopped because of a connection or server problem. Problems already published are kept; click Publish again to retry the rest.");
    } else {
      setTopError(`${failed} problem${failed === 1 ? "" : "s"} could not be published. Fix the highlighted fields and click Publish again; published problems will not be sent twice.`);
    }
  }

  return (
    <Roundbox title="Add problems">
      {hadDraft && publishedCount === 0 && (
        <div className="form-hint">Your text was restored after the session expired. Choose the files again for each problem.</div>
      )}

      {allPublished && (
        <div className="success-box" role="status">
          {publishedCount} problem{publishedCount === 1 ? "" : "s"} published. <Link to="/">See the announcements</Link>{" "}
          &middot; <button type="button" className="btn" onClick={startNewBatch}>Add more problems</button>
        </div>
      )}

      <form className="admin-form" onSubmit={handlePublish} noValidate>
        {cards.map((card, index) => (
          <ProblemCard
            key={card.uid}
            card={card}
            index={index}
            disabled={publishing}
            onField={(name, value) => setField(card.uid, name, value)}
            onFile={(name, file) => updateCard(card.uid, { [name]: file })}
            onRemove={() => removeCard(card.uid)}
          />
        ))}

        {!allPublished && (
          <div className="form-actions-row">
            <button type="button" className="btn" onClick={addCard} disabled={publishing || cards.length >= MAX_PROBLEMS}>
              + Add one more problem
            </button>
            {cards.length >= MAX_PROBLEMS && <span className="form-hint">Maximum {MAX_PROBLEMS} problems at a time.</span>}
          </div>
        )}

        {topError && (
          <div className="form-error form-error-flat" role="alert">{topError}</div>
        )}

        {!allPublished && (
          <button type="submit" className="btn btn-primary" disabled={publishing}>
            {publishing ? "Publishing..." : `Publish ${pendingCount} problem${pendingCount === 1 ? "" : "s"}`}
          </button>
        )}
        <div className="form-hint" style={{ marginTop: 6 }}>
          Each problem is published separately and gets its own announcement on the home page.
        </div>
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
    clearDrafts();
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
      <AddProblemsForm />
    </>
  );
}

export default function AdminDashboard() {
  if (!isLoggedIn()) return <Navigate to="/admin/login" replace />;
  return <Dashboard />;
}