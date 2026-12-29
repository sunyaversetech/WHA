"use client";

// Business setup: what is left before a new business can go live, the same
// checklist as the app's "Business setup" screen (server/lib/businessSetup.ts).
// A business is registered with just a name, category and address; here the
// owner adds the rest and then requests verification.
//
// Phone, ABN and the description are saved straight from this page
// (PATCH /api/mobile/v1/businesses/:id). Photos and opening hours are edited
// in Settings, which this page links to. The optional owner ID check runs on
// Stripe's page (POST /api/mobile/v1/businesses/:id/identity) and comes back
// here with ?id_check=done.

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Circle } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  useBizId,
  useBusinessSetup,
  useRequestVerification,
  useSaveSetup,
  type BusinessSetup,
  type SetupKey,
} from "./api";
import { Btn, BtnLink, Notice, PageHeader, Pill, Section } from "./ui";

const PHOTOS_MIN = 3;

const input =
  "h-11 w-full rounded-xl border-[1.5px] border-wha-line bg-white px-3.5 text-sm text-wha-navy outline-none focus:border-wha-blue";

const TITLES: Record<SetupKey, string> = {
  basic: "Business basics",
  contact: "Contact details and ABN",
  photos: "Photos and description",
  payout: "Payouts",
  id: "Owner ID check",
};

