"use client";

import { useEffect, useRef } from "react";

// Plays a scene's beats once when it scrolls into view. Elements inside carry data-beat (fade in on their beat),
// data-draw (an arrow drawing along its direction), data-lifeline and data-stamp, timed by the CSS variable --b.
// The static page is the default: motion is only armed here, with JavaScript and without prefers-reduced-motion, so
// link previews, readers without JS and reduced-motion visitors always see the finished scene.
export function MotionScene({
  children,
  className = "",
  replay,
  threshold = 0.3,
}: {
  children: React.ReactNode;
  className?: string;
  /** Label for a replay control; omitted, the scene plays once. */
  replay?: string;
  threshold?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    el.dataset.motion = "armed";
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          el.dataset.motion = "play";
          io.disconnect();
        }
      },
      { threshold },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);

  const again = () => {
    const el = ref.current;
    if (!el) return;
    el.dataset.motion = "armed";
    requestAnimationFrame(() => requestAnimationFrame(() => (el.dataset.motion = "play")));
  };

  return (
    <div ref={ref} className={`group/scene ${className}`}>
      {children}
      {replay && (
        <button
          type="button"
          onClick={again}
          className="mt-3 hidden min-h-11 items-center gap-2 text-small font-semibold underline decoration-1 underline-offset-4 group-data-[motion]/scene:inline-flex hover:decoration-2"
        >
          <svg aria-hidden viewBox="0 0 16 16" className="size-4">
            <path d="M3 8a5 5 0 1 0 1.5-3.6M3 2.5v2.5h2.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {replay}
        </button>
      )}
    </div>
  );
}
