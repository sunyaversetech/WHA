"use client";
// The business card at the top of the dashboard's side menu, as a switcher:
// it lists the signed-in person's businesses and moves the session to another
// one (or back to their personal account) without leaving the dashboard.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronsUpDown, Loader2, Plus, UserRound } from "lucide-react";
import { toast } from "sonner";
import { ADD_BUSINESS_PATH } from "@/lib/safe-next";
import { cn } from "@/lib/utils";

type Business = {
  id: string;
  name: string;
  image: string | null;
  role: "owner" | "admin" | "staff";
  status: string;
  city: string | null;
  blocked: boolean;
};

type Payload = {
  businesses: Business[];
  allowance: { limit: number; used: number; can_add: boolean };
  has_personal_account: boolean;
};

const STATUS: Record<string, string> = { draft: "Setup not finished", in_review: "In review", rejected: "Not approved", closed: "Closed" };
const needsSetup = (b: Business) => b.status === "draft" || b.status === "rejected";

const initials = (name: string) =>
  name
    .replace(/[^A-Za-z ]/g, "")
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "W";

function Logo({ name, image, dark }: { name: string; image?: string | null; dark?: boolean }) {
  return image ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={image} alt="" className="h-[34px] w-[34px] shrink-0 rounded-[10px] bg-white object-cover" />
  ) : (
    <span
      aria-hidden="true"
      className={cn(
        "flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] text-xs font-bold",
        dark ? "bg-wha-ice text-wha-navy" : "bg-white text-wha-navy",
      )}>
      {initials(name)}
    </span>
  );
}

export default function BusinessSwitcher({
  currentId,
  name,
  city,
  image,
}: {
  currentId: string | null;
  name: string;
  city: string | null;
  image?: string | null;
}) {
  const { update } = useSession();
  const [open, setOpen] = useState(false);
  const [switching, setSwitching] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["account-businesses"],
    queryFn: async (): Promise<Payload> => {
      const res = await fetch("/api/account/businesses", { credentials: "same-origin" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) throw new Error(json?.message || "We couldn't load your businesses.");
      return json;
    },
    enabled: open,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // A full page load after switching: everything on screen belongs to the old
  // business, so nothing cached for it should survive.
  async function switchTo(b: Business) {
    setSwitching(b.id);
    try {
      const session = await update({ switch: { mode: "business", business_id: b.id } });
      if (session?.user?.mode === "business" && session.user.id === b.id) {
        window.location.assign(needsSetup(b) ? "/dashboard/setup" : "/dashboard");
        return;
      }
    } catch {
      // falls through to the message below
    }
    toast.error("We couldn't open that business. Please try again.");
    setSwitching(null);
  }

  async function toPersonal() {
    setSwitching("personal");
    try {
      await update({ switch: { mode: "personal" } });
      window.location.assign("/dashboard");
      return;
    } catch {
      toast.error("We couldn't switch accounts. Please try again.");
    }
    setSwitching(null);
  }

  const others = (data?.businesses ?? []).filter((b) => b.id !== currentId);
  const row =
    "flex w-full items-center gap-2.5 rounded-[10px] px-2 py-2 text-left text-sm font-semibold text-wha-navy hover:bg-[#F2F5FA] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-wha-blue disabled:opacity-60";

  return (
    <div ref={ref} className="relative mb-3.5 mt-1.5">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${name}. Switch business`}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2.5 rounded-xl border border-white/15 bg-white/5 p-2.5 text-left text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wha-blue-soft">
        <Logo name={name} image={image} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-semibold">{name}</span>
          <span className="truncate text-xs text-[#A9B8CF]">{city ?? "Switch business"}</span>
        </span>
        <ChevronsUpDown size={16} className="shrink-0 text-[#A9B8CF]" aria-hidden="true" />
      </button>

      {open ? (
        <div
          role="menu"
          aria-label="Switch business"
          className="absolute left-0 right-0 top-full z-50 mt-2 flex max-h-[70vh] flex-col gap-0.5 overflow-y-auto rounded-2xl border border-[#E8EDF5] bg-white p-1.5 text-wha-navy shadow-[0_16px_40px_rgba(5,30,58,0.3)]">
          <p className="m-0 px-2 pb-1 pt-1.5 text-xs font-semibold text-wha-muted">Your businesses</p>

          <div className={cn(row, "cursor-default hover:bg-transparent")} aria-current="true">
            <Logo name={name} image={image} dark />
            <span className="min-w-0 flex-1 truncate">{name}</span>
            <Check size={16} className="shrink-0 text-wha-blue-dark" aria-label="Open now" />
          </div>

          {isLoading ? (
            <div className="flex items-center gap-2 px-2 py-2.5 text-sm text-wha-muted">
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              Loading…
            </div>
          ) : isError ? (
            <div role="alert" className="px-2 py-2 text-sm text-[#8A1C1C]">
              We couldn’t load your other businesses.{" "}
              <button type="button" onClick={() => refetch()} className="font-semibold underline">
                Try again
              </button>
            </div>
          ) : (
            others.map((b) => (
              <button
                key={b.id}
                type="button"
                role="menuitem"
                disabled={switching !== null || b.blocked}
                onClick={() => switchTo(b)}
                className={row}>
                <Logo name={b.name} image={b.image} dark />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate">{b.name}</span>
                  {b.blocked || STATUS[b.status] ? (
                    <span className="truncate text-xs font-normal text-wha-muted">{b.blocked ? "Blocked" : STATUS[b.status]}</span>
                  ) : null}
                </span>
                {switching === b.id ? <Loader2 size={14} className="shrink-0 animate-spin" aria-label="Opening" /> : null}
              </button>
            ))
          )}

          <div className="my-1 h-px bg-[#E8EDF5]" />

          {data?.allowance.can_add ? (
            <Link role="menuitem" href={ADD_BUSINESS_PATH} className={row}>
              <span aria-hidden="true" className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] border border-dashed border-wha-line-2 text-wha-blue-dark">
                <Plus size={16} />
              </span>
              Add a business
            </Link>
          ) : null}
          {data?.has_personal_account ? (
            <button type="button" role="menuitem" disabled={switching !== null} onClick={toPersonal} className={row}>
              <span aria-hidden="true" className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-[#F2F5FA] text-wha-navy">
                <UserRound size={16} />
              </span>
              <span className="min-w-0 flex-1">My personal account</span>
              {switching === "personal" ? <Loader2 size={14} className="shrink-0 animate-spin" aria-label="Switching" /> : null}
            </button>
          ) : null}
          <Link role="menuitem" href="/dashboard/businesses" className={cn(row, "justify-center text-wha-blue-dark")}>
            Manage my businesses
          </Link>
        </div>
      ) : null}
    </div>
  );
}
