"use client";
// Moving hero backgrounds: a fading image carousel and a muted looping video.
// Both have a pause button (anything that moves for over five seconds needs
// one) and stay still for visitors who ask for reduced motion.
import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const subscribe = (onChange: () => void) => {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
};
const useReducedMotion = () =>
  useSyncExternalStore(subscribe, () => window.matchMedia("(prefers-reduced-motion: reduce)").matches, () => false);

const controlClass =
  "grid size-10 place-items-center rounded-full border border-white/40 bg-black/45 text-white backdrop-blur-sm transition hover:bg-black/65 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white";

function PauseIcon({ paused }: { paused: boolean }) {
  return paused ? (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="currentColor">
      <path d="M8 5v14l11-7z" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="currentColor">
      <path d="M7 5h4v14H7zM13 5h4v14h-4z" />
    </svg>
  );
}

export function HeroCarousel({ images, alt }: { images: string[]; alt: string }) {
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(0);
  // null until the visitor presses play/pause: then it plays unless they asked for reduced motion.
  const [wanted, setWanted] = useState<boolean | null>(null);
  const [hovering, setHovering] = useState(false);
  const playing = wanted ?? !reduced;
  const count = images.length;

  useEffect(() => {
    if (count < 2 || !playing || hovering) return;
    const t = window.setInterval(() => setIndex((i) => (i + 1) % count), 5500);
    return () => window.clearInterval(t);
  }, [count, playing, hovering]);

  return (
    <div className="absolute inset-0" onMouseEnter={() => setHovering(true)} onMouseLeave={() => setHovering(false)}>
      {images.map((src, i) => (
        <Image
          key={src + i}
          src={src}
          alt={i === index ? alt : ""}
          fill
          sizes="100vw"
          priority={i === 0}
          className="object-cover transition-opacity duration-1000 ease-out"
          style={{ opacity: i === index ? 1 : 0 }}
        />
      ))}
      {count > 1 ? (
        <div className="absolute right-4 bottom-4 z-20 flex items-center gap-2">
          <button type="button" className={controlClass} aria-label="Previous picture" onClick={() => setIndex((i) => (i - 1 + count) % count)}>
            <span aria-hidden="true">‹</span>
          </button>
          <button
            type="button"
            className={controlClass}
            aria-label={playing ? "Pause slideshow" : "Play slideshow"}
            onClick={() => setWanted(!playing)}>
            <PauseIcon paused={!playing} />
          </button>
          <button type="button" className={controlClass} aria-label="Next picture" onClick={() => setIndex((i) => (i + 1) % count)}>
            <span aria-hidden="true">›</span>
          </button>
          <span className="sr-only" aria-live="polite">
            Picture {index + 1} of {count}
          </span>
        </div>
      ) : null}
    </div>
  );
}

export function HeroVideo({ src, poster }: { src: string; poster: string | null }) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLVideoElement>(null);
  // null until the visitor presses the button: then plays unless they asked for reduced motion.
  const [wanted, setWanted] = useState<boolean | null>(null);
  const playing = wanted ?? !reduced;

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (playing) void v.play().catch(() => setWanted(false));
    else v.pause();
  }, [playing]);

  return (
    <div className="absolute inset-0">
      <video
        ref={ref}
        src={src}
        poster={poster ?? undefined}
        muted
        loop
        playsInline
        preload="metadata"
        aria-hidden="true"
        className="absolute inset-0 size-full object-cover"
      />
      <div className="absolute right-4 bottom-4 z-20">
        <button
          type="button"
          className={controlClass}
          aria-label={playing ? "Pause background video" : "Play background video"}
          onClick={() => setWanted(!playing)}>
          <PauseIcon paused={!playing} />
        </button>
      </div>
    </div>
  );
}

/** A row that scrolls sideways (snap), with previous/next buttons. */
export function SnapRow({ children, label }: { children: React.ReactNode; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (dir: 1 | -1) => {
    const el = ref.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: "smooth" });
  };
  const btn =
    "grid size-11 place-items-center rounded-full border border-[var(--c-line)] bg-[var(--c-bg)] text-[var(--c-text)] transition hover:border-[var(--c-text)] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[var(--c-btn-bg)]";
  return (
    <div>
      <div
        ref={ref}
        role="region"
        aria-label={label}
        tabIndex={0}
        className="flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-2 [scrollbar-width:thin]">
        {children}
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={btn} aria-label="Scroll back" onClick={() => move(-1)}>
          <span aria-hidden="true">‹</span>
        </button>
        <button type="button" className={btn} aria-label="Scroll forward" onClick={() => move(1)}>
          <span aria-hidden="true">›</span>
        </button>
      </div>
    </div>
  );
}
