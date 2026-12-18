import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { getSubmission, listSubmissions, PROBLEM_CODE_PATTERN } from "../lib/api.js";
import { normalizeCode } from "../lib/format.js";
import { clearMine, getMine } from "../lib/myHistory.js";
import useAsync from "../hooks/useAsync.js";
import Roundbox from "../components/Roundbox.jsx";
import Pagination from "../components/Pagination.jsx";
import SubmissionsTable from "../components/SubmissionsTable.jsx";
import { ErrorView, Loading } from "../components/StateViews.jsx";

const ALL_PAGE_SIZE = 20;
const MINE_PAGE_SIZE = 10;

function pageFrom(searchParams) {
  const n = Number(searchParams.get("page"));
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

/** Everyone's submissions, newest first, optional filter by problem code. */
function AllTab({ searchParams, setSearchParams }) {
  const page = pageFrom(searchParams);
  const problem = searchParams.get("problem") || "";
  const [filterText, setFilterText] = useState(problem);
  const [filterError, setFilterError] = useState("");

  const { data, error, loading, reload } = useAsync(
    (signal) => listSubmissions({ page, limit: ALL_PAGE_SIZE, problemCode: problem, signal }),
    [page, problem]
  );

  function applyFilter(event) {
    event.preventDefault();
    const code = normalizeCode(filterText);
    if (code && !PROBLEM_CODE_PATTERN.test(code)) {
      setFilterError("Use a code like AB101.");
      return;
    }
    setFilterError("");
    setSearchParams(code ? { problem: code } : {});
  }

  function clearFilter() {
    setFilterText("");
    setFilterError("");
    setSearchParams({});
  }

  function goToPage(n) {
    const next = {};
    if (problem) next.problem = problem;
    if (n > 1) next.page = n;
    setSearchParams(next);
    window.scrollTo(0, 0);
  }

  return (
    <>
      <form className="filter-row filter-inline" onSubmit={applyFilter}>
        <input
          type="text"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder="Problem code, e.g. AB101"
          aria-label="Filter by problem code"
          maxLength={5}
        />
        <button type="submit">Filter</button>
        {problem && (
          <button type="button" onClick={clearFilter}>
            Clear
          </button>
        )}
        <button type="button" onClick={reload}>
          Refresh
        </button>
        {filterError && <span className="form-error-inline">{filterError}</span>}
      </form>

      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorView error={error} onRetry={reload} />
      ) : (
        <>
          <SubmissionsTable
            rows={data.submissions}
            emptyText={problem ? `No submissions for ${problem}.` : "No submissions yet."}
          />
          <Pagination
            page={data.pagination.page}
            totalPages={data.pagination.totalPages}
            onChange={goToPage}
          />
        </>
      )}
    </>
  );
}

/** Submissions this browser created. Ids come from localStorage; results come from the API. */
function MineTab({ searchParams, setSearchParams }) {
  const [entries, setEntries] = useState(getMine);
  const page = pageFrom(searchParams);
  const totalPages = Math.max(1, Math.ceil(entries.length / MINE_PAGE_SIZE));
  const idsKey = entries.map((e) => e.id).join(",");

  const { data, error, loading, reload } = useAsync(
    async (signal) => {
      const slice = entries.slice((page - 1) * MINE_PAGE_SIZE, page * MINE_PAGE_SIZE);
      return Promise.all(
        slice.map((e) =>
          getSubmission(e.id, { signal })
            .then((r) => r.submission)
            .catch((err) => {
              if (err.kind === "aborted") throw err;
              // Could not load this one: keep a placeholder row instead of failing the whole page.
              return { id: e.id, problemCode: e.problemCode, createdAt: e.createdAt, status: "unavailable" };
            })
        )
      );
    },
    [page, idsKey]
  );

  function handleClear() {
    if (!window.confirm("Remove your submission history from this browser?")) return;
    clearMine();
    setEntries([]);
    setSearchParams({ tab: "mine" });
  }

  function goToPage(n) {
    setSearchParams(n > 1 ? { tab: "mine", page: n } : { tab: "mine" });
    window.scrollTo(0, 0);
  }

  if (entries.length === 0) {
    return <p className="muted">You have not submitted anything from this browser yet.</p>;
  }

  return (
    <>
      <div className="filter-row filter-inline">
        <button type="button" onClick={reload}>
          Refresh
        </button>
        <button type="button" onClick={handleClear}>
          Clear history
        </button>
        <span className="muted small">Saved in this browser only (latest 50).</span>
      </div>

      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorView error={error} onRetry={reload} />
      ) : (
        <>
          <SubmissionsTable rows={data} />
          <Pagination page={Math.min(page, totalPages)} totalPages={totalPages} onChange={goToPage} />
        </>
      )}
    </>
  );
}

export default function Status() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get("tab") === "mine" ? "mine" : "all";

  return (
    <Roundbox title="Status">
      <div className="tabs">
        <button
          type="button"
          className={tab === "all" ? "tab active" : "tab"}
          onClick={() => setSearchParams({})}
        >
          All submissions
        </button>
        <button
          type="button"
          className={tab === "mine" ? "tab active" : "tab"}
          onClick={() => setSearchParams({ tab: "mine" })}
        >
          My submissions
        </button>
      </div>

      {tab === "all" ? (
        <AllTab searchParams={searchParams} setSearchParams={setSearchParams} />
      ) : (
        <MineTab searchParams={searchParams} setSearchParams={setSearchParams} />
      )}
    </Roundbox>
  );
}
