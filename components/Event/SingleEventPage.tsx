"use client";
import { Share, Loader2, Heart, Star } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  useFinalizeEventTicketPurchase,
  useGetEventRedeem,
  useGetSingleEvent,
  useRedeemEventCode,
} from "@/services/event.service";
import type { PurchasableOption } from "../Stripe/EventCheckOut";
import Image from "next/image";
import { formatDate } from "date-fns";
import { formatEventDisplayDate, formatEventDisplayTime } from "@/lib/event-date";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { useEffect, useState } from "react";
import { storeGuestReceipt } from "@/lib/guestReceipt";
import {
  useCreateFavroite,
  useGetUserFavroite,
} from "@/services/favroite.service";
import { useSession } from "next-auth/react";
import { cn } from "@/lib/utils";
import { useQueryClient } from "@tanstack/react-query";
import EventDetailsSkeleton from "./SingleEventSkeleton";
import EventPreviewShell, { type EventPreview } from "./EventPreviewShell";
import { useAuthModal } from "../Auth/DialogLogin/use-auth-model";
import { CONTAINER, UNDER_HEADER } from "../Site2026/layout";
import { HashTabList, useUrlHash } from "../Site2026/HashTabs";

// Leaflet needs `window` and is a meaningful chunk of JS for a below-the-
// fold map — loaded only on the client, same as the listing page's map
// (components/Event/Event-map.tsx), instead of bloating every event page's
// initial bundle.
const EventLocationMap = dynamic(() => import("./EventLocationMap"), {
  ssr: false,
});

// EventCheckOut calls loadStripe() (fetches js.stripe.com/v3) at module
// scope, so a static import pulled that in on every event page view even
// when checkout was never opened. Only ever rendered when isCheckoutOpen.
const EventCheckOut = dynamic(() => import("../Stripe/EventCheckOut"), {
  ssr: false,
});

