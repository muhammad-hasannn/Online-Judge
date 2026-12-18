import { Link, useParams } from "react-router-dom";
import { getProblem } from "../lib/api.js";
import { formatMemoryLong, formatTimeLong, normalizeCode } from "../lib/format.js";
import useAsync from "../hooks/useAsync.js";
import SampleBox from "../components/SampleBox.jsx";
import { ErrorView, Loading } from "../components/StateViews.jsx";
import Roundbox from "../components/Roundbox.jsx";

// All problem text is plain text: shown with CSS pre-wrap, never as HTML.
function Section({ title, text }) {
  return (
    <section className="statement-section">
      <h3>{title}</h3>
      <div className="plain-text">{text}</div>
    </section>
  );
}

export default function Problem() {
  const params = useParams();
  const code = normalizeCode(params.code);

  const { data, error, loading, reload } = useAsync((signal) => getProblem(code, { signal }), [code]);

  if (loading) return <Loading />;

  if (error) {
    if (error.status === 404) {
      return (
        <Roundbox title="Problem not found">
          <p>There is no problem with code {code}.</p>
          <p>
            <Link to="/problemset">Back to the problemset</Link>
          </p>
        </Roundbox>
      );
    }
    return <ErrorView error={error} onRetry={reload} />;
  }

  const p = data.problem;

  return (
    <div className="problem-page">
      <div className="problem-header">
        <h1 className="problem-title">
          {p.code}. {p.title}
        </h1>
        <dl className="limits">
          <div><dt>time limit per test</dt><dd>{formatTimeLong(p.timeLimitMs)}</dd></div>
          <div><dt>memory limit per test</dt><dd>{formatMemoryLong(p.memoryLimitMB)}</dd></div>
          <div><dt>input</dt><dd>standard input</dd></div>
          <div><dt>output</dt><dd>standard output</dd></div>
        </dl>
        <div className="muted small">Topic: {p.topic}</div>
      </div>

      <div className="plain-text statement-main">{p.statement}</div>

      <Section title="Input" text={p.inputFormat} />
      <Section title="Output" text={p.outputFormat} />
      {p.constraints.trim() !== "" && <Section title="Constraints" text={p.constraints} />}

      <section className="statement-section">
        <h3>{p.samples.length === 1 ? "Example" : "Examples"}</h3>
        {p.samples.map((s, i) => (
          <div className="sample-pair" key={i}>
            <SampleBox label="Input" text={s.input} />
            <SampleBox label="Output" text={s.output} />
          </div>
        ))}
        <p className="muted small">Your output must match the expected output exactly.</p>
      </section>

      <div className="problem-actions">
        <Link className="btn btn-primary" to={`/submit/${p.code}`}>
          Submit code
        </Link>
        <Link className="btn" to="/problemset">
          Back to problemset
        </Link>
      </div>
    </div>
  );
}
