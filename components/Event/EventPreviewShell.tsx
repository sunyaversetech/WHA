import { CONTAINER, UNDER_HEADER } from "../Site2026/layout";

// Shown while the real event data loads, built from whatever the search
// card already had (seeded into React Query under the ["eventPreview", slug]
// key). Mirrors the real page's full-bleed hero closely enough that swapping
// to EventDetailPage's own markup once the real data arrives doesn't jump
// around, but isn't trying to be pixel-identical — it's a loading state.
export type EventPreview = {
  title: string;
  venue: string;
  dateLabel: string;
  previewImageSrc: string;
};

export default function EventPreviewShell({
  preview,
}: {
  preview: EventPreview;
}) {
  return (
    <div aria-busy="true">
      <section
        className={`relative h-[520px] overflow-hidden bg-wha-navy text-white md:h-[640px] ${UNDER_HEADER}`}>
        {/* Plain <img>, not next/image — this exact URL (same size/format
           Next's optimizer already picked for the card) is what's actually
           sitting in the browser's image cache, so this paints instantly
           with no network request at all. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={preview.previewImageSrc}
          alt={preview.title}
          className="absolute inset-0 h-full w-full object-cover"
        />
        <span
          aria-hidden="true"
          className="absolute inset-0 bg-[linear-gradient(180deg,rgba(5,30,58,0.25)_0%,rgba(5,30,58,0.2)_40%,rgba(5,30,58,0.92)_100%)]"
        />
        <div className={`${CONTAINER} absolute inset-x-0 bottom-10 flex flex-col gap-4 md:bottom-14`}>
          <h1 className="m-0 max-w-[1000px] font-display text-[clamp(40px,7vw,96px)] font-extrabold leading-[0.95] tracking-[-0.04em]">
            {preview.title}
          </h1>
          <ul className="m-0 flex list-none flex-wrap gap-2.5 p-0">
            {[preview.dateLabel, preview.venue].filter(Boolean).map((t) => (
              <li
                key={t}
                className="flex h-10 items-center rounded-full bg-white/[0.14] px-4 text-sm font-bold backdrop-blur-[10px]">
                {t}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