export default function EventDetailPage({
  moreLikeThis,
}: {
  moreLikeThis?: React.ReactNode;
} = {}) {
  const param = useParams();
  const awaitedParams = param as { id: string };
  const slug = awaitedParams?.id.toLowerCase().replace(/[^a-z0-9]/g, "");
  const { data: session, update: updateSession } = useSession();
  const { mutate, isPending } = useCreateFavroite();
  const router = useRouter();
  const {
    data: event,
    isLoading,
    refetch: refetchEvent,
  } = useGetSingleEvent(slug);
  const queryClient = useQueryClient();
  // Seeded by the search card's hover prefetch (components/cards/
  // event-card.tsx) — covers fast clicks that outrun that prefetch, and
  // is irrelevant (undefined) once the real `event` data has arrived.
  const preview = queryClient.getQueryData<EventPreview>([
    "eventPreview",
    slug,
  ]);
  // Only matters right after a preview shell was shown — fades the real
  // (higher-res) hero in instead of an abrupt swap from the shell's plain
  // <img>. Starts true when there's no preview to hand off from, so the
  // normal server-rendered case (no shell shown) isn't held at opacity-0
  // waiting on a load event that may have already fired before mount.
  const [heroLoaded, setHeroLoaded] = useState(!preview);

  const [redemptionResult, setRedemptionResult] = useState<{
    success: boolean;
    message: string;
    code?: string;
    status: string;
  } | null>(null);

  const { mutate: redeem, isPending: redeemPending } = useRedeemEventCode();
  const { data } = useGetEventRedeem(!!session);
  const { onOpen } = useAuthModal();

  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [purchaseResult, setPurchaseResult] = useState<{
    success: boolean;
    items?: { optionName: string; codes: string[] }[];
  } | null>(null);
  const { mutate: finalizePurchase, isPending: isFinalizing } =
    useFinalizeEventTicketPurchase();

  // Payment already succeeded (Stripe charged the card) but the finalize
  // call rejected it because the guest's name/email/phone weren't present
  // on the request — e.g. their session silently expired mid-checkout. The
  // money is already taken, so instead of just erroring out we let them
  // re-supply their details and retry against the same paymentIntentId.
  const [pendingFinalize, setPendingFinalize] = useState<{
    paymentIntentId: string;
  } | null>(null);
  const [recoverName, setRecoverName] = useState("");
  const [recoverEmail, setRecoverEmail] = useState("");
  const [recoverPhone, setRecoverPhone] = useState("");
  const [recoverError, setRecoverError] = useState("");
  const [recovering, setRecovering] = useState(false);
  const hash = useUrlHash();
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function parseErrorResponse(error: any): { message: string; code?: string } {
    try {
      const parsed = JSON.parse(error?.message);
      return {
        message: parsed?.error || parsed?.message || "Something went wrong",
        code: parsed?.code,
      };
    } catch {
      return { message: error?.message || "Something went wrong" };
    }
  }

  const EventId = event?.data?._id;

  const today = new Date().toISOString().split("T")[0];

  const optionsWithStatus = (event?.data?.options ?? []).map((opt) => {
    const released = !opt.release_date || opt.release_date <= today;
    const closed = !!opt.close_date && opt.close_date < today;
    const sold = opt.sold ? Number(opt.sold) : 0;
    const held = opt.held ? Number(opt.held) : 0;
    const remaining =
      opt.capacity != null
        ? Math.max(0, Number(opt.capacity) - sold - held)
        : null;
    const soldOut = remaining !== null && remaining <= 0;

    let status: "upcoming" | "closed" | "soldout" | "released" = "released";
    if (!released) status = "upcoming";
    else if (closed) status = "closed";
    else if (soldOut) status = "soldout";

    return {
      optionId: opt._id as string,
      name: opt.name || "Ticket",
      price: opt.price != null ? Number(opt.price) : 0,
      release_date: opt.release_date,
      remaining,
      status,
    };
  });

  const purchasableOptions: PurchasableOption[] = optionsWithStatus
    .filter((opt) => opt.status === "released")
    .map((opt) => ({
      optionId: opt.optionId,
      name: opt.name,
      price: opt.price,
      remaining: opt.remaining,
    }));

  const hasPurchasableOptions = purchasableOptions.length > 0;
  const fromPrice = hasPurchasableOptions
    ? Math.min(...purchasableOptions.map((opt) => opt.price))
    : 0;

  const showRemaining = event?.data?.show_remaining_tickets ?? true;
  const registrationCapacity = event?.data?.registration_capacity ?? null;
  const registrationSold = event?.data?.registration_sold ?? 0;
  const registrationRemaining =
    registrationCapacity != null
      ? Math.max(0, registrationCapacity - registrationSold)
      : null;
  const registrationFull =
    registrationRemaining !== null && registrationRemaining <= 0;

  const averageRating =
    event?.data && event.data.reviews.length > 0
      ? Math.round(
          event.data.reviews.reduce((acc, review) => acc + review.rating, 0) /
            event.data.reviews.length,
        )
      : 0;

  // The business's own slug when stored; falls back to the same
  // name-derived slug business-card.tsx/event-card.tsx use client-side
  // for the rare legacy business without one.
  const businessSlug =
    event?.data?.user?.slug ||
    event?.data?.user?.business_name?.toLowerCase().replace(/[^a-z0-9]/g, "");

  const userRedemption = data?.data?.find(
    (redemption: any) =>
      redemption?.user === session?.user?.id &&
      redemption?.event?._id === event?.data?._id,
  );

  useEffect(() => {
    if (!userRedemption) return;
    setTimeout(() => {
      setRedemptionResult({
        success: true,
        message: "success",
        code: userRedemption?.uniqueKey,
        status: userRedemption.status,
      });
    }, 0);
  }, [userRedemption]);

  const handleRedeem = async () => {
    if (!session?.user) {
      onOpen();
      toast.error("Please login to get your ticket");
      return;
    }

    redeem(
      {
        eventId: event?.data?._id ?? "",
        userId: session?.user.id ?? "",
        business: event?.data?.user?._id ?? "",
      },
      {
        onSuccess: (responseData: any) => {
          setRedemptionResult({
            success: true,
            message: "success",
            code: responseData.uniqueKey,
            status: "pending",
          });
          queryClient.invalidateQueries({ queryKey: ["redeem"] });
          toast.success("Ticket claimed successfully!");
        },
        onError: (error: any) => {
          setRedemptionResult({
            success: false,
            message: error.message,
            status: "error",
          });
          toast.error(error.message);
        },
      },
    );
  };

  const handleBuyTicketsClick = () => {
    // if (!session?.user) {
    //   onOpen();
    //   toast.error("Please login to buy tickets");
    //   return;
    // }
    // Refresh availability right before opening checkout so quantity limits
    // reflect any tickets other buyers currently have on hold.
    refetchEvent();
    setIsCheckoutOpen(true);
  };

  const handleCheckoutClose = () => {
    setIsCheckoutOpen(false);
    refetchEvent();
  };

  const handlePurchaseSuccess = (
    paymentIntentId: string,
    _items: { optionId: string; quantity: number }[],
    guestInfo?: { name: string; email: string; phone: string },
  ) => {
    finalizePurchase(
      {
        eventId: event?.data?._id ?? "",
        paymentIntentId,
        guestInfo,
      },
      {
        onSuccess: (responseData) => {
          setPurchaseResult({
            success: true,
            items: responseData.items,
          });
          queryClient.invalidateQueries({ queryKey: ["singleEvent", slug] });
          toast.success("Payment successful! Your tickets are ready.");
          setIsCheckoutOpen(false);
          if (responseData.signedIn) {
            updateSession();
          }
          if (!session?.user && responseData.receipt && responseData.purchaseId) {
            storeGuestReceipt(responseData.purchaseId, responseData.receipt);
            router.push(`/checkout/receipt/${responseData.purchaseId}`);
          }
        },
        onError: (error: any) => {
          const { message, code } = parseErrorResponse(error);
          if (code === "GUEST_INFO_REQUIRED") {
            // The card was already charged — don't strand that payment.
            // Close the payment modal (nothing left to pay) and collect
            // the missing details so we can retry against the same intent.
            setIsCheckoutOpen(false);
            setRecoverName("");
            setRecoverEmail("");
            setRecoverPhone("");
            setRecoverError("");
            setPendingFinalize({ paymentIntentId });
            toast.error(
              "Your payment went through — please confirm your details to receive your tickets.",
            );
            return;
          }
          toast.error(message);
        },
      },
    );
  };

  const handleRecoverSubmit = () => {
    if (!recoverName.trim() || !recoverPhone.trim()) {
      setRecoverError("Please enter your full name and phone number.");
      return;
    }
    if (!EMAIL_RE.test(recoverEmail.trim())) {
      setRecoverError("Please enter a valid email address.");
      return;
    }
    if (!pendingFinalize) return;
    setRecoverError("");
    setRecovering(true);
    finalizePurchase(
      {
        eventId: event?.data?._id ?? "",
        paymentIntentId: pendingFinalize.paymentIntentId,
        guestInfo: {
          name: recoverName.trim(),
          email: recoverEmail.trim(),
          phone: recoverPhone.trim(),
        },
      },
      {
        onSuccess: (responseData) => {
          setPurchaseResult({ success: true, items: responseData.items });
          queryClient.invalidateQueries({ queryKey: ["singleEvent", slug] });
          toast.success("Payment successful! Your tickets are ready.");
          setPendingFinalize(null);
          setRecovering(false);
          if (responseData.signedIn) {
            updateSession();
          }
          if (!session?.user && responseData.receipt && responseData.purchaseId) {
            storeGuestReceipt(responseData.purchaseId, responseData.receipt);
            router.push(`/checkout/receipt/${responseData.purchaseId}`);
          }
        },
        onError: (error: any) => {
          const { message } = parseErrorResponse(error);
          setRecoverError(message);
          setRecovering(false);
        },
      },
    );
  };

  const handleShare = async () => {
    const shareData = {
      title: "Check out this event!",
      url: window.location.href,
    };

    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else {
        await navigator.clipboard.writeText(window.location.href);
        toast.success("Event Copied!");
      }
    } catch (err) {
      console.error("Error sharing:", err);
    }
  };

  const handleAddRemoveFavorite = () => {
    if (!session) {
      onOpen();
      return;
    }
    mutate(
      { item_id: EventId, item_type: "Event" },
      {
        onSuccess: (msg) => {
          router.refresh();
          toast.success(msg.message);
          queryClient.invalidateQueries({ queryKey: ["favroite"] });
        },
        onError: () => {
          toast.error("Failed to add to favorites");
        },
      },
    );
  };

  const { data: userFavorites } = useGetUserFavroite();

  const isEventFavorite = userFavorites?.data?.events?.some(
    (item) => (item._id ?? "").toString() === EventId?.toString(),
  );

  const ev = event?.data;
  const title = ev?.title?.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) ?? "";
  const dateText = (() => {
    const from = formatEventDisplayDate(ev?.dateRange?.from);
    if (!from) return "Date TBA";
    const to =
      ev?.dateRange?.from !== ev?.dateRange?.to
        ? formatEventDisplayDate(ev?.dateRange?.to)
        : null;
    return to ? `${from} – ${to}` : from;
  })();
  const startLabel = formatEventDisplayTime(ev?.startTime);
  const endLabel = formatEventDisplayTime(ev?.endTime);
  const timeText = startLabel
    ? `${startLabel}${endLabel ? ` – ${endLabel}` : ""}`
    : "Time TBA";
  const venueText = ev?.location_tba ? "Venue TBA" : ev?.venue || "Venue TBA";
  const directionsHref = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    ev?.location || "",
  )}`;
  const hostName = ev?.host_name || ev?.user?.business_name || "";
  const priceLabel =
    ev?.price_category === "registration"
      ? "Free"
      : hasPurchasableOptions
        ? fromPrice > 0
          ? `From A$${fromPrice.toFixed(2)}`
          : "Free"
        : ev?.ticket_price
          ? `From A$${Number(ev.ticket_price).toFixed(2)}`
          : "";

  const chip =
    "flex h-10 items-center rounded-full bg-white/[0.14] px-4 text-sm font-bold backdrop-blur-[10px]";
  const h2 =
    "m-0 font-display text-[28px] font-extrabold tracking-[-0.02em] md:text-[34px]";
  const primaryBtn =
    "s26-lift flex h-[52px] w-full items-center justify-center rounded-full border-0 bg-wha-navy px-[26px] text-[15px] font-bold text-white hover:text-white disabled:cursor-not-allowed disabled:bg-[#E3E9F2] disabled:text-[#8492A6]";

  const ticketAction =
    ev?.price_category === "paid" ? (
      <button
        type="button"
        onClick={handleBuyTicketsClick}
        disabled={!hasPurchasableOptions}
        className={primaryBtn}>
        {!hasPurchasableOptions
          ? "Sold out"
          : purchaseResult?.success
            ? "Buy more tickets"
            : "Get tickets"}
      </button>
    ) : ev?.price_category === "external" ? (
      <a
        href={ev?.ticket_link || "#"}
        target="_blank"
        rel="noopener noreferrer"
        className="s26-lift flex h-[52px] w-full items-center justify-center rounded-full border-[1.5px] border-wha-navy bg-white px-[26px] text-[15px] font-bold text-wha-navy hover:text-wha-navy">
        Go to tickets ↗<span className="sr-only"> (opens the organiser’s website)</span>
      </a>
    ) : (
      <button
        type="button"
        onClick={handleRedeem}
        disabled={
          redeemPending || redemptionResult?.success || registrationFull
        }
        className={primaryBtn}>
        {redemptionResult?.success
          ? "You’re registered"
          : registrationFull
            ? "Fully booked"
            : redeemPending
              ? "Registering…"
              : "Register for free"}
      </button>
    );

  // ── Tabs: About (default), Location, Host, Event rules, Refund policy.
  // Host, rules and refunds only appear when there is something to show.
  // Support details sit in the Host tab, next to the organiser's contacts.
  const showHost = !!(hostName || ev?.user || ev?.support_details);
  const eventTabs = [
    { id: "about", label: "About", show: true },
    { id: "location", label: "Location", show: true },
    { id: "host", label: "Host", show: showHost },
    { id: "rules", label: "Event rules", show: !!ev?.event_rules },
    { id: "refunds", label: "Refund policy", show: !!ev?.refund_policy },
  ].filter((t) => t.show);
  // Older links may point at #getting-there or #support.
  const hashTab = hash === "getting-there" ? "location" : hash === "support" ? "host" : hash;
  const activeTab = eventTabs.some((t) => t.id === hashTab) ? hashTab : "about";
  const panelProps = (id: string) => ({
    role: "tabpanel" as const,
    id: `event-panel-${id}`,
    "aria-labelledby": `event-tab-${id}`,
    tabIndex: 0,
    hidden: activeTab !== id,
    className: "focus-visible:outline-none",
  });
  const textCard = (text: string) => (
    <div className="flex flex-col gap-1 rounded-[22px] border border-[#E8EDF5] bg-white p-5 text-[15px] leading-relaxed text-[#253247]">
      {text.split(/\r?\n/).map((line, index) => (
        <span key={index}>{line}</span>
      ))}
    </div>
  );

  return (
    <main className="s26-pg bg-wha-page pb-24 text-wha-navy lg:pb-0">
      {isLoading ? (
        preview ? (
          <EventPreviewShell preview={preview} />
        ) : (
          <EventDetailsSkeleton />
        )
      ) : (
        <>
          {isCheckoutOpen && (
            <EventCheckOut
              eventId={ev?._id ?? ""}
              eventTitle={ev?.title}
              options={purchasableOptions}
              maxTicketsPerRequest={ev?.max_tickets_per_request ?? 10}
              onClose={handleCheckoutClose}
              onSuccess={handlePurchaseSuccess}
              finalizing={isFinalizing}
            />
          )}

          {pendingFinalize && (
            <div className="s26-overlay fixed inset-0 z-[1200] flex items-center justify-center bg-[rgba(3,19,39,0.55)] p-4 backdrop-blur-[6px]">
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="recover-title"
                className="s26-pop w-full max-w-md space-y-5 overflow-hidden rounded-[30px] bg-white p-7 shadow-[0_40px_100px_rgba(3,19,39,0.35)]">
                <div>
                  <h2
                    id="recover-title"
                    className="m-0 font-display text-2xl font-extrabold text-wha-navy">
                    Confirm your details
                  </h2>
                  <p className="mt-1 text-sm text-wha-ink-2">
                    Your payment went through successfully — we just need your
                    details to send your tickets.
                  </p>
                </div>

                <div className="flex flex-col gap-3">
                  {[
                    { id: "recover-name", label: "Full name", type: "text", auto: "name", value: recoverName, set: setRecoverName },
                    { id: "recover-email", label: "Email address", type: "email", auto: "email", value: recoverEmail, set: setRecoverEmail },
                    { id: "recover-phone", label: "Phone number", type: "tel", auto: "tel", value: recoverPhone, set: setRecoverPhone },
                  ].map((f) => (
                    <label key={f.id} htmlFor={f.id} className="flex flex-col gap-1.5">
                      <span className="text-sm font-bold text-wha-navy">{f.label}</span>
                      <input
                        id={f.id}
                        type={f.type}
                        autoComplete={f.auto}
                        value={f.value}
                        onChange={(e) => f.set(e.target.value)}
                        className="h-[52px] rounded-2xl border-[1.5px] border-wha-line px-4 text-[15px] text-wha-navy outline-none focus:border-wha-blue"
                      />
                    </label>
                  ))}
                  {recoverError && (
                    <p role="alert" className="m-0 text-sm font-medium text-red-600">
                      {recoverError}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleRecoverSubmit}
                  disabled={recovering}
                  className="s26-lift flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-wha-navy font-bold text-white disabled:opacity-50">
                  {recovering ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-label="Sending" />
                  ) : (
                    "Get my tickets"
                  )}
                </button>
              </div>
            </div>
          )}

          {/* ── Hero ── */}
          <section
            aria-labelledby="event-title"
            className={`relative h-[520px] overflow-hidden bg-wha-navy text-white md:h-[640px] ${UNDER_HEADER}`}>
            <span className="s26-lazy absolute inset-0">
              <Image
                fill
                priority
                fetchPriority="high"
                sizes="100vw"
                src={ev?.image || "/placeholder.svg"}
                alt={ev?.title || "Event image"}
                onLoad={() => setHeroLoaded(true)}
                className={cn(
                  "object-cover transition-opacity duration-300",
                  heroLoaded ? "opacity-100" : "opacity-0",
                )}
              />
            </span>
            <span
              aria-hidden="true"
              className="absolute inset-0 bg-[linear-gradient(180deg,rgba(5,30,58,0.25)_0%,rgba(5,30,58,0.2)_40%,rgba(5,30,58,0.92)_100%)]"
            />
            <div className={`${CONTAINER} absolute inset-x-0 bottom-10 flex flex-col gap-4 md:bottom-14`}>
              <div className="flex items-center gap-2">
                <Link
                  href="/"
                  className="s26-word flex h-[38px] items-center rounded-full bg-white/[0.14] px-4 text-[13px] font-bold text-white backdrop-blur-[10px] hover:text-white">
                  ‹ What’s On
                </Link>
                <span className="flex-1" />
                <button
                  type="button"
                  onClick={handleAddRemoveFavorite}
                  disabled={isPending}
                  aria-pressed={!!isEventFavorite}
                  aria-label={isEventFavorite ? "Remove from saved" : "Save this event"}
                  className="s26-heart flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.14] text-white backdrop-blur-[10px]">
                  {isPending ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <Heart className="h-5 w-5" fill={isEventFavorite ? "currentColor" : "none"} />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleShare}
                  aria-label="Share this event"
                  className="s26-lift flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.14] text-white backdrop-blur-[10px]">
                  <Share className="h-5 w-5" />
                </button>
              </div>
              {ev?.category && (
                <span className="s26-word font-label text-xs font-semibold uppercase tracking-[2px] text-[#9DB6E3]">
                  {ev.category}
                </span>
              )}
              <h1
                id="event-title"
                className="s26-big m-0 max-w-[1000px] font-display text-[clamp(40px,7vw,96px)] font-extrabold leading-[0.95] tracking-[-0.04em]">
                <span className="s26-word s26-w2">{title}</span>
              </h1>
              <ul className="s26-word s26-w3 m-0 flex list-none flex-wrap gap-2.5 p-0">
                <li className={chip}>
                  {dateText} · {timeText}
                </li>
                <li className={chip}>{venueText}</li>
                {hostName && <li className={chip}>{hostName}</li>}
              </ul>
            </div>
          </section>

          <div className={`${CONTAINER} flex flex-col items-start gap-14 pt-10 lg:flex-row lg:pt-14`}>
            {/* ── Tickets (first on phones, sticky sidebar on desktop) ── */}
            <aside
              aria-labelledby="tickets-title"
              className="s26-pop order-first flex w-full flex-col gap-4 rounded-[30px] bg-white p-7 shadow-[0_30px_80px_rgba(5,30,58,0.16)] lg:sticky lg:top-[100px] lg:order-last lg:-mt-[140px] lg:w-[400px] lg:shrink-0">
              <h2 id="tickets-title" className="m-0 font-display text-[28px] font-extrabold">
                Tickets
              </h2>

              {ev?.price_category === "registration" && (
                <p className="m-0 text-[15px] leading-relaxed">
                  Free entry. Register to get your free ticket.
                  {showRemaining && registrationRemaining !== null && (
                    <span className="block text-sm text-wha-muted">
                      {registrationRemaining} spot{registrationRemaining === 1 ? "" : "s"} left
                    </span>
                  )}
                </p>
              )}

              {ev?.price_category === "external" && (
                <p className="m-0 text-[15px] leading-relaxed">
                  {priceLabel ? `${priceLabel}. ` : ""}Tickets are sold on the
                  organiser’s website.
                </p>
              )}

              {ev?.price_category === "paid" && (
                <ul className="s26-stg m-0 flex list-none flex-col gap-3 p-0">
                  {optionsWithStatus.map((opt) => (
                    <li
                      key={opt.optionId}
                      className="flex items-center gap-3 rounded-[18px] bg-[#F7F9FE] px-4 py-3.5">
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="truncate font-bold">{opt.name}</span>
                        <span className="text-sm text-wha-muted">
                          {opt.status === "released"
                            ? showRemaining && opt.remaining !== null
                              ? `${opt.remaining} left`
                              : "On sale"
                            : opt.status === "upcoming"
                              ? `Coming soon${opt.release_date ? ` · ${formatDate(opt.release_date, "dd MMM")}` : ""}`
                              : opt.status === "closed"
                                ? "Sales closed"
                                : "Sold out"}
                        </span>
                      </span>
                      <span className="font-display text-xl font-extrabold">
                        {opt.price > 0 ? `A$${opt.price.toFixed(2)}` : "Free"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              {ticketAction}

              {ev?.price_category === "paid" && hasPurchasableOptions && (
                <p className="m-0 text-[13px] leading-normal text-wha-muted">
                  A booking fee of A$2 per ticket and a 2.5% card fee are added at
                  checkout. You choose how many tickets on the next step.
                </p>
              )}

              <dl className="m-0 flex flex-col gap-2.5 border-t border-[#EDF0F6] pt-4 text-sm">
                <div className="flex gap-2">
                  <dt className="w-16 shrink-0 text-wha-muted">When</dt>
                  <dd className="m-0 font-semibold">
                    {dateText}
                    <span className="block font-normal text-wha-ink-2">{timeText}</span>
                  </dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-16 shrink-0 text-wha-muted">Where</dt>
                  <dd className="m-0 font-semibold">
                    {ev?.location || venueText}
                    {ev?.location && (
                      <a
                        href={directionsHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 block font-bold text-wha-blue-dark hover:text-wha-navy">
                        Get directions ↗
                      </a>
                    )}
                  </dd>
                </div>
              </dl>
            </aside>

            {/* ── Tabs: about, location, host, rules, refunds ──
                Every panel stays in the HTML (inactive ones are only
                hidden), so search and answer engines still read them. */}
            <div className="flex w-full min-w-0 flex-1 flex-col gap-8 pb-10">
              <HashTabList
                tabs={eventTabs}
                active={activeTab}
                idPrefix="event"
                label={`${title} details`}
              />

              <div {...panelProps("about")}>
              <section aria-labelledby="about-title" className="flex flex-col gap-3.5">
                <h2 id="about-title" className={h2}>
                  About this event
                </h2>
                {ev?.description ? (
                  <div
                    dangerouslySetInnerHTML={{ __html: ev.description }}
                    className="text-[17px] leading-[1.7] text-[#253247] md:text-lg [&_a]:text-wha-blue-dark [&_a]:underline [&_li]:mb-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mb-4 [&_ul]:list-disc [&_ul]:pl-5"
                  />
                ) : (
                  <p className="m-0 text-wha-muted">The organiser hasn’t added a description yet.</p>
                )}
              </section>
              </div>

              <div {...panelProps("location")}>
              <section aria-labelledby="getting-title" className="flex flex-col gap-3.5">
                <h2 id="getting-title" className={h2}>
                  Getting there
                </h2>
                {/* Leaflet can't size itself inside a hidden panel, so the
                    map only mounts while this tab is open. */}
                {activeTab === "location" && ev?.latitude && ev?.longitude && (
                  <div className="relative z-0 h-[260px] w-full overflow-hidden rounded-[28px] bg-wha-ice md:h-[300px]">
                    <EventLocationMap
                      latitude={ev.latitude}
                      longitude={ev.longitude}
                      location={ev.location}
                    />
                  </div>
                )}
                <p className="m-0 text-[15px] text-wha-ink-2">
                  {ev?.location || venueText}
                  {ev?.location && (
                    <a
                      href={directionsHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="pl-2 font-bold text-wha-blue-dark hover:text-wha-navy">
                      Get directions ↗
                    </a>
                  )}
                </p>
              </section>
              </div>

              {showHost && (
              <div {...panelProps("host")}>
              <div className="flex flex-col gap-8">
              {(hostName || ev?.user) && (
                <section aria-labelledby="host-title" className="flex flex-col gap-3.5">
                  <h2 id="host-title" className={h2}>
                    Host
                  </h2>
                  <div className="flex items-center gap-4 rounded-[22px] border border-[#E8EDF5] bg-white p-5">
                    <span className="s26-lazy relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl">
                      <Image
                        src={(ev?.host_name ? ev?.image : ev?.user?.image) || "/placeholder.svg"}
                        alt=""
                        fill
                        sizes="64px"
                        className="object-cover"
                      />
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <h3 className="m-0 font-display text-xl font-bold">
                        {hostName || "Organiser"}
                      </h3>
                      {ev?.user?.city && (
                        <span className="text-sm text-wha-muted">{ev.user.city}</span>
                      )}
                      {!ev?.host_name && (ev?.reviews?.length ?? 0) > 0 && (
                        <span className="flex items-center gap-1 text-sm text-wha-ink-2">
                          <Star className="h-4 w-4 fill-wha-wattle text-wha-wattle" aria-hidden="true" />
                          {averageRating.toFixed(1)} ({ev?.reviews?.length} review
                          {ev?.reviews?.length === 1 ? "" : "s"})
                        </span>
                      )}
                      {ev?.host_name && (
                        <span className="flex flex-col gap-0.5 text-sm text-wha-ink-2">
                          {ev?.phone_number && (
                            <a href={`tel:${ev.phone_number}`} className="text-wha-blue-dark hover:text-wha-navy">
                              {ev.phone_number}
                            </a>
                          )}
                          {ev?.email && (
                            <a href={`mailto:${ev.email}`} className="text-wha-blue-dark hover:text-wha-navy">
                              {ev.email}
                            </a>
                          )}
                          {ev?.website_link && (
                            <a
                              href={`https://${ev.website_link}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-wha-blue-dark hover:text-wha-navy">
                              {ev.website_link}
                            </a>
                          )}
                        </span>
                      )}
                      {ev?.user?.business_name && businessSlug && (
                        <Link
                          href={`/businesses/${businessSlug}`}
                          className="text-sm font-bold text-wha-blue-dark hover:text-wha-navy">
                          {ev?.host_name ? `Hosted by ${ev.user.business_name}` : "See their page"} ›
                        </Link>
                      )}
                    </div>
                  </div>
                </section>
              )}

              {ev?.support_details && (
                <section aria-labelledby="support-title" className="flex flex-col gap-3.5">
                  <h2 id="support-title" className={h2}>
                    Support details
                  </h2>
                  {textCard(ev.support_details)}
                </section>
              )}
              </div>
              </div>
              )}

              {ev?.event_rules && (
                <div {...panelProps("rules")}>
                  <section aria-labelledby="rules-title" className="flex flex-col gap-3.5">
                    <h2 id="rules-title" className={h2}>
                      Event rules
                    </h2>
                    {textCard(ev.event_rules)}
                  </section>
                </div>
              )}

              {ev?.refund_policy && (
                <div {...panelProps("refunds")}>
                  <section aria-labelledby="refunds-title" className="flex flex-col gap-3.5">
                    <h2 id="refunds-title" className={h2}>
                      Refund policy
                    </h2>
                    {textCard(ev.refund_policy)}
                  </section>
                </div>
              )}

              {moreLikeThis}
            </div>
          </div>

          {/* ── Phone/tablet buy bar, above the bottom nav ── */}
          <div className="fixed inset-x-0 bottom-[calc(58px+env(safe-area-inset-bottom))] z-40 border-t border-wha-line bg-white/95 backdrop-blur-xl lg:hidden">
            <div className="flex items-center gap-3 px-5 py-3">
              <p className="m-0 min-w-0 flex-1 truncate text-sm">
                <span className="block truncate font-bold">{title}</span>
                {priceLabel && <span className="text-wha-muted">{priceLabel}</span>}
              </p>
              <div className="w-auto shrink-0 [&>*]:h-11 [&>*]:px-5 [&>*]:text-sm">{ticketAction}</div>
            </div>
          </div>
        </>
      )}
    </main>
  );
}
