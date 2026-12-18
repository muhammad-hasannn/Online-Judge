import { Link, useSearchParams } from "react-router-dom";
import { formatTimeLimit, listProblems } from "../lib/api.js";
import { formatDay } from "../lib/format.js";
import useAsync from "../hooks/useAsync.js";
import Roundbox from "../components/Roundbox.jsx";
import { Empty, ErrorView, Loading } from "../components/StateViews.jsx";

export default function Problemset() {
  const [searchParams, setSearchParams] = useSearchParams();
  const q = searchParams.get("q") || "";

  const { data, error, loading, reload } = useAsync((signal) => listProblems({ signal }), []);

  function setQuery(value) {
    setSearchParams(value ? { q: value } : {}, { replace: true });
  }

  let content;
  if (loading) content = <Loading />;
  else if (error) content = <ErrorView error={error} onRetry={reload} />;
  else if (data.problems.length === 0) content = <Empty>No problems yet.</Empty>;
  else {
    // The server has no search endpoint, so filter the loaded list here.
    const needle = q.trim().toLowerCase();
    const rows = needle
      ? data.problems.filter((p) =>
          [p.code, p.title, p.topic].some((field) => field.toLowerCase().includes(needle))
        )
      : data.problems;

    content =
      rows.length === 0 ? (
        <Empty>No problems match &lsquo;{q.trim()}&rsquo;.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>#</th>
                <th className="left">Name</th>
                <th>Limits</th>
                <th>Added</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.code}>
                  <td>
                    <Link to={`/problems/${p.code}`}>{p.code}</Link>
                  </td>
                  <td className="left">
                    <Link to={`/problems/${p.code}`}>{p.title}</Link>
                    <div className="muted small">{p.topic}</div>
                  </td>
                  <td className="nowrap">
                    {formatTimeLimit(p.timeLimitMs)} / {p.memoryLimitMB} MB
                  </td>
                  <td className="nowrap">{formatDay(p.createdAt)}</td>
                  <td>
                    <Link className="btn" to={`/submit/${p.code}`}>
                      Submit
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }

  return (
    <Roundbox title="Problemset">
      <div className="filter-row">
        <input
          type="text"
          value={q}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by code, title or topic"
          aria-label="Filter problems"
        />
      </div>
      {content}
    </Roundbox>
  );
}
