import Link from "next/link";
import Image from "next/image";
import SaveButton from "./SaveButton";

// The design's tall "poster" card (4:5 photo, price on the photo, title and
// two meta lines underneath) used for This weekend, Services and More like
// this. Server-renderable; only the heart is a client component.

export type PosterCardProps = {
  href: string;
  title: string;
  image: string | null;
  sub?: string;
  sub2?: string;
  price?: string;
  badge?: string | null;
  save?: { id: string; kind: "Event" | "User" | "Deal" };
  /** Heading level for the title inside a list (defaults to h3). */
  as?: "h2" | "h3";
  sizes?: string;
};

export default function PosterCard({
  href,
  title,
  image,
  sub,
  sub2,
  price,
  badge,
  save,
  as: H = "h3",
  sizes = "(max-width: 620px) 100vw, (max-width: 980px) 50vw, 300px",
}: PosterCardProps) {
  return (
    <article className="s26-card relative">
      <Link href={href} className="flex flex-col gap-2.5 text-wha-navy hover:text-wha-navy">
        <span className="s26-lazy relative block aspect-[4/5] w-full overflow-hidden rounded-[22px]">
          {image && (
            <Image src={image} alt={title} fill sizes={sizes} className="s26-zoom object-cover" />
          )}
          <span
            aria-hidden="true"
            className="absolute inset-0 bg-[linear-gradient(180deg,rgba(5,30,58,0)_55%,rgba(5,30,58,0.55)_100%)]"
          />
          {badge && (
            <span className="absolute left-3 top-3 flex h-[26px] items-center rounded-full bg-white px-2.5 text-xs font-bold text-wha-navy">
              {badge}
            </span>
          )}
          {price && (
            <span className="absolute bottom-3 left-3.5 text-[13px] font-bold text-white">{price}</span>
          )}
        </span>
        <H className="m-0 font-display text-[21px] font-bold leading-[1.15] tracking-[-0.01em]">{title}</H>
        {sub && <span className="-mt-1 text-sm text-wha-ink-2">{sub}</span>}
        {sub2 && <span className="-mt-1.5 text-[13px] text-wha-muted">{sub2}</span>}
      </Link>
      {save && <SaveButton id={save.id} kind={save.kind} title={title} className="right-3 top-3 h-10 w-10" />}
    </article>
  );
}
