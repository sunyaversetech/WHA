"use client";
import { useEffect, useState } from "react";

/** The current time in ms, refreshed every `everyMs` (default 30 seconds). */
export function useNow(everyMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}