function StepRow({
  title,
  done,
  optional,
  children,
}: {
  title: string;
  done: boolean;
  optional?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex gap-3.5 border-t border-[#EDF0F6] py-5 first:border-t-0 first:pt-1">
      <span
        aria-hidden="true"
        className={cn(
          "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full",
          done ? "bg-[#1C9B52] text-white" : "text-[#B7C1D1]",
        )}>
        {done ? <Check size={14} strokeWidth={3} /> : <Circle size={22} />}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="m-0 font-display text-base font-bold text-wha-navy">{title}</h3>
          <Pill tone={done ? "green" : optional ? "neutral" : "amber"}>
            {done ? "Done" : optional ? "Optional" : "To do"}
          </Pill>
        </div>
        {children}
      </div>
    </li>
  );
}

function Label({ htmlFor, children }: { htmlFor: string; children: React.ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="text-[13px] font-semibold text-wha-ink-2">
      {children}
    </label>
  );
}

function ContactForm({ setup }: { setup: BusinessSetup }) {
  const save = useSaveSetup();
  const [phone, setPhone] = useState(setup.business.phone ?? "");
  const [abn, setAbn] = useState(setup.business.abn ?? "");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const body: Record<string, unknown> = {};
    if (phone.trim() !== (setup.business.phone ?? "")) body.phone = phone.trim();
    if (abn.trim() !== (setup.business.abn ?? "")) body.abn = abn.trim();
    if (!Object.keys(body).length) return;
    save.mutate(body, {
      onSuccess: () => toast.success("Contact details saved"),
      onError: (err: Error) => toast.error(err.message),
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="setup-phone">Business phone number</Label>
          <input
            id="setup-phone"
            type="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="04xx xxx xxx"
            className={input}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="setup-abn">ABN (11 digits)</Label>
          <input
            id="setup-abn"
            inputMode="numeric"
            value={abn}
            onChange={(e) => setAbn(e.target.value)}
            placeholder="12 345 678 901"
            className={input}
          />
        </div>
      </div>
      <p className="m-0 text-[13px] text-wha-muted">
        Contact email: {setup.business.email || "not set"}
      </p>
      <div>
        <Btn type="submit" variant="primary" size="sm" disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save"}
        </Btn>
      </div>
    </form>
  );
}

function AboutForm({ setup }: { setup: BusinessSetup }) {
  const save = useSaveSetup();
  const [about, setAbout] = useState(setup.business.about ?? "");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    save.mutate(
      { about: about.trim() },
      {
        onSuccess: () => toast.success("Description saved"),
        onError: (err: Error) => toast.error(err.message),
      },
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-1.5">
      <Label htmlFor="setup-about">About your business</Label>
      <textarea
        id="setup-about"
        value={about}
        onChange={(e) => setAbout(e.target.value)}
        maxLength={1000}
        rows={4}
        placeholder="What you do, who it's for and what makes you worth booking."
        className={cn(input, "h-auto py-2.5")}
      />
      <div className="mt-1.5">
        <Btn
          type="submit"
          variant="primary"
          size="sm"
          disabled={save.isPending || !about.trim() || about.trim() === (setup.business.about ?? "")}>
          {save.isPending ? "Saving…" : "Save"}
        </Btn>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- owner ID

type IdCheck = {
  status: "requires_input" | "processing" | "verified" | "canceled" | string;
  last_error_code: string | null;
} | null;

/** Call the owner ID route, which answers in the app's { data, error } envelope. */
async function idCall<T>(businessId: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/mobile/v1/businesses/${businessId}/identity`, {
    ...init,
    headers: { "Content-Type": "application/json" },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error?.message || "We couldn't reach the ID check. Try again.");
  return body.data as T;
}

/**
 * The optional owner ID check. Stripe collects and checks the photo ID on its
 * own page; WHA only learns whether it passed.
 */
function OwnerIdStep({ done }: { done: boolean }) {
  const id = useBizId();
  const qc = useQueryClient();
  // Back from Stripe: read the outcome once (the GET brings it up to date).
  const [returned] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("id_check") === "done");

  const { data, isPending, refetch, isFetching } = useQuery({
    queryKey: ["biz2026", "owner-id", id],
    queryFn: () => idCall<{ verification: IdCheck }>(id!).then((d) => d.verification),
    enabled: !!id,
    staleTime: 0,
  });

  useEffect(() => {
    if (!returned) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("id_check");
    window.history.replaceState(null, "", url.pathname + url.search);
  }, [returned]);

  // The checklist tick comes from the setup query: refresh it when the outcome changes.
  const status = data?.status ?? null;
  useEffect(() => {
    if (status) qc.invalidateQueries({ queryKey: ["biz2026", "setup"] });
  }, [status, qc]);

  const start = useMutation({
    mutationFn: () =>
      idCall<{ session: { url: string | null } | null; reused: boolean }>(id!, {
        method: "POST",
        body: JSON.stringify({ return_to: "web" }),
      }),
    onSuccess: (d) => {
      if (d.session?.url) {
        window.location.assign(d.session.url);
        return;
      }
      // Already verified for another of this person's businesses.
      toast.success("Your ID is already verified.");
      refetch();
    },
    onError: (err: Error) => {
      toast.error(err.message);
      refetch();
    },
  });

  const verified = status === "verified";
  const checking = status === "processing";

  return (
    <StepRow title={TITLES.id} done={done || verified} optional>
      {isPending ? (
        <span className="block h-5 w-48 animate-pulse rounded bg-[#E2E9F5]" />
      ) : verified ? (
        <p className="m-0 text-sm text-wha-muted">The owner’s ID is verified.</p>
      ) : checking ? (
        <>
          <p className="m-0 text-sm text-wha-muted">Your ID is being checked. This usually takes a few minutes.</p>
          <div>
            <Btn size="sm" onClick={() => refetch()} disabled={isFetching}>
              {isFetching ? "Checking…" : "Check again"}
            </Btn>
          </div>
        </>
      ) : (
        <>
          <p className="m-0 text-sm text-wha-muted">
            Confirm you’re the owner with a photo ID (driver licence, passport or ID card). The check runs on Stripe’s
            secure page, and WHA never sees your document. You can do this later.
          </p>
          {returned || data?.last_error_code ? (
            <p className="m-0 text-sm text-[#B45309]">The check wasn’t finished or didn’t go through. You can try again.</p>
          ) : null}
          <div>
            <Btn size="sm" onClick={() => start.mutate()} disabled={start.isPending}>
              {start.isPending ? "Opening…" : status ? "Try again" : "Verify my ID"}
            </Btn>
          </div>
        </>
      )}
    </StepRow>
  );
}

export default function SetupPage() {
  const { data: setup, isLoading, isError, error, refetch } = useBusinessSetup();
  const request = useRequestVerification();

  if (isLoading || (!setup && !isError)) {
    return <p className="m-0 text-wha-muted">Loading your setup…</p>;
  }
  if (isError || !setup) {
    return (
      <Notice tone="red" action={<Btn size="sm" onClick={() => refetch()}>Try again</Btn>}>
        {(error as Error)?.message || "We couldn't load your business setup."}
      </Notice>
    );
  }

  const { business: b, checklist } = setup;
  const item = (key: SetupKey) => checklist.items.find((i) => i.key === key);
  const editable = b.status === "draft" || b.status === "rejected";
  const photoCount = b.photos?.length ?? 0;
  const photosItem = item("photos");
  const contactItem = item("contact");
  const payoutItem = item("payout");
  const idItem = item("id");

  const submit = () =>
    request.mutate(undefined, {
      onSuccess: () => toast.success("Verification requested. We'll email you when it's reviewed."),
      onError: (err: Error) => {
        toast.error(err.message);
        refetch();
      },
    });

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <PageHeader
        title="Business setup"
        sub={
          editable
            ? `Finish ${b.name}'s profile, then request verification to go live.`
            : `${b.name} on WHA`
        }
      />

      {b.status === "in_review" && (
        <Notice tone="blue">
          Verification requested. We’re reviewing {b.name} and will let you know when it is approved. You can keep
          adding services, team members and opening hours while you wait.
        </Notice>
      )}
      {b.status === "live" && <Notice tone="green">{b.name} is verified and live on WHA.</Notice>}
      {b.status === "rejected" && (
        <Notice tone="red">
          We couldn’t approve {b.name} yet
          {b.verification?.rejection_reason ? `: ${b.verification.rejection_reason}` : "."} Update the profile below
          and request verification again.
        </Notice>
      )}

      {/* Once the business is in review or live, the optional ID check is still on offer. */}
      {!editable && idItem && !idItem.done && (
        <Section title="Optional">
          <ul className="m-0 flex list-none flex-col p-0">
            <OwnerIdStep done={false} />
          </ul>
        </Section>
      )}

      {editable && (
        <Section
          title="Before you can go live"
          action={
            <span className="text-sm font-semibold text-wha-muted">
              {checklist.required_done} of {checklist.required_total} done
            </span>
          }>
          <ul className="m-0 flex list-none flex-col p-0">
            <StepRow title={TITLES.basic} done={!!item("basic")?.done}>
              <p className="m-0 text-sm text-wha-muted">
                {[b.name, b.categories?.[0], b.address].filter(Boolean).join(" · ")}
              </p>
              <div>
                <BtnLink href="/dashboard/settings?tab=location" variant="ghost" size="sm">
                  Edit address
                </BtnLink>
              </div>
            </StepRow>

            <StepRow title={TITLES.contact} done={!!contactItem?.done}>
              <p className="m-0 text-sm text-wha-muted">
                A phone number clients can call, and your Australian Business Number.
              </p>
              <ContactForm setup={setup} />
            </StepRow>

            <StepRow title={TITLES.photos} done={!!photosItem?.done}>
              <p className="m-0 text-sm text-wha-muted">
                A short description and at least {PHOTOS_MIN} photos of your venue or your work.
              </p>
              <AboutForm setup={setup} />
              <div className="flex flex-wrap items-center gap-3">
                <BtnLink href="/dashboard/settings?tab=venue" variant="ghost" size="sm">
                  {photoCount ? "Manage photos" : "Add photos"}
                </BtnLink>
                <span className="text-[13px] text-wha-muted">
                  {photoCount} of {PHOTOS_MIN} photos added
                </span>
              </div>
            </StepRow>

            {payoutItem && (
              <StepRow title={TITLES.payout} done={payoutItem.done} optional>
                <p className="m-0 text-sm text-wha-muted">
                  Connect a bank account to be paid for online bookings and tickets. You can do this later.
                </p>
                <div>
                  <BtnLink href="/dashboard/payouts" variant="ghost" size="sm">
                    Set up payouts
                  </BtnLink>
                </div>
              </StepRow>
            )}

            {idItem && <OwnerIdStep done={idItem.done} />}
          </ul>

          <div className="mt-2 flex flex-wrap items-center gap-3 border-t border-[#EDF0F6] pt-5">
            <Btn variant="primary" onClick={submit} disabled={!checklist.can_submit || request.isPending}>
              {request.isPending ? "Requesting…" : "Request verification"}
            </Btn>
            {!checklist.can_submit && (
              <span className="text-[13px] text-wha-muted">Finish the steps marked “To do” first.</span>
            )}
          </div>
        </Section>
      )}

      <Section title="Get ready for bookings">
        <p className="m-0 mb-3 text-sm text-wha-muted">
          Not needed for verification, but clients can only book once these are in place.
        </p>
        <div className="flex flex-wrap gap-2">
          <BtnLink href="/dashboard/settings?tab=schedule" variant="ghost" size="sm">
            Opening hours
          </BtnLink>
          <BtnLink href="/dashboard/services" variant="ghost" size="sm">
            Services
          </BtnLink>
          <BtnLink href="/dashboard/employees" variant="ghost" size="sm">
            Team
          </BtnLink>
        </div>
      </Section>
    </div>
  );
}
