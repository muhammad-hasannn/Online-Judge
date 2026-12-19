import { useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { createAnnouncement, createProblem, getMe, isLoggedIn, LIMITS, logout, validateProblemForm } from "../lib/api.js";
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
const MAX_PROBLEMS = LIMITS.announcementMaxProblems; // one announcement can list at most this many problems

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

// Problems that are already published but whose announcement was not posted yet
// (for example the session expired in between). Kept so the batch can still be announced.
const PENDING_ANNOUNCEMENT_KEY = "oj_pending_announcement";
function readPendingAnnouncement() {
  try {
    const v = JSON.parse(sessionStorage.getItem(PENDING_ANNOUNCEMENT_KEY) || "null");
    if (!v || !Array.isArray(v.codes) || v.codes.length === 0) return null;
    return { codes: v.codes.map(String), text: typeof v.text === "string" ? v.text : "" };
  } catch {
    return null;
  }
}
function savePendingAnnouncement(codes, text) {
  try { sessionStorage.setItem(PENDING_ANNOUNCEMENT_KEY, JSON.stringify({ codes, text })); } catch { /* ignore */ }
}
function clearPendingAnnouncement() {
  try { sessionStorage.removeItem(PENDING_ANNOUNCEMENT_KEY); } catch { /* ignore */ }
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

function describeAnnouncementFailure(err) {
  const details = err.details || [];
  const textError = (details.find((d) => d.field === "text") || {}).message || "";
  let message;
  if (err.kind === "network") message = "Cannot reach the server. Please try again.";
  else if (err.status >= 500) message = "Something went wrong on our side. Please try again.";
  else if (details.length > 0) message = details.map((d) => d.message).join(" ");
  else message = err.message;
  return { textError, message };
}

// `required` only adds the red asterisk to the label (visual hint). Real checking is validateProblemForm + the server.
function Field({ label, htmlFor, error, hint, required = false, children }) {
  return (
    <div className="field">
      <label htmlFor={htmlFor} className={required ? "required" : undefined}>{label}</label>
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
        {!published && (
          <button type="button" className="btn btn-danger" onClick={onRemove} disabled={disabled}>
            Delete
          </button>
        )}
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
              <Field required label="Problem code" htmlFor={id("code")} error={errors.code} hint="Two letters + three digits, e.g. AB107">
                <input id={id("code")} type="text" value={fields.code} maxLength={5} autoComplete="off"
                  onChange={(e) => onField("code", e.target.value)} />
              </Field>
              <Field required label="Topic" htmlFor={id("topic")} error={errors.topic}>
                <input id={id("topic")} type="text" value={fields.topic} maxLength={LIMITS.topicChars}
                  onChange={(e) => onField("topic", e.target.value)} />
              </Field>
            </div>

            <Field required label="Title" htmlFor={id("title")} error={errors.title}>
              <input id={id("title")} type="text" value={fields.title} maxLength={LIMITS.titleChars}
                onChange={(e) => onField("title", e.target.value)} />
            </Field>

            <Field required label="Statement" htmlFor={id("statement")} error={errors.statement} hint="Plain text, not Markdown or HTML.">
              <textarea id={id("statement")} rows={7} value={fields.statement}
                onChange={(e) => onField("statement", e.target.value)} />
            </Field>

            <Field required label="Input format" htmlFor={id("inputFormat")} error={errors.inputFormat}>
              <textarea id={id("inputFormat")} rows={3} value={fields.inputFormat}
                onChange={(e) => onField("inputFormat", e.target.value)} />
            </Field>

            <Field required label="Output format" htmlFor={id("outputFormat")} error={errors.outputFormat}>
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
              <Field required label="Inputs file (.txt)" htmlFor={id("inputs")} error={errors.inputs}>
                <input id={id("inputs")} type="file" accept=".txt,text/plain"
                  onChange={(e) => onFile("inputsFile", e.target.files[0] || null)} />
              </Field>
              <Field required label="Outputs file (.txt)" htmlFor={id("outputs")} error={errors.outputs}>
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
  function cardsFromDrafts() {
    const drafts = readDrafts();
    return (drafts.length > 0 ? drafts : [{}]).map((fields) => newCard(fields));
  }

  const [restored] = useState(readPendingAnnouncement); // problems published earlier, announcement still missing
  const [hadDraft] = useState(() => readDrafts().length > 0);
  const [cards, setCards] = useState(cardsFromDrafts);
  const [announcementText, setAnnouncementText] = useState(restored ? restored.text : "");
  const [textError, setTextError] = useState("");
  // status: idle | sending | failed | sent. `codes` is only set for a restored batch.
  const [announcement, setAnnouncement] = useState(() =>
    restored
      ? {
          status: "failed",
          codes: restored.codes,
          result: null,
          message: "These problems were published, but their announcement was not posted yet.",
        }
      : { status: "idle", codes: null, result: null, message: "" }
  );
  const [topError, setTopError] = useState("");
  const [publishing, setPublishing] = useState(false);

  const publishedCount = cards.filter((c) => c.status === "published").length;
  const pendingCount = cards.length - publishedCount;
  const allPublished = cards.length > 0 && pendingCount === 0;
  const sending = announcement.status === "sending";
  const busy = publishing || sending;
  const sent = announcement.status === "sent";
  const restoredMode = announcement.codes !== null && !sent;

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
    const needsConfirm = card && (hasContent(card.fields) || card.inputsFile || card.outputsFile);
    if (needsConfirm && !window.confirm("Delete this problem? What you typed will be lost.")) return;
    // never leave the page without a box: removing the last one gives a fresh empty box
    setCards((list) => {
      const rest = list.filter((c) => c.uid !== uid);
      return rest.length > 0 ? rest : [newCard()];
    });
  }
  function startNewBatch() {
    setCards(cardsFromDrafts());
    setAnnouncementText("");
    setTextError("");
    setTopError("");
    setAnnouncement({ status: "idle", codes: null, result: null, message: "" });
    clearPendingAnnouncement();
  }

  // One announcement for the whole batch (the problems already exist on the server).
  async function postAnnouncement(codes) {
    const text = announcementText.trim();
    setTextError("");
    setAnnouncement((a) => ({ ...a, status: "sending", message: "" }));
    try {
      const result = await createAnnouncement({ problemCodes: codes, text });
      clearPendingAnnouncement();
      clearDrafts();
      setAnnouncement({ status: "sent", codes: null, result, message: "" });
    } catch (err) {
      if (err.status === 401) {
        // api.js already deleted the token. Remember what still has to be announced.
        savePendingAnnouncement(codes, text);
        navigate("/admin/login", { replace: true, state: { expired: true } });
        return;
      }
      const failure = describeAnnouncementFailure(err);
      setTextError(failure.textError);
      setAnnouncement((a) => ({ ...a, status: "failed", message: failure.message }));
    }
  }

  async function handlePublish(event) {
    event.preventDefault();
    if (busy) return;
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

    // Step 2: publish one by one, in order, WITHOUT the automatic announcement.
    // Each request is all-or-nothing on the server.
    setPublishing(true);
    const doneCodes = new Map(); // uid -> code, for problems published in this run
    let failed = 0;
    let stoppedEarly = false;
    for (const card of pending) {
      const sent = sentByUid.get(card.uid);
      updateCard(card.uid, { status: "publishing", errors: {}, message: "" });
      try {
        const result = await createProblem(sent, card.inputsFile, card.outputsFile, { withAnnouncement: false });
        doneCodes.set(card.uid, result.problem.code);
        updateCard(card.uid, { status: "published", result });
      } catch (err) {
        if (err.status === 401) {
          // api.js already deleted the token. Keep the unsent text, and remember what is already live.
          saveDrafts(pending.filter((c) => !doneCodes.has(c.uid)).map((c) => sentByUid.get(c.uid)));
          const live = cards.filter((c) => c.status === "published").map((c) => c.result.problem.code);
          const codes = [...live, ...doneCodes.values()];
          if (codes.length > 0) savePendingAnnouncement(codes, announcementText.trim());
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

    if (failed === 0 && !stoppedEarly) {
      // Everything is live: post the single announcement for the whole batch, in form order.
      const codes = cards.map((c) => doneCodes.get(c.uid) ?? c.result.problem.code);
      await postAnnouncement(codes);
    } else if (stoppedEarly) {
      setTopError("Publishing stopped because of a connection or server problem. Problems already published are kept; click Publish again to retry the rest. The announcement is posted once all of them are published.");
    } else {
      setTopError(`${failed} problem${failed === 1 ? "" : "s"} could not be published. Fix the highlighted fields and click Publish again; published problems will not be sent twice. The announcement is posted once all of them are published.`);
    }
  }

  const publishedCodes = cards.filter((c) => c.status === "published").map((c) => c.result.problem.code);
  const messageBox = (
    <Field
      label="Announcement message (optional)"
      htmlFor="announcement-text"
      error={textError}
      hint={`Shown on the home page with the announcement for this batch. Plain text, max ${LIMITS.announcementTextChars} characters. Leave empty to use the standard wording.`}
    >
      <textarea id="announcement-text" rows={4} value={announcementText} maxLength={LIMITS.announcementTextChars}
        disabled={busy} onChange={(e) => setAnnouncementText(e.target.value)} />
      <div className="form-hint">{announcementText.length} / {LIMITS.announcementTextChars}</div>
    </Field>
  );

  if (sent) {
    return (
      <Roundbox title="Add problems">
        <div className="success-box" role="status">
          Published. The announcement &ldquo;{announcement.result.announcement.title}&rdquo; is now on the home page.{" "}
          <Link to="/">See the announcements</Link> &middot;{" "}
          <button type="button" className="btn" onClick={startNewBatch}>Add more problems</button>
        </div>
      </Roundbox>
    );
  }

  if (restoredMode) {
    return (
      <Roundbox title="Announcement">
        <p>
          Already published: <strong>{announcement.codes.join(", ")}</strong>. {announcement.message}
        </p>
        {messageBox}
        {announcement.status === "failed" && textError === "" && announcement.message && (
          <div className="form-hint">Post it now, or skip it if you do not want an announcement.</div>
        )}
        <div className="form-actions-row">
          <button type="button" className="btn btn-primary" disabled={sending} onClick={() => postAnnouncement(announcement.codes)}>
            {sending ? "Posting..." : "Post announcement"}
          </button>
          <button type="button" className="btn" disabled={sending} onClick={startNewBatch}>Skip announcement</button>
        </div>
      </Roundbox>
    );
  }

  return (
    <Roundbox title="Add problems">
      {hadDraft && publishedCount === 0 && (
        <div className="form-hint">Your text was restored after the session expired. Choose the files again for each problem.</div>
      )}

      <form className="admin-form" onSubmit={handlePublish} noValidate>
        <p className="required-note"><b>*</b> Required field</p>

        {cards.map((card, index) => (
          <ProblemCard
            key={card.uid}
            card={card}
            index={index}
            disabled={busy}
            onField={(name, value) => setField(card.uid, name, value)}
            onFile={(name, file) => updateCard(card.uid, { [name]: file })}
            onRemove={() => removeCard(card.uid)}
          />
        ))}

        <div className="form-actions-row">
          <button type="button" className="btn" onClick={addCard} disabled={busy || cards.length >= MAX_PROBLEMS}>
            + Add one more problem
          </button>
          {cards.length >= MAX_PROBLEMS && <span className="form-hint">Maximum {MAX_PROBLEMS} problems at a time.</span>}
        </div>

        <div className="announcement-box">
          <div className="announcement-box-title">Announcement for this batch</div>
          {messageBox}
          <div className="form-hint">
            One announcement is posted for all the problems above once every one of them is published.
          </div>
        </div>

        {topError && <div className="form-error form-error-flat" role="alert">{topError}</div>}
        {announcement.status === "failed" && announcement.message && (
          <div className="form-error form-error-flat" role="alert">
            The problems are published, but the announcement could not be posted. {announcement.message}
          </div>
        )}

        {allPublished ? (
          <button type="button" className="btn btn-primary" disabled={sending} onClick={() => postAnnouncement(publishedCodes)}>
            {sending ? "Posting announcement..." : announcement.status === "failed" ? "Retry announcement" : "Post announcement"}
          </button>
        ) : (
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {publishing ? "Publishing..." : `Publish ${pendingCount} problem${pendingCount === 1 ? "" : "s"}`}
          </button>
        )}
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