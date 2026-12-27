"use client";

import { useEffect, useState } from "react";
import { use } from "react";
import { Check, MapPin, Loader2, Ticket } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useGetSingleDeal } from "@/services/deal.service";
import { formatDate } from "date-fns";
import DealNotFoundPage from "./DealNotFound";
import {
  useGetRedeem,
  useRedeemCode,
  useRedeemMultipleCode,
} from "@/services/redeemandverify.service";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import Image from "next/image";
import StripeCheckout from "../Stripe/CheckOut";
import { CONTAINER, UNDER_HEADER } from "../Site2026/layout";

function isPromise<T>(value: any): value is Promise<T> {
  return !!value && typeof value.then === "function";
}

function DealDetailSkeleton() {
  const block = "s26-sk rounded-2xl bg-[#E9EEF6]";
  return (
    <div aria-busy="true" aria-label="Loading deal" className="bg-wha-page">
      <div className={`relative h-[460px] bg-wha-navy md:h-[560px] ${UNDER_HEADER}`}>
        <div className={`${CONTAINER} absolute inset-x-0 bottom-10 flex flex-col gap-4 md:bottom-14`}>
          <span className="s26-sk h-14 w-[min(600px,90%)] rounded-2xl bg-white/15 md:h-20" />
          <span className="s26-sk h-10 w-60 rounded-full bg-white/15" />
        </div>
      </div>
      <div className={`${CONTAINER} flex flex-col gap-4 py-10`}>
        <span className={`${block} h-9 w-56`} />
        <span className={`${block} h-4 w-full`} />
        <span className={`${block} h-4 w-3/4`} />
      </div>
    </div>
  );
}

