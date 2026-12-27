"use client";

// Saved: everything the person hearted (GET /api/favroite). The heart
// removes it again (POST /api/favroite toggles), the same call the cards
// across the site use.

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import {
  useCreateFavroite,
  useGetUserFavroite,
} from "@/services/favroite.service";
import { getEventLocalDate, formatEventDisplayTime } from "@/lib/event-date";
import { cn } from "@/lib/utils";
import { AccountPageTitle } from "./AccountShell";

type SavedItem = {
  id: string;
  type: "Event" | "Deal" | "User";
  kindLabel: string;
  title: string;
  img: string | null;
  sub: string;
  sub2: string;
  price: string | null;
  href: string;
};

function eventPrice(e: any): string | null {
  if (e.price_category === "registration") return "Free";
  if (e.price_category === "external") return "Tickets elsewhere";
  if (e.ticket_price != null) return `From A$${e.ticket_price}`;
  return null;
}

function eventWhen(e: any) {
  const d = getEventLocalDate(e.dateRange?.from);
  if (!d) return "Date to be announced";
  const day = d
    .toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })
    .replace(",", "");
  const time = formatEventDisplayTime(e.startTime);
  return time ? `${day} · ${time}` : day;
}

function toItems(data: any): SavedItem[] {
  const out: SavedItem[] = [];
  for (const e of data?.events ?? []) {
    if (!e?._id) continue;
    out.push({
      id: String(e._id),
      type: "Event",
      kindLabel: "Event",
      title: e.title ?? "Event",
      img: e.image ?? null,
      sub: eventWhen(e),
      sub2: e.venue || e.location || "",
      price: eventPrice(e),
      href: `/events/${e.slug ?? e._id}`,
    });
  }
  for (const d of data?.deals ?? []) {
    if (!d?._id) continue;
    out.push({
      id: String(d._id),
      type: "Deal",
      kindLabel: "Deal",
      title: d.title ?? "Deal",
      img: d.image ?? null,
      sub: d.user?.business_name ?? d.user?.name ?? "",
      sub2: d.valid_till
        ? `Valid till ${new Date(d.valid_till).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}`
        : "",
      price: null,
      href: `/deals/${d.slug || d._id}`,
    });
  }
  for (const b of data?.business ?? []) {
    if (!b?._id) continue;
    const name = b.business_name ?? b.name ?? "Business";
    out.push({
      id: String(b._id),
      type: "User",
      kindLabel: "Place",
      title: name,
      img: b.image ?? null,
      sub: [b.business_category, b.city_name].filter(Boolean).join(" · "),
      sub2: b.location ?? "",
      price: null,
      href: `/businesses/${b.slug ?? b._id}`,
    });
  }
  return out;
}

function Heart({ filled }: { filled: boolean }) {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round">
      <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
    </svg>
  );
}

function SavedCard({
  item,
  onRemove,
  removing,
}: {
  item: SavedItem;
  onRemove: () => void;
  removing: boolean;
}) {
  return (
    <li className="group relative">
      <Link
        href={item.href}
        className="flex flex-col gap-2.5 rounded-[22px] text-wha-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue focus-visible:ring-offset-4">
        <span className="relative block aspect-[4/5] w-full overflow-hidden rounded-[22px] bg-wha-ice">
          {item.img && (
            <Image
              src={item.img}
              alt=""
              fill
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 300px"
              className="object-cover transition-transform duration-1000 ease-out group-hover:scale-[1.07]"
            />
          )}
          <span
            aria-hidden="true"
            className="absolute inset-0 bg-[linear-gradient(180deg,rgba(5,30,58,0)_55%,rgba(5,30,58,0.55)_100%)]"
          />
          <span className="absolute top-3 left-3 flex h-[26px] items-center rounded-full bg-white px-2.5 text-xs font-bold">
            {item.kindLabel}
          </span>
          {item.price && (
            <span className="absolute bottom-3 left-3.5 text-[13px] font-bold text-white">
              {item.price}
            </span>
          )}
        </span>
        <span className="font-display text-[21px] leading-[1.15] font-bold tracking-[-0.01em]">
          {item.title}
        </span>
        {item.sub && (
          <span className="-mt-1 text-sm text-wha-ink-2">{item.sub}</span>
        )}
        {item.sub2 && (
          <span className="-mt-1.5 line-clamp-1 text-[13px] text-wha-muted">
            {item.sub2}
          </span>
        )}
      </Link>
      <button
        type="button"
        onClick={onRemove}
        disabled={removing}
        aria-label={`Remove ${item.title} from saved`}
        aria-pressed={true}
        className="absolute top-3 right-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-wha-navy backdrop-blur-md transition-transform hover:-translate-y-0.5 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue">
        <Heart filled />
      </button>
    </li>
  );
}

