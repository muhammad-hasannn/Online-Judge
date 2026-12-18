import { useCallback, useEffect, useState } from "react";

/**
 * Runs an async loader and tracks loading / error / data.
 *
 *   const { data, error, loading, reload } = useAsync((signal) => listProblems({ signal }), []);
 *
 * - `loader` receives an AbortSignal. The request is cancelled when the page
 *   unmounts or when `deps` change, so stale responses never overwrite new ones.
 * - `reload()` runs the loader again (used by the Retry button).
 */
export default function useAsync(loader, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ data: null, error: null, loading: true });

    loader(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ data, error: null, loading: false });
      })
      .catch((error) => {
        if (controller.signal.aborted || error.kind === "aborted") return;
        setState({ data: null, error, loading: false });
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { ...state, reload };
}

