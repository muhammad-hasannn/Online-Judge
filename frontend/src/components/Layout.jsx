import { useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { isLoggedIn, PROBLEM_CODE_PATTERN } from "../lib/api.js";
import ErrorBoundary from "./ErrorBoundary.jsx";
import Logo from "./Logo.jsx";

const MENU = [
  { to: "/", label: "Home", end: true },
  { to: "/problemset", label: "Problemset" },
  { to: "/submit", label: "Submit" },
  { to: "/status", label: "Status" },
];

export default function Layout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [query, setQuery] = useState("");

  // Search box: a problem code opens that problem, anything else filters the problemset.
  function handleSearch(event) {
    event.preventDefault();
    const text = query.trim();
    if (!text) return;
    const code = text.toUpperCase();
    if (PROBLEM_CODE_PATTERN.test(code)) navigate(`/problems/${code}`);
    else navigate(`/problemset?q=${encodeURIComponent(text)}`);
    setQuery("");
  }

  return (
    <div className="site">
      <header className="site-header">
        <div className="site-header-top">
          <Link to="/" className="logo">
            <Logo />
            <span className="logo-text">
              Online <span>Judge</span>
            </span>
          </Link>
          <div className="header-links">
            {isLoggedIn() ? (
              <Link to="/admin/me">Admin dashboard</Link>
            ) : (
              <Link to="/admin/login">Admin login</Link>
            )}
          </div>
        </div>

        <nav className="menu">
          <ul>
            {MENU.map((item) => (
              <li key={item.to}>
                <NavLink to={item.to} end={item.end}>
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
          <form className="search" onSubmit={handleSearch} role="search">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Code, title or topic"
              aria-label="Search problems"
            />
            <button type="submit">Search</button>
          </form>
        </nav>
      </header>

      <main className="site-main">
        {/* key = path, so a crashed page recovers when the user navigates elsewhere */}
        <ErrorBoundary key={location.pathname}>
          <Outlet />
        </ErrorBoundary>
      </main>

      <footer className="site-footer">
        Online Judge &middot; C++17 only &middot; Backend: Muhammad Hasan &middot; Frontend: Teammate
      </footer>
    </div>
  );
}
