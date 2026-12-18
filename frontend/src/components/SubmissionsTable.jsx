import { Link } from "react-router-dom";
import { formatRuntime } from "../lib/api.js";
import { formatDate } from "../lib/format.js";
import VerdictCell from "./VerdictCell.jsx";
import { Empty } from "./StateViews.jsx";

/** Works for list rows and for full submissions (it only uses the shared fields). */
export default function SubmissionsTable({ rows, emptyText = "No submissions yet." }) {
  if (rows.length === 0) return <Empty>{emptyText}</Empty>;

  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            <th>#</th>
            <th>When</th>
            <th>Problem</th>
            <th>Verdict</th>
            <th>Time</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.id}>
              <td>
                <Link to={`/submissions/${s.id}`}>{s.id.slice(-8)}</Link>
              </td>
              <td className="nowrap">{formatDate(s.createdAt)}</td>
              <td>
                <Link to={`/problems/${s.problemCode}`}>{s.problemCode}</Link>
              </td>
              <td className="left">
                <VerdictCell submission={s} />
              </td>
              <td className="nowrap">{s.status === "unavailable" ? "-" : formatRuntime(s.runtimeMs)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
