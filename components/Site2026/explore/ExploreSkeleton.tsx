// Loading placeholders for Explore (/search, /events, /deals). No hooks, so
// the route-level loading.tsx files can render them on the server too.

/** The card grid while results load. */
export function ExploreGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading results"
      className="grid grid-cols-[repeat(auto-fill,minmax(min(360px,100%),1fr))] gap-x-7 gap-y-9">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex flex-col gap-3">
          <div className="s26-sk aspect-[4/3] rounded-[22px]" />
          <div className="s26-sk h-5 w-[70%] rounded-[10px]" />
          <div className="s26-sk h-3.5 w-[45%] rounded-[7px]" />
        </div>
      ))}
    </div>
  );
}

/** The whole page while the route itself loads: title, filter bar and cards. */
export default function ExplorePageSkeleton() {
  return (
    <main className="s26-pg bg-wha-page text-wha-navy" aria-busy="true">
      <div className="mx-auto flex w-full max-w-[1520px] flex-col gap-7 px-[clamp(20px,4vw,64px)] pb-10 pt-6 md:pt-8">
        <div className="flex flex-col gap-3.5">
          <span className="font-label text-xs font-semibold uppercase tracking-[2px] text-wha-blue-dark">
            Explore · Loading
          </span>
          <div className="s26-sk h-[clamp(48px,7.4vw,120px)] w-[min(760px,85%)] rounded-[22px]" />
        </div>
        <div className="flex flex-wrap items-center gap-3 rounded-[34px] border border-[#E8EDF5] bg-white/85 p-2.5">
          <div className="s26-sk h-12 w-[280px] max-w-full rounded-[26px]" />
          <span className="flex-1" />
          <div className="s26-sk h-11 w-[150px] rounded-full" />
          <div className="s26-sk h-11 w-[110px] rounded-full" />
        </div>
        <ExploreGridSkeleton />
      </div>
    </main>
  );
}
