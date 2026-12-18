import { useEffect, useState } from "react";
import { isTerminalStatus, pollSubmission } from "../lib/api.js";

/**
 * Follows one submission until it is judged (or polling gives up).
 * The actual loop (1 s interval, retries, 2 min ceiling) lives in api.js.
 *
 *   const { submission, error, finished, retry } = useSubmissionPolling(id);
 *
 * - `submission` is null until the first answer arrives.
 * - `error` is an ApiError: kind "timeout" = still queued, 404 = wrong id, "network" = server unreachable.
 * - `finished` is true once the status is completed/error, or polling stopped with an error.
 * - `retry()` starts polling again (used by the "Check again" button).
 * - The loop is cancelled automatically when the page is left.
 */
export default function useSubmissionPolling(id) {
  const [state, setState] = useState({ submission: null, error: null });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!id) return undefined;
    const controller = new AbortController();
    setState((s) => ({ ...s, error: null }));

    pollSubmission(id, {
      signal: controller.signal,
      onUpdate: (submission) => setState({ submission, error: null }),
    }).catch((error) => {
      if (error.kind === "aborted") return; // page left: ignore
      setState((s) => ({ ...s, error }));
    });

    return () => controller.abort();
  }, [id, tick]);

  // Ignore a leftover submission from a previous id.
  const submission = state.submission && state.submission.id === id ? state.submission : null;
  const error = id ? state.error : null;
  const finished = Boolean(error) || (submission !== null && isTerminalStatus(submission.status));

  return { submission, error, finished, retry: () => setTick((n) => n + 1) };
}
