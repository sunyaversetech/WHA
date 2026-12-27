import { CONTAINER, UNDER_HEADER } from "../Site2026/layout";

// Loading state for the event page: same full-bleed hero and two-column
// body as the real page, drawn with the design's shimmer blocks.
export default function EventDetailsSkeleton() {
  const block = "s26-sk rounded-2xl bg-[#E9EEF6]";
  return (
    <div aria-busy="true" aria-label="Loading event">
      <div className={`relative h-[520px] bg-wha-navy md:h-[640px] ${UNDER_HEADER}`}>
        <div className={`${CONTAINER} absolute inset-x-0 bottom-10 flex flex-col gap-4 md:bottom-14`}>
          <span className="s26-sk h-4 w-28 rounded-full bg-white/15" />
          <span className="s26-sk h-14 w-[min(640px,90%)] rounded-2xl bg-white/15 md:h-20" />
          <div className="flex gap-2.5">
            <span className="s26-sk h-10 w-44 rounded-full bg-white/15" />
            <span className="s26-sk h-10 w-36 rounded-full bg-white/15" />
          </div>
        </div>
      </div>
      <div className={`${CONTAINER} flex flex-col items-start gap-14 pt-10 lg:flex-row lg:pt-14`}>
        <div className="order-first flex w-full flex-col gap-4 rounded-[30px] bg-white p-7 shadow-[0_30px_80px_rgba(5,30,58,0.16)] lg:order-last lg:-mt-[140px] lg:w-[400px] lg:shrink-0">
          <span className={`${block} h-8 w-32`} />
          <span className={`${block} h-16 w-full`} />
          <span className={`${block} h-16 w-full`} />
          <span className="s26-sk h-[52px] w-full rounded-full bg-[#E9EEF6]" />
        </div>
        <div className="flex w-full flex-1 flex-col gap-4 pb-10">
          <span className={`${block} h-9 w-56`} />
          <span className={`${block} h-4 w-full`} />
          <span className={`${block} h-4 w-full`} />
          <span className={`${block} h-4 w-3/4`} />
          <span className={`${block} mt-8 h-[260px] w-full rounded-[28px]`} />
        </div>
      </div>
    </div>
  );
}
