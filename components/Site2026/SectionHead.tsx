import Link from "next/link";
import { ArrowRight } from "./icons";

// The design's section heading: a mono eyebrow over a big display h2, with
// an optional "See all" link on the right.
export default function SectionHead({
  eyebrow,
  title,
  id,
  seeAll,
  dark = false,
  className = "",
}: {
  eyebrow: string;
  title: string;
  id?: string;
  seeAll?: { href: string; label?: string };
  dark?: boolean;
  className?: string;
}) {
  return (
    <div className={`s26-rv flex items-end gap-6 ${className}`}>
      <div className="flex flex-1 flex-col gap-3">
        <span
          className={`font-label text-xs font-semibold uppercase tracking-[2px] ${dark ? "text-[#9DB6E3]" : "text-wha-blue-dark"}`}>
          {eyebrow}
        </span>
        <h2
          id={id}
          className={`m-0 font-display text-[clamp(34px,4vw,56px)] font-extrabold leading-none tracking-[-0.03em] ${dark ? "text-white" : "text-wha-navy"}`}>
          {title}
        </h2>
      </div>
      {seeAll && (
        <Link
          href={seeAll.href}
          className="s26-lift flex shrink-0 items-center gap-2 text-[15px] font-bold text-wha-blue-dark hover:text-wha-navy">
          {seeAll.label ?? "See all"} <ArrowRight />
        </Link>
      )}
    </div>
  );
}
