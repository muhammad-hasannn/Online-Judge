// The three "not success" views every data page needs: loading, error, empty.

export function Loading({ text = "Loading..." }) {
  return (
    <div className="state-view" role="status">
      <span className="spinner" aria-hidden="true" /> {text}
    </div>
  );
}

/** Turns an ApiError into a friendly sentence. Logic never depends on the message text. */
function friendlyMessage(error) {
  if (!error) return "Something went wrong.";
  if (error.kind === "network") return "Cannot reach the server. Check your connection and try again.";
  if (error.status >= 500) return "Something went wrong on our side. Please try again.";
  return error.message || "Something went wrong.";
}

export function ErrorView({ error, onRetry }) {
  return (
    <div className="state-view state-error" role="alert">
      <p>{friendlyMessage(error)}</p>
      {onRetry && (
        <button type="button" className="btn" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}

export function Empty({ children }) {
  return <div className="state-view state-empty">{children}</div>;
}
