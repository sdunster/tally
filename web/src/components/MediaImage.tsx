import { useEffect, useRef, useState, type ComponentProps } from "react";

import { resolveApiUrl } from "../lib/api";
import { takeTurn } from "../lib/imageQueue";

/** Waits before trying again, about; after the last it stays blank. */
const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000];

type Props = Omit<
  ComponentProps<"img">,
  "src" | "loading" | "ref" | "onLoad" | "onError"
> & {
  /** As the API gives it, or an object URL. */
  src: string;
  /** Load it straight away, ahead of any that are waiting. */
  urgent?: boolean;
};

/**
 * One of the unit's images. It loads once it is nearly in view, a few at a time, and is
 * tried again if it fails (see lib/imageQueue.ts).
 */
export default function MediaImage(props: Props) {
  // Starts again for another picture.
  return <Loading key={props.src} {...props} />;
}

function Loading({ src, urgent = false, alt, ...props }: Props) {
  const image = useRef<HTMLImageElement>(null);
  const release = useRef<() => void>(undefined);
  const [attempt, setAttempt] = useState(0);
  // The attempt whose turn has come.
  const [started, setStarted] = useState(urgent ? 0 : -1);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (urgent) return;
    const queue = () => {
      release.current = takeTurn(() => setStarted(attempt));
    };
    // What it is in, as an image has no size until it has something to show.
    const box = image.current?.parentElement;
    let observer: IntersectionObserver | undefined;
    if (box && typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          observer?.disconnect();
          queue();
        },
        { rootMargin: "300px" },
      );
      observer.observe(box);
    } else queue();
    return () => {
      observer?.disconnect();
      release.current?.();
      release.current = undefined;
    };
  }, [attempt, urgent]);

  useEffect(() => {
    if (!failed || attempt >= RETRY_DELAYS_MS.length) return;
    // Spread out, so that those refused together don't all come back together.
    const wait = RETRY_DELAYS_MS[attempt] * (0.75 + Math.random() / 2);
    const timer = setTimeout(() => {
      setFailed(false);
      setAttempt(attempt + 1);
      if (urgent) setStarted(attempt + 1);
    }, wait);
    return () => clearTimeout(timer);
  }, [failed, attempt, urgent]);

  return (
    <img
      // A new element, or the browser wouldn't ask for it again.
      key={attempt}
      ref={image}
      alt={alt}
      src={started === attempt ? resolveApiUrl(src) : undefined}
      onLoad={() => release.current?.()}
      onError={() => {
        release.current?.();
        setFailed(true);
      }}
      {...props}
    />
  );
}