export default function DealDetailPage({ params }: { params: { id: string } }) {
  let unwrappedParams: { id: string };
  if (isPromise(params)) {
    unwrappedParams = use(params) as { id: string };
  } else {
    unwrappedParams = params;
  }

  const [isModalOpen, setIsModalOpen] = useState(false);

  const { data: deal, isLoading } = useGetSingleDeal(unwrappedParams.id);
  const router = useRouter();
  const { data: session } = useSession();
  const [redemptionResult, setRedemptionResult] = useState<{
    success: boolean;
    message: string;
    code?: string;
    status: string;
  } | null>(null);
  const { mutate, isPending } = useRedeemCode();
  const { data } = useGetRedeem();
  const queryClient = useQueryClient();
  const { mutate: multipleMutate, isPending: isPendingMultiple } =
    useRedeemMultipleCode();
  const [quantity, setQuantity] = useState(1);

  const userRedemption = data?.data?.find(
    (redemption: any) =>
      redemption.user === session?.user?.id &&
      redemption.deal === deal?.data?._id,
  );

  useEffect(() => {
    if (!userRedemption) return;
    setTimeout(
      () =>
        setRedemptionResult({
          success: true,
          message: "success",
          code: userRedemption?.uniqueKey,
          status: userRedemption.status,
        }),
      0,
    );
  }, [userRedemption]);

  const finalizeRedemption = (id: string) => {
    multipleMutate(
      {
        dealId: deal?.data?._id ?? "",
        userId: session?.user.id ?? "",
        business: deal?.data?.user?._id ?? "",
        quantity: quantity,
        paymentIntentId: id,
      },
      {
        onSuccess: (data) => {
          setRedemptionResult({
            success: true,
            message: "success",
            code: data.uniqueKey,
            status: "pending",
          });
          queryClient.invalidateQueries({ queryKey: ["redeem"] });
          toast.success("Payment successful! Your QR code is ready.");
          setIsModalOpen(false);
        },
        onError: (error) => {
          toast.error(error.message || "Verification failed");
        },
      },
    );
  };

  const handleRedeemClick = async () => {
    if (!session?.user) return router.push("/auth");

    if (deal?.data.price && deal?.data.price > 0) {
      setIsModalOpen(true);
      return;
    }

    mutate(
      {
        dealId: deal?.data._id ?? "",
        userId: session.user.id,
        business: deal?.data.user._id ?? "",
      },
      {
        onSuccess: (data) => {
          setRedemptionResult({
            success: true,
            message: "success",
            code: data.uniqueKey,
            status: "pending",
          });
          queryClient.invalidateQueries({ queryKey: ["redeem"] });
          toast.success("Your QR code is ready.");
          setIsModalOpen(false);
        },
      },
    );
  };

  if (isLoading) return <DealDetailSkeleton />;
  if (!deal?.data) return <DealNotFoundPage />;

  const slug =
    deal?.data?.user?.business_name &&
    deal.data.user.business_name.toLowerCase().replace(/[^a-z0-9]/g, "");

  const isVerified = redemptionResult?.status === "verified";
  const isClaimed = redemptionResult?.success && !isVerified;

  const d = deal.data;
  const finalPrice = d.price
    ? (d.price - (d.price * d.discount_percentage) / 100).toFixed(2)
    : null;
  const chip =
    "flex h-10 items-center rounded-full bg-white/[0.14] px-4 text-sm font-bold backdrop-blur-[10px]";
  const h2 =
    "m-0 font-display text-[28px] font-extrabold tracking-[-0.02em] md:text-[34px]";

  return (
    <main className="s26-pg bg-wha-page pb-16 text-wha-navy">
      {isModalOpen && (
        <StripeCheckout
          dealId={d._id}
          price={finalPrice || ""}
          onClose={() => setIsModalOpen(false)}
          onSuccess={(id: string) => {
            finalizeRedemption(id);
          }}
          quantity={quantity}
          setQuantity={setQuantity}
        />
      )}

      {/* ── Hero ── */}
      <section
        aria-labelledby="deal-title"
        className={`relative h-[460px] overflow-hidden bg-wha-navy text-white md:h-[560px] ${UNDER_HEADER}`}>
        <span className="s26-lazy absolute inset-0">
          <Image
            src={d.image || "/placeholder.png"}
            alt={d.title}
            fill
            priority
            sizes="100vw"
            className="object-cover"
          />
        </span>
        <span
          aria-hidden="true"
          className="absolute inset-0 bg-[linear-gradient(180deg,rgba(5,30,58,0.25)_0%,rgba(5,30,58,0.2)_40%,rgba(5,30,58,0.92)_100%)]"
        />
        <div className={`${CONTAINER} absolute inset-x-0 bottom-10 flex flex-col gap-4 md:bottom-14`}>
          <Link
            href="/deals"
            className="s26-word flex h-[38px] items-center self-start rounded-full bg-white/[0.14] px-4 text-[13px] font-bold text-white backdrop-blur-[10px] hover:text-white">
            ‹ Deals
          </Link>
          <h1
            id="deal-title"
            className="s26-big m-0 max-w-[1000px] font-display text-[clamp(38px,6vw,84px)] font-extrabold leading-[0.95] tracking-[-0.04em]">
            <span className="s26-word s26-w2">{d.title}</span>
          </h1>
          <ul className="s26-word s26-w3 m-0 flex list-none flex-wrap gap-2.5 p-0">
            {d.discount_percentage > 0 && (
              <li className={`${chip} bg-wha-green/90`}>{d.discount_percentage}% off</li>
            )}
            {d.valid_till && (
              <li className={chip}>Until {formatDate(d.valid_till, "d MMM yyyy")}</li>
            )}
            {d.user?.business_name && <li className={chip}>{d.user.business_name}</li>}
          </ul>
        </div>
      </section>

      <div className={`${CONTAINER} flex flex-col items-start gap-14 pt-10 lg:flex-row lg:pt-14`}>
        {/* ── Claim card ── */}
        <aside
          aria-labelledby="deal-claim-title"
          className="s26-pop order-first flex w-full flex-col gap-4 rounded-[30px] bg-white p-7 shadow-[0_30px_80px_rgba(5,30,58,0.16)] lg:sticky lg:top-[100px] lg:order-last lg:-mt-[140px] lg:w-[400px] lg:shrink-0">
          <h2 id="deal-claim-title" className="m-0 font-display text-[28px] font-extrabold">
            Get this deal
          </h2>
          <p className="m-0 flex items-baseline gap-3">
            <span className="font-display text-[34px] font-extrabold">
              {finalPrice ? `A$${finalPrice}` : "Free"}
            </span>
            {d.discount_percentage > 0 && d.price > 0 && (
              <span className="text-lg text-wha-muted line-through">
                <span className="sr-only">Was </span>A${d.price}
              </span>
            )}
          </p>

          {isClaimed ? (
            <div className="flex flex-col items-center gap-3 rounded-[22px] bg-[#E9F7EF] px-6 py-7 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-wha-green">
                <Check className="h-6 w-6" aria-hidden="true" />
              </span>
              <p className="m-0 font-bold">Your ticket is ready.</p>
              <button
                type="button"
                onClick={() => router.push("/dashboard/tickets")}
                className="s26-lift flex h-11 items-center justify-center rounded-full border-[1.5px] border-wha-navy bg-white px-6 text-sm font-bold text-wha-navy">
                View ticket
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={handleRedeemClick}
                disabled={isPending || isPendingMultiple}
                className="s26-lift flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-wha-navy px-[26px] text-[15px] font-bold text-white disabled:cursor-not-allowed disabled:opacity-60">
                {isPending || isPendingMultiple ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Claiming…
                  </>
                ) : (
                  <>
                    <Ticket className="h-5 w-5" aria-hidden="true" />
                    {finalPrice ? `Claim for A$${finalPrice}` : "Claim for free"}
                  </>
                )}
              </button>
              <p className="m-0 text-[13px] text-wha-muted">
                Tap to claim your exclusive offer.
              </p>
            </>
          )}

          <dl className="m-0 flex flex-col gap-2.5 border-t border-[#EDF0F6] pt-4 text-sm">
            {d.valid_till && (
              <div className="flex gap-2">
                <dt className="w-16 shrink-0 text-wha-muted">Valid</dt>
                <dd className="m-0 font-semibold">
                  Until {formatDate(d.valid_till, "EEEE, dd MMM yyyy")}
                </dd>
              </div>
            )}
            <div className="flex gap-2">
              <dt className="w-16 shrink-0 text-wha-muted">Status</dt>
              <dd className="m-0 font-semibold">
                {isVerified
                  ? "Used"
                  : isClaimed
                    ? "Claimed — pending verification"
                    : "Available to claim"}
              </dd>
            </div>
          </dl>
        </aside>

        {/* ── Details ── */}
        <div className="flex w-full min-w-0 flex-1 flex-col gap-12 pb-10">
          <section aria-labelledby="deal-about" className="s26-rv flex flex-col gap-3.5">
            <h2 id="deal-about" className={h2}>
              About this deal
            </h2>
            <p className="m-0 whitespace-pre-line text-[17px] leading-[1.7] text-[#253247] md:text-lg">
              {d.description}
            </p>
          </section>

          {d.terms_for_the_deal && (
            <section aria-labelledby="deal-terms" className="s26-rv flex flex-col gap-3.5">
              <h2 id="deal-terms" className={h2}>
                Terms &amp; conditions
              </h2>
              <p className="m-0 whitespace-pre-line rounded-[22px] border border-[#E8EDF5] bg-white p-5 text-[15px] leading-relaxed text-[#253247]">
                {d.terms_for_the_deal}
              </p>
            </section>
          )}

          {d.user && (
            <section aria-labelledby="deal-business" className="s26-rv flex flex-col gap-3.5">
              <h2 id="deal-business" className={h2}>
                Business
              </h2>
              <Link
                href={`/businesses/${slug}`}
                className="s26-lift flex items-center gap-4 rounded-[22px] border border-[#E8EDF5] bg-white p-5 text-wha-navy hover:text-wha-navy">
                <span className="s26-lazy relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl">
                  <Image
                    fill
                    src={d.user.image || "/placeholder.svg"}
                    alt=""
                    sizes="64px"
                    className="object-cover"
                  />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="truncate font-display text-xl font-bold">
                    {d.user.business_name}
                  </span>
                  {(d.user.location || d.user.city) && (
                    <span className="flex items-center gap-1 text-sm text-wha-ink-2">
                      <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {d.user.location || d.user.city}
                    </span>
                  )}
                </span>
                <span aria-hidden="true" className="text-lg font-bold text-wha-blue-dark">
                  ›
                </span>
              </Link>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
