import { useEffect, useState } from "react";

const thisMinute = () => Math.floor(Date.now() / 60_000) * 60_000;

/** The time now, to the minute, so what is under way and which day is today stay right. */
export function useMinute(): Date {
  const [minute, setMinute] = useState(thisMinute);
  useEffect(() => {
    const timer = setInterval(() => setMinute(thisMinute()), 5_000);
    return () => clearInterval(timer);
  }, []);
  return new Date(minute);
}
