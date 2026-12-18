import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { isLoggedIn, login } from "../lib/api.js";
import Roundbox from "../components/Roundbox.jsx";

export default function AdminLogin() {
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  // Already logged in: go straight to the dashboard.
  if (isLoggedIn() && !submitting) return <Navigate to="/admin/me" replace />;

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    if (!username.trim() || !password) {
      setError("Username and password are required.");
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      await login({ username: username.trim(), password }); // api.js saves the token
      navigate("/admin/me", { replace: true });
    } catch (err) {
      // 400 VALIDATION_ERROR and 401 INVALID_CREDENTIALS both carry a ready-to-show message
      setError(err.kind === "network" ? "Cannot reach the server. Please try again." : err.message);
      setSubmitting(false);
    }
  }

  return (
    <div className="login-wrap">
      <Roundbox title="Admin login">
        {location.state && location.state.expired && (
          <div className="form-error form-error-flat" role="alert">
            Your session has expired. Please log in again.
          </div>
        )}
        <form onSubmit={handleSubmit} className="login-form">
          <div className="field">
            <label htmlFor="username">Username</label>
            <input
              id="username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              autoFocus
              disabled={submitting}
            />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              disabled={submitting}
            />
          </div>
          {error && (
            <div className="form-error form-error-flat" role="alert">
              {error}
            </div>
          )}
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? "Logging in..." : "Log in"}
          </button>
        </form>
      </Roundbox>
    </div>
  );
}
