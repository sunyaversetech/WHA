import Link from "next/link";
import Image from "next/image";
import SaveButton from "./SaveButton";
import { ArrowRight, PinIcon } from "../icons";

// The Explore grid card: white rounded tile, 16:11 photo with a glass
// "EVENT · CATEGORY" tag, an eyebrow line, title, place line and a price row
// with the round arrow that turns on hover.

export type ExploreCardProps = {
  href: string;
  title: string;
  image: string | null;
  kindLabel: string;
  category?: string;
  eyebrow?: string;
  place?: string;
  /** Show the map-pin icon before `place` (events and deals; off for ratings). */
  pin?: boolean;
  price?: string;
  badge?: string | null;
  save?: { id: string; kind: "Event" | "User" | "Deal" };
  priority?: boolean;
};

export default function ExploreCard({
  href,
  title,
  image,
  kindLabel,
  category,
  eyebrow,
  place,
  pin = true,
  price,
  badge,
  save,
  priority,
}: ExploreCardProps) {
  return (
    <article className="s26-ecard flex w-full flex-col">
      <Link href={href} className="flex w-full flex-1 flex-col text-left text-wha-navy hover:text-wha-navy">
        <span className="s26-lazy relative block aspect-[16/11] overflow-hidden rounded-[22px]">
          {image && (
            <Image
              src={image}
              alt={title}
              fill
              priority={priority}
              sizes="(max-width: 760px) 100vw, (max-width: 1200px) 50vw, 420px"
              className="s26-zoom object-cover"
            />
          )}
          <span
            aria-hidden="true"
            className="absolute inset-0 bg-[linear-gradient(180deg,rgba(5,30,58,0)_60%,rgba(5,30,58,0.45)_100%)]"
          />
          <span className="absolute bottom-3.5 left-3.5 flex h-[30px] max-w-[calc(100%-28px)] items-center truncate rounded-full border border-white/35 bg-white/20 px-3 font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-white backdrop-blur-[12px]">
            {kindLabel}
            {category ? ` · ${category}` : ""}
          </span>
          {badge && (
            <span className="absolute left-3.5 top-3.5 flex h-[30px] items-center rounded-full bg-white px-3 text-xs font-bold text-wha-navy">
              {badge}
            </span>
          )}
        </span>
        <span className="flex flex-col gap-2 px-3 pb-[18px] pt-5">
          {eyebrow && (
            <span className="font-label text-xs font-semibold uppercase tracking-[1px] text-wha-blue-dark">
              {eyebrow}
            </span>
          )}
          <h3 className="s26-clamp2 m-0 font-display text-2xl font-bold leading-[1.15] tracking-[-0.015em]">
            {title}
          </h3>
          {place && (
            <span className="flex items-center gap-1.5 text-sm text-wha-muted">
              {pin && <PinIcon className="shrink-0" />}
              <span className="truncate">{place}</span>
            </span>
          )}
        </span>
        <span className="mx-3 mb-1.5 mt-auto flex items-center gap-3 border-t border-[#EEF1F6] pt-4">
          <span className="flex-1 font-display text-[19px] font-extrabold tracking-[-0.01em]">{price || "\u00A0"}</span>
          <span
            aria-hidden="true"
            className="s26-go flex h-[46px] w-[46px] items-center justify-center rounded-full border-[1.5px] border-[#E3E9F2] text-wha-navy">
            <ArrowRight />
          </span>
        </span>
      </Link>
      {save && <SaveButton id={save.id} kind={save.kind} title={title} className="right-[22px] top-[22px] h-11 w-11" />}
    </article>
  );
}
