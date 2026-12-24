/** What the meeting screens share: messages, re-reading, text size and single keys. */
import { useEffect, useRef, useState } from "react";

import type { MeetingSession } from "./session";
import { nowSeconds } from "./time";

const POLL_MS = 10_000;

export function useMessage(): [string | null, (message: string) => void] {
  const [message, setMessage] = useState<{ text: string } | null>(null);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 6000);
    return () => clearTimeout(timer);
  }, [message]);
  return [message?.text ?? null, (text) => setMessage({ text })];
}

/** Others change what is open from their phones, so read it again now and then. */
export function usePolling(
  session: Pick<MeetingSession, "refresh" | "stopReading">,
  enabled: boolean,
) {
  useEffect(() => {
    if (!enabled) return;
    const tick = () => {
      if (document.visibilityState === "visible") session.refresh();
    };
    const timer = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      session.stopReading();
    };
  }, [session, enabled]);
}

/** Closing the tab with notes that haven't saved asks first. */
export function useUnsavedWarning(session: MeetingSession) {
  useEffect(() => {
    const ask = (e: BeforeUnloadEvent) => {
      if (session.drafts.size > 0) e.preventDefault();
    };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [session]);
}

/** The time now, kept to the second. */
export function useNow(): number {
  const [now, setNow] = useState(() => nowSeconds());
  useEffect(() => {
    const timer = setInterval(() => setNow(nowSeconds()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

const TEXT_SIZE_KEY = "tally:meeting-text-size";

/** Text size in steps, kept on this computer: what suits depends on the room. */
export function useTextSize(): [number, (size: number) => void] {
  const [size, setSize] = useState(
    () => Number(localStorage.getItem(TEXT_SIZE_KEY)) || 0,
  );
  useEffect(() => {
    // Everything here is sized in rem, so this scales the whole screen together.
    const root = document.documentElement;
    root.style.fontSize = `${100 + size * 12.5}%`;
    return () => {
      root.style.fontSize = "";
    };
  }, [size]);
  return [
    size,
    (next) => {
      const bounded = Math.min(8, Math.max(-2, next));
      localStorage.setItem(TEXT_SIZE_KEY, String(bounded));
      setSize(bounded);
    },
  ];
}

export function toggleFullScreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.();
}

/** Single keys, while nothing is being typed in and no dialog is open. */
export function useShortcuts(shortcuts: Record<string, () => unknown>) {
  const latest = useRef(shortcuts);
  useEffect(() => {
    latest.current = shortcuts;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.defaultPrevented) return;
      if ((e.target as Element).closest("input, textarea, select")) return;
      if (document.querySelector("dialog[open]")) return;
      const shortcut = latest.current[(e.altKey ? "Alt+" : "") + e.key];
      if (!shortcut) return;
      e.preventDefault();
      shortcut();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
