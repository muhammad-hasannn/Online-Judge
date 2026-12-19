import { Link, useSearchParams } from "react-router-dom";
import { listAnnouncements } from "../lib/api.js";
import { formatDate } from "../lib/format.js";
import useAsync from "../hooks/useAsync.js";
import Roundbox from "../components/Roundbox.jsx";
import Pagination from "../components/Pagination.jsx";
import { Empty, ErrorView, Loading } from "../components/StateViews.jsx";

const PAGE_SIZE = 5;

// The API sends no greeting or intro text, so the wording is built here.
function introText(problems) {
  if (problems.length === 1) return `A new problem on ${problems[0].topic} was added.`;
  return "New problems were added:";
}

function Post({ announcement }) {
  const { title, createdAt, problems, text } = announcement;
  return (
    <article className="post">
      <h2 className="post-title">{title}</h2>
      <div className="post-meta">by admin, {formatDate(createdAt)}</div>
      {problems.length > 0 && (
        <div className="post-body">
          <p className="post-text">{text && text.trim() ? text : introText(problems)}</p>
          <ul>
            {problems.map((p) => (
              <li key={p.code}>
                <Link to={`/problems/${p.code}`}>
                  {p.code} - {p.title}
                </Link>{" "}
                <span className="muted">({p.topic})</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}

export default function Home() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawPage = Number(searchParams.get("page"));
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;

  const { data, error, loading, reload } = useAsync(
    (signal) => listAnnouncements({ page, limit: PAGE_SIZE, signal }),
    [page]
  );

  function goToPage(n) {
    setSearchParams(n === 1 ? {} : { page: n });
    window.scrollTo(0, 0);
  }

  let content;
  if (loading) content = <Loading />;
  else if (error) content = <ErrorView error={error} onRetry={reload} />;
  else if (data.pagination.total === 0) content = <Empty>No announcements yet.</Empty>;
  else if (data.announcements.length === 0)
    content = (
      <Empty>
        This page is empty. <Link to="/">Go to the first page</Link>.
      </Empty>
    );
  else
    content = (
      <>
        {data.announcements.map((a) => (
          <Post key={a.id} announcement={a} />
        ))}
        <Pagination
          page={data.pagination.page}
          totalPages={data.pagination.totalPages}
          onChange={goToPage}
        />
      </>
    );

  return (
    <div className="columns">
      <div className="columns-main">
        <Roundbox title="Announcements">{content}</Roundbox>
      </div>
      <aside className="columns-side">
        <Roundbox title="About this judge">
          <ul className="plain-list">
            <li>Language: GNU G++17</li>
            <li>No registration needed: pick a problem and submit.</li>
            <li>Output must match exactly (trailing spaces and blank lines at the end are ignored).</li>
          </ul>
          <p>
            <Link to="/problemset">Browse the problemset &rarr;</Link>
          </p>
        </Roundbox>
      </aside>
    </div>
  );
}