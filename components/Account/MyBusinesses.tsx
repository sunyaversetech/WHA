"use client";

// My businesses: the businesses the signed-in person owns or helps run, from
// GET /api/account/businesses. From here they open a business's dashboard
// (which switches the session to act for it), go back to their personal
// account, or add another business, up to the plan's limit.

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ADD_BUSINESS_PATH } from "@/lib/safe-next";
import { AccountPageTitle, initialsOf } from "./AccountShell";

type Business = {
  id: string;
  name: string;
  slug: string | null;
  image: string | null;
  role: "owner" | "admin" | "staff";
  status: string;
  city: string | null;
  categories: string[];
  blocked: boolean;
};

type Payload = {
  businesses: Business[];
  allowance: { plan: string; limit: number; used: number; can_add: boolean };
  acting_business_id: string | null;
  has_personal_account: boolean;
};

const STATUS: Record<string, { label: string; className: string }> = {
  live: { label: "Live", className: "bg-[#E6F6EC] text-[#12703A]" },
  in_review: { label: "In review", className: "bg-[#FFF4DB] text-[#8A5A00]" },
  draft: { label: "Draft", className: "bg-wha-page text-wha-ink-2" },
  rejected: { label: "Changes needed", className: "bg-[#FDECEC] text-[#A32222]" },
};

/** Registered but not yet sent for verification (or sent back). */
const needsSetup = (b: Business) => b.status === "draft" || b.status === "rejected";

const ROLE: Record<Business["role"], string> = { owner: "Owner", admin: "Admin", staff: "Staff" };

async function fetchBusinesses(): Promise<Payload> {
  const res = await fetch("/api/account/businesses", { credentials: "same-origin" });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json) throw new Error(json?.message || "We couldn't load your businesses.");
  return json;
}

const primaryBtn =
  "flex h-11 items-center justify-center rounded-full border-0 bg-wha-blue px-5 text-sm font-bold text-white hover:text-white disabled:opacity-60";
const quietBtn =
  "flex h-11 items-center justify-center rounded-full border border-wha-line bg-white px-5 text-sm font-bold text-wha-navy hover:bg-wha-page hover:text-wha-navy disabled:opacity-60";

export default function MyBusinesses() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { update } = useSession();
  const [switching, setSwitching] = useState<string | null>(null);
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["account-businesses"],
    queryFn: fetchBusinesses,
  });

  // Switch this session to act for a business, then open its dashboard.
  async function open(b: Business) {
    setSwitching(b.id);
    try {
      const session = await update({ switch: { mode: "business", business_id: b.id } });
      if (session?.user?.mode === "business" && session.user.id === b.id) {
        router.push(needsSetup(b) ? "/dashboard/setup" : "/dashboard/calendar");
        return;
      }
      toast.error("We couldn't open that business. Please try again.");
    } catch {
      toast.error("We couldn't open that business. Please try again.");
    }
    setSwitching(null);
  }

  async function backToPersonal() {
    setSwitching("personal");
    try {
      await update({ switch: { mode: "personal" } });
      router.push("/dashboard");
      return;
    } catch {
      toast.error("We couldn't switch accounts. Please try again.");
    }
    setSwitching(null);
  }

  const allowance = data?.allowance;
  const atLimit = !!allowance && !allowance.can_add;
  const cameFromLimit = searchParams.get("limit") === "1";

  return (
    <section className="flex flex-col gap-5" aria-labelledby="businesses-title">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <AccountPageTitle id="businesses-title">My businesses</AccountPageTitle>
        {allowance && !atLimit && (
          <Link href={ADD_BUSINESS_PATH} className={primaryBtn}>
            Add a business
          </Link>
        )}
      </div>

      {isLoading && <p className="m-0 text-wha-muted">Loading your businesses…</p>}

      {isError && (
        <div role="alert" className="flex flex-col items-start gap-3 rounded-[22px] border border-wha-line bg-white p-6">
          <p className="m-0 font-semibold">{(error as Error)?.message || "We couldn't load your businesses."}</p>
          <button type="button" onClick={() => refetch()} className={quietBtn}>
            Try again
          </button>
        </div>
      )}

      {data && (
        <>
          {allowance && (
            <div
              role={atLimit && cameFromLimit ? "alert" : undefined}
              className="rounded-[22px] border border-wha-line bg-white p-5">
              <p className="m-0 font-bold">
                {allowance.used} of {allowance.limit} businesses used on the free plan
              </p>
              <p className="m-0 mt-1 text-sm text-wha-muted">
                {atLimit
                  ? `The free plan includes up to ${allowance.limit} businesses. Paid plans for more businesses are coming soon.`
                  : `You can add ${allowance.limit - allowance.used} more. Paid plans for more businesses are coming soon.`}
              </p>
            </div>
          )}

          {data.businesses.length === 0 ? (
            <div className="flex flex-col items-start gap-3 rounded-[22px] border border-wha-line bg-white p-6">
              <p className="m-0 font-display text-xl font-extrabold">You haven’t added a business yet</p>
              <p className="m-0 text-sm text-wha-muted">
                List your business to take bookings, sell tickets and post deals on WHA.
              </p>
              <Link href={ADD_BUSINESS_PATH} className={primaryBtn}>
                Add a business
              </Link>
            </div>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {data.businesses.map((b) => {
                const status = STATUS[b.status] ?? { label: b.status, className: "bg-wha-page text-wha-ink-2" };
                const current = data.acting_business_id === b.id;
                const canOpen = b.role !== "staff" && !b.blocked;
                return (
                  <li
                    key={b.id}
                    className="flex flex-wrap items-center gap-4 rounded-[22px] border border-wha-line bg-white p-5">
                    <span
                      aria-hidden="true"
                      className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-wha-navy font-bold text-white">
                      {b.image ? (
                        <Image src={b.image} alt="" fill sizes="56px" className="object-cover" />
                      ) : (
                        initialsOf(b.name)
                      )}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-display text-lg font-extrabold">{b.name}</span>
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${status.className}`}>
                          {b.blocked ? "Blocked" : status.label}
                        </span>
                      </span>
                      <span className="text-[13px] text-wha-muted">
                        {[ROLE[b.role], b.categories[0], b.city].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    {current ? (
                      <Link href="/dashboard/calendar" className={quietBtn}>
                        Dashboard
                      </Link>
                    ) : canOpen ? (
                      <button
                        type="button"
                        onClick={() => open(b)}
                        disabled={switching !== null}
                        className={quietBtn}>
                        {switching === b.id ? "Opening…" : needsSetup(b) ? "Finish setup" : "Open dashboard"}
                      </button>
                    ) : b.role === "staff" && !b.blocked ? (
                      <Link href={`/pos/${b.id}`} className={quietBtn}>
                        Open register
                      </Link>
                    ) : (
                      <span className="text-[13px] text-wha-muted">
                        Contact WHA support
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {data.acting_business_id && data.has_personal_account && (
            <button
              type="button"
              onClick={backToPersonal}
              disabled={switching !== null}
              className={`${quietBtn} self-start`}>
              {switching === "personal" ? "Switching…" : "Back to my personal account"}
            </button>
          )}
        </>
      )}
    </section>
  );
}