const FILTERS = [
  { key: "all", label: "All" },
  { key: "Event", label: "Events" },
  { key: "User", label: "Places" },
  { key: "Deal", label: "Deals" },
] as const;

export default function AccountSaved() {
  const { status } = useSession();
  const { data, isLoading: queryLoading, isError, refetch } = useGetUserFavroite();
  const isLoading = status === "loading" || queryLoading;
  const { mutate } = useCreateFavroite();
  const queryClient = useQueryClient();
  const [removing, setRemoving] = useState<string | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["key"]>("all");

  const all = toItems(data?.data);
  const items = filter === "all" ? all : all.filter((i) => i.type === filter);
  const failed = isError || (!!data && !data.data && !isLoading);

  const remove = (item: SavedItem) => {
    setRemoving(item.id);
    mutate(
      { item_id: item.id, item_type: item.type },
      {
        onSuccess: () => {
          toast.success(`Removed ${item.title} from saved`);
          queryClient.invalidateQueries({ queryKey: ["favroite"] });
        },
        onError: () => toast.error("Couldn't update your saved list"),
        onSettled: () => setRemoving(null),
      },
    );
  };

  return (
    <section className="flex flex-col gap-5" aria-labelledby="saved-title">
      <AccountPageTitle id="saved-title">Saved</AccountPageTitle>

      {all.length > 0 && (
        <div role="radiogroup" aria-label="Show" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => {
            const on = filter === f.key;
            const n =
              f.key === "all" ? all.length : all.filter((i) => i.type === f.key).length;
            if (f.key !== "all" && n === 0) return null;
            return (
              <button
                key={f.key}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setFilter(f.key)}
                className={cn(
                  "h-9 whitespace-nowrap rounded-full border-[1.5px] px-3.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue focus-visible:ring-offset-2",
                  on
                    ? "border-wha-navy bg-wha-navy text-white"
                    : "border-wha-line bg-white text-wha-navy hover:border-wha-navy",
                )}>
                {f.label}
                <span className={cn("ml-1.5 font-normal", on ? "text-white/70" : "text-wha-muted")}>
                  {n}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {isLoading ? (
        <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Loading">
          {[0, 1, 2].map((i) => (
            <li key={i} className="flex flex-col gap-3">
              <span className="aspect-[4/5] animate-pulse rounded-[22px] bg-white" />
              <span className="h-5 w-3/4 animate-pulse rounded-lg bg-white" />
            </li>
          ))}
        </ul>
      ) : failed ? (
        <p role="alert" className="m-0 text-wha-muted">
          We couldn&apos;t load your saved list.{" "}
          <button
            type="button"
            onClick={() => refetch()}
            className="font-bold text-wha-blue-dark underline underline-offset-2">
            Try again
          </button>
        </p>
      ) : all.length === 0 ? (
        <div className="flex flex-col items-start gap-3">
          <p className="m-0 text-wha-muted">
            Tap the heart on anything to save it here.
          </p>
          <Link
            href="/"
            className="flex h-11 items-center rounded-full bg-wha-navy px-5 text-sm font-bold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue focus-visible:ring-offset-2">
            Find something to do
          </Link>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <SavedCard
              key={`${item.type}-${item.id}`}
              item={item}
              removing={removing === item.id}
              onRemove={() => remove(item)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
