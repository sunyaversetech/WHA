import { CONTAINER } from "@/components/Site2026/layout";

// Loading state for a business page: same gallery, name row, section pills
// and two-column body as the real page, drawn with the design's shimmer.
export default function BusinessDetailsSkeleton() {
  const block = "s26-sk rounded-2xl bg-[#E9EEF6]";
  return (
    <div aria-busy="true" aria-label="Loading business" className="bg-wha-page">
      <div className={`${CONTAINER} flex flex-col gap-7 pt-4 md:pt-6`}>
        <div className="grid h-[300px] gap-3 md:h-[472px] md:grid-cols-[2fr_1fr_1fr] md:grid-rows-[230px_230px]">
          <span className={`${block} rounded-[28px] md:row-span-2`} />
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={`${block} hidden rounded-[22px] md:block`} />
          ))}
        </div>
        <div className="flex flex-col gap-3">
          <span className={`${block} h-12 w-[min(480px,80%)] md:h-16`} />
          <span className={`${block} h-4 w-64`} />
          <span className={`${block} h-4 w-48`} />
        </div>
        <span className="s26-sk h-[52px] w-[min(520px,100%)] rounded-[30px] bg-[#E9EEF6]" />
      </div>
      <div className={`${CONTAINER} pb-20 pt-6 lg:grid lg:grid-cols-[1fr_400px] lg:items-start lg:gap-14`}>
        <div className="flex flex-col gap-3">
          <span className={`${block} mb-2 h-8 w-40`} />
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={`${block} h-[84px] w-full rounded-[22px]`} />
          ))}
        </div>
        <div className="hidden flex-col gap-4 rounded-[30px] bg-white p-7 shadow-[0_30px_80px_rgba(5,30,58,0.12)] lg:flex">
          <span className={`${block} h-8 w-48`} />
          <span className={`${block} h-4 w-full`} />
          <span className={`${block} h-4 w-3/4`} />
          <span className={`${block} h-[180px] w-full`} />
        </div>
      </div>
    </div>
  );
}
