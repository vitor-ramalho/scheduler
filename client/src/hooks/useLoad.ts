import { useCallback, useEffect, useState } from "react";

export type LoadStatus = "loading" | "error" | "ok";

/** Runs a fetch into state, tracking loading/error. `load(true)` refreshes quietly (no spinner, errors ignored). */
export function useLoad<T>(fetcher: () => Promise<T>, initial: T) {
  const [data, setData] = useState<T>(initial);
  const [status, setStatus] = useState<LoadStatus>("loading");
  const load = useCallback(async (quiet = false) => {
    if (!quiet) setStatus("loading");
    try {
      setData(await fetcher());
      setStatus("ok");
    } catch (err) {
      console.error(err);
      if (!quiet) setStatus("error");
    }
  }, [fetcher]);
  useEffect(() => { load(); }, [load]);
  return { data, setData, status, load };
}
