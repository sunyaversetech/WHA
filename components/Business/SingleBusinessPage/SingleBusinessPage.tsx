"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  X,
  BadgeCheck,
  Star,
  Heart,
  Share2,
  MapPin,
  Loader2,
  Clock,
  User,
  Check,
} from "lucide-react";
import { useGetSingleBusiness } from "@/services/business.service";
import BusinessReviewSection from "@/components/Business/Comment";

// Leaflet needs `window` and is a meaningful chunk of JS for a below-the-
// fold map — loaded only on the client, same pattern already used by the
// business LISTING page's map (components/Business/SearchMap.tsx), instead
// of bloating every business profile page's initial bundle.
const MapComponent = dynamic(() => import("./Map"), { ssr: false });
import { useGetReview } from "@/services/review.service";
import {
  useCreateFavroite,
  useGetUserFavroite,
} from "@/services/favroite.service";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import Loading from "./BusinessSkeleton";
import BusinessHours from "./Hours";
import { useAuthModal } from "@/components/Auth/DialogLogin/use-auth-model";
import EventCard from "@/components/cards/event-card";
import { EventFormValues } from "@/components/Dashboard/Events/EventsForm";
import DealCard from "@/components/cards/deal-card";
import EventDrawer from "./EventDrawer";
import DealDrawer from "./DealDrawer";
import ServiceBookingList from "./Bookings/Bookings";
import { CONTAINER } from "@/components/Site2026/layout";
import { cn } from "@/lib/utils";

/* ─────────────────── design tokens ─────────────────── */
const T = {
  navy: "#051E3A",
  navyDark: "#051E3A",
  blue: "#2A59B2",
  gray: "#5B6B82",
  lightGray: "#5B6B82",
  border: "#E8EDF5",
  bg: "#F4F7FC",
  white: "#fff",
};

/* ─────────────────── tiny helpers ─────────────────── */
function Divider({ my = 32 }: { my?: number }) {
  return (
    <div
      style={{
        height: 1,
        background: T.border,
        margin: `${my}px 0`,
      }}
    />
  );
}

function SecTitle({
  children,
  action,
}: {
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        marginBottom: 20,
      }}>
      <h2 className="m-0 font-display text-[26px] font-extrabold tracking-[-0.02em] text-wha-navy md:text-[30px]">
        {children}
      </h2>
      {action}
    </div>
  );
}

function StarRow({ rating, size = 14 }: { rating: number; size?: number }) {
  return (
    <div style={{ display: "flex", gap: 2 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          size={size}
          fill={i <= Math.round(rating) ? "#f5b301" : T.border}
          color={i <= Math.round(rating) ? "#f5b301" : T.border}
        />
      ))}
    </div>
  );
}

function RatingSummary({
  ratingNum,
  totalReviews,
  category,
}: {
  ratingNum: number | null;
  totalReviews: number;
  category: string;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        flexWrap: "wrap",
      }}>
      {ratingNum ? (
        <>
          <StarRow rating={ratingNum} />
          <span style={{ fontSize: 14, fontWeight: 700, color: T.navy }}>
            {ratingNum.toFixed(1)}
          </span>
          <span style={{ fontSize: 14, color: T.gray }}>
            ({totalReviews} review{totalReviews !== 1 ? "s" : ""})
          </span>
        </>
      ) : (
        <>
          <StarRow rating={0} />
          <span style={{ fontSize: 13, color: T.lightGray }}>
            No reviews yet
          </span>
        </>
      )}
      {category && (
        <>
          <span style={{ color: T.lightGray }}>·</span>
          <span
            style={{
              fontSize: 14,
              color: T.gray,
              textTransform: "capitalize",
            }}>
            {category}
          </span>
        </>
      )}
    </div>
  );
}

/* ─────────────────── new schedule display ─────────────────── */
const DAY_MAP: Record<string, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};
const DAY_ORDER = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

function NewScheduleDisplay({
  schedule,
  is24_7,
}: {
  schedule: Record<string, any> | null;
  is24_7: boolean;
}) {
  const todayKey = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"][
    new Date().getDay()
  ];

  if (is24_7) {
    return (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          color: "#16a34a",
          fontWeight: 600,
          fontSize: 14,
        }}>
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: "50%",
            background: "#22c55e",
            display: "inline-block",
          }}
        />
        Open 24 / 7
      </span>
    );
  }

  if (!schedule) {
    return (
      <p style={{ fontSize: 14, color: T.lightGray }}>Hours not available</p>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {DAY_ORDER.map((key) => {
        const day = schedule[key] ?? { open: false, slots: [] };
        const isToday = key === todayKey;
        const slot = day.slots?.[0];
        return (
          <div
            key={key}
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: 13,
              fontWeight: isToday ? 700 : 400,
              color: isToday ? T.navy : T.gray,
            }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  background: day.open ? "#22c55e" : T.border,
                  flexShrink: 0,
                }}
              />
              <span style={{ width: 90 }}>{DAY_MAP[key]}</span>
            </div>
            <span style={{ textAlign: "right" }}>
              {day.open && slot ? `${slot.from} – ${slot.to}` : "Closed"}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/* ── Tabs ─────────────────────────────────────────────────────
   The open tab lives in the URL hash (#reviews, #location…) so a tab can be
   linked to and survives a reload. Reading it through useSyncExternalStore
   keeps the server render (no hash) and the first client render in step:
   both start on Services. */
type BizTab = "services" | "team" | "reviews" | "photos" | "about" | "location";

// Old in-page anchors map onto the tab that now holds that content.
const HASH_TO_TAB: Record<string, BizTab> = {
  services: "services",
  events: "services",
  deals: "services",
  team: "team",
  reviews: "reviews",
  photos: "photos",
  portfolio: "photos",
  about: "about",
  location: "location",
};

function subscribeHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}
const readHash = () => window.location.hash.slice(1);
const serverHash = () => "";

function selectTab(tab: BizTab) {
  const url = `${window.location.pathname}${window.location.search}#${tab}`;
  // replaceState doesn't jump the page to the section; announce the change
  // ourselves so the hash store picks it up.
  window.history.replaceState(window.history.state, "", url);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

function TeamCircle({ emp }: { emp: any }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 8,
        flexShrink: 0,
        width: 80,
      }}>
      <div
        style={{
          width: 68,
          height: 68,
          borderRadius: "50%",
          background: T.bg,
          border: `2px solid ${T.border}`,
          overflow: "hidden",
          position: "relative",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}>
        {emp.employee_photo ? (
          <Image
            fill
            src={emp.employee_photo}
            alt={emp.full_name}
            style={{ objectFit: "cover" }}
            sizes="68px"
          />
        ) : (
          <User size={28} color={T.lightGray} />
        )}
      </div>
      <span
        style={{
          fontSize: 12,
          fontWeight: 600,
          color: T.navy,
          textAlign: "center",
          lineHeight: 1.3,
          wordBreak: "break-word",
          maxWidth: 76,
        }}>
        {emp.full_name?.split(" ")[0] ?? "Staff"}
      </span>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   MAIN COMPONENT
═══════════════════════════════════════════════════════════ */
export default function BusinessPage() {
  const { data, isLoading } = useGetSingleBusiness();
  const { mutate, isPending } = useCreateFavroite();
  const { onOpen } = useAuthModal();
  const router = useRouter();
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  const businessId = data?.data?._id;
  const slug = data?.data?.business_name
    ?.toLowerCase()
    .replace(/[^a-z0-9]/g, "");

  const { data: reviews } = useGetReview(slug ?? "");
  const { data: userFavorites } = useGetUserFavroite();

  const [portfolioExpanded, setPortfolioExpanded] = useState(false);
  const [portfolioImagesExpanded, setPortfolioImagesExpanded] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const hash = useSyncExternalStore(subscribeHash, readHash, serverHash);
  const allImages = useMemo(() => {
    const imgs = data?.data?.venue_images ?? [];
    return imgs.length > 0 ? imgs : [data?.data?.image || "/placeholder.svg"];
  }, [data]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const len = allImages.length;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") setLightboxIndex((i) => (i - 1 + len) % len);
      if (e.key === "ArrowRight") setLightboxIndex((i) => (i + 1) % len);
      if (e.key === "Escape") setLightboxOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxOpen, allImages]);

  const isBusinessFavorite = userFavorites?.data?.business?.some(
    (item) => (item._id ?? "").toString() === businessId?.toString(),
  );

  const avgRating =
    reviews?.data && reviews.data.length > 0
      ? reviews.data.reduce((acc, r) => acc + r.rating, 0) / reviews.data.length
      : null;

  const totalReviews = reviews?.data?.length ?? 0;

  const teamMembers = useMemo(() => {
    const map = new Map<string, any>();
    data?.data?.services?.forEach((s: any) => {
      s.assigned_employees?.forEach((emp: any) => {
        if (emp?._id) map.set(emp._id, emp);
      });
    });
    return Array.from(map.values());
  }, [data?.data?.services]);

  const activeServices = useMemo(
    () => (data?.data?.services ?? []).filter((s: any) => s.is_active),
    [data?.data?.services],
  );

  const handleShare = async () => {
    try {
      if (navigator.share) {
        await navigator.share({
          title: data?.data?.business_name ?? "Business",
          url: window.location.href,
        });
      } else {
        await navigator.clipboard.writeText(window.location.href);
        toast.success("Link copied");
      }
    } catch {}
  };

  const handleFav = () => {
    if (!session) {
      onOpen();
      return;
    }
    mutate(
      { item_id: businessId, item_type: "User" },
      {
        onSuccess: (msg) => {
          router.refresh();
          toast.success(msg.message);
          queryClient.invalidateQueries({ queryKey: ["favroite"] });
        },
        onError: () => toast.error("Failed to update favourites"),
      },
    );
  };

  if (isLoading) return <Loading />;

  const biz = data?.data;
  const name = biz?.business_name ?? "Business";
  const category = biz?.business_category ?? "";
  const city =
    biz?.city === "other" ? (biz?.city_name ?? "") : (biz?.city ?? "");
  const address = biz?.location ?? "";
  const events = biz?.event ?? [];
  const deals = biz?.deal ?? [];
  const hasGeo = !!(biz?.latitude && biz?.longitude);

  const community: string[] = biz?.community ?? [];
  const venueImages: string[] = biz?.venue_images ?? [];
  const portfolioImages: string[] = biz?.portfolio_images ?? [];
  const is24_7: boolean = biz?.is24_7 ?? false;
  const newSchedule = biz?.schedule ?? null;
  const businessType: string | null = biz?.business_type ?? null;
  const openLightbox = (idx: number) => {
    setLightboxIndex(idx);
    setLightboxOpen(true);
  };

  const ratingNum = avgRating ? Number(avgRating.toFixed(1)) : null;

  // Team and Photos only appear when there is something to show.
  const tabShown: Record<BizTab, boolean> = {
    services: true,
    team: teamMembers.length > 0,
    reviews: true,
    photos: venueImages.length > 0 || portfolioImages.length > 0,
    about: true,
    location: true,
  };
  const hashTab = HASH_TO_TAB[hash];
  const activeTab: BizTab = hashTab && tabShown[hashTab] ? hashTab : "services";

  const MainContent = () => (
    <div>
      {/* {community.length > 0 && (
        <>
          <section style={{ marginBottom: 28 }}>
            <SecTitle>Community</SecTitle>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {typeof community === "object" ? (
                community.map((c) => (
                  <span
                    key={c}
                    style={{
                      padding: "6px 14px",
                      borderRadius: 9999,
                      background: "#eff6ff",
                      color: T.navy,
                      fontSize: 13,
                      fontWeight: 600,
                      border: `1px solid #dbeafe`,
                    }}>
                    {c}
                  </span>
                ))
              ) : (
                <span
                  style={{
                    padding: "6px 14px",
                    borderRadius: 9999,
                    background: "#eff6ff",
                    color: T.navy,
                    fontSize: 13,
                    fontWeight: 600,
                    border: `1px solid #dbeafe`,
                  }}>
                  {community}
                </span>
              )}
            </div>
          </section>
          <Divider my={0} />
          <div style={{ height: 28 }} />
        </>
      )} */}

      {/* Every panel stays in the HTML (inactive ones are only hidden), so
          search engines and answer engines still read reviews, hours and
          location; only the open tab is shown. */}
      <div
        role="tabpanel"
        id="biz-panel-services"
        aria-labelledby="biz-tab-services"
        tabIndex={0}
        hidden={activeTab !== "services"}
        className="focus-visible:outline-none">
      <section id="services" className="scroll-mt-[120px]">
        <SecTitle>
          Services
          {activeServices.length > 0 && (
            <span
              style={{
                fontSize: 13,
                color: T.gray,
                fontWeight: 500,
                marginLeft: 8,
              }}>
              {activeServices.length} available
            </span>
          )}
        </SecTitle>
        <ServiceBookingList services={biz?.services ?? []} />
      </section>

      {events.length > 0 && (
        <>
          <Divider />
          <section id="events" className="scroll-mt-[120px]">
            <SecTitle>Events</SecTitle>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
                gap: 16,
              }}>
              {events.slice(0, 2).map((item: EventFormValues) => (
                <EventCard key={item._id} event={item} />
              ))}
            </div>
            {events.length > 2 && (
              <div style={{ marginTop: 14, textAlign: "center" }}>
                <EventDrawer event={events} user={name} />
              </div>
            )}
          </section>
        </>
      )}

      {deals.length > 0 && (
        <>
          <Divider />
          <section id="deals" className="scroll-mt-[120px]">
            <SecTitle>Deals</SecTitle>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
                gap: 16,
              }}>
              {deals.slice(0, 2).map((item: any) => (
                <DealCard key={item._id} deal={item} />
              ))}
            </div>
            {deals.length > 2 && (
              <div style={{ marginTop: 14, textAlign: "center" }}>
                <DealDrawer deal={deals} user={name} />
              </div>
            )}
          </section>
        </>
      )}

      </div>
      {tabShown.team && (
      <div
        role="tabpanel"
        id="biz-panel-team"
        aria-labelledby="biz-tab-team"
        tabIndex={0}
        hidden={activeTab !== "team"}
        className="focus-visible:outline-none">
          <section id="team" className="scroll-mt-[120px]">
            <SecTitle>Team</SecTitle>
            <div
              style={{
                display: "flex",
                gap: 16,
                overflowX: "auto",
                paddingBottom: 8,
                scrollbarWidth: "none",
              }}>
              {teamMembers.map((emp: any) => (
                <TeamCircle key={emp._id} emp={emp} />
              ))}
            </div>
          </section>

      </div>
      )}
      <div
        role="tabpanel"
        id="biz-panel-reviews"
        aria-labelledby="biz-tab-reviews"
        tabIndex={0}
        hidden={activeTab !== "reviews"}
        className="focus-visible:outline-none">
      <section id="reviews" className="scroll-mt-[120px]">
        <BusinessReviewSection
          reviews={reviews?.data || []}
          businessId={businessId}
        />
      </section>

      </div>
      {tabShown.photos && (
      <div
        role="tabpanel"
        id="biz-panel-photos"
        aria-labelledby="biz-tab-photos"
        tabIndex={0}
        hidden={activeTab !== "photos"}
        className="focus-visible:outline-none">
      {venueImages.length > 0 && (
        <>
          <section id="photos" className="scroll-mt-[120px]">
            <SecTitle>Venue photos</SecTitle>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, 1fr)",
                gap: 4,
                borderRadius: 16,
                overflow: "hidden",
              }}>
              {venueImages
                .slice(0, portfolioExpanded ? venueImages.length : 9)
                .map((src, i) => (
                  <div
                    key={i}
                    style={{
                      position: "relative",
                      aspectRatio: "1",
                      background: T.bg,
                      overflow: "hidden",
                    }}>
                    <Image
                      fill
                      src={src}
                      alt="Venue"
                      style={{ objectFit: "cover" }}
                      sizes="(max-width: 768px) 33vw, 200px"
                    />
                    {!portfolioExpanded &&
                      i === 8 &&
                      venueImages.length > 9 && (
                        <div
                          style={{
                            position: "absolute",
                            inset: 0,
                            background: "rgba(2,12,26,0.55)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            cursor: "pointer",
                          }}
                          onClick={() => setPortfolioExpanded(true)}>
                          <span
                            style={{
                              color: T.white,
                              fontSize: 22,
                              fontWeight: 800,
                            }}>
                            +{venueImages.length - 9}
                          </span>
                        </div>
                      )}
                  </div>
                ))}
            </div>
          </section>
        </>
      )}

      {/* PORTFOLIO */}
      {portfolioImages.length > 0 && (
        <>
          {venueImages.length > 0 && <Divider />}
          <section id="portfolio" className="scroll-mt-[120px]">
            <SecTitle>Portfolio</SecTitle>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, 1fr)",
                gap: 4,
                borderRadius: 16,
                overflow: "hidden",
              }}>
              {portfolioImages
                .slice(0, portfolioImagesExpanded ? portfolioImages.length : 9)
                .map((src, i) => (
                  <div
                    key={i}
                    style={{
                      position: "relative",
                      aspectRatio: "1",
                      background: T.bg,
                      overflow: "hidden",
                    }}>
                    <Image
                      fill
                      src={src}
                      alt="Portfolio"
                      style={{ objectFit: "cover" }}
                      sizes="(max-width: 768px) 33vw, 200px"
                    />
                    {!portfolioImagesExpanded &&
                      i === 8 &&
                      portfolioImages.length > 9 && (
                        <div
                          style={{
                            position: "absolute",
                            inset: 0,
                            background: "rgba(2,12,26,0.55)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            cursor: "pointer",
                          }}
                          onClick={() => setPortfolioImagesExpanded(true)}>
                          <span
                            style={{
                              color: T.white,
                              fontSize: 22,
                              fontWeight: 800,
                            }}>
                            +{portfolioImages.length - 9}
                          </span>
                        </div>
                      )}
                  </div>
                ))}
            </div>
          </section>
        </>
      )}

      </div>
      )}
      <div
        role="tabpanel"
        id="biz-panel-about"
        aria-labelledby="biz-tab-about"
        tabIndex={0}
        hidden={activeTab !== "about"}
        className="focus-visible:outline-none">
      <section id="about" className="scroll-mt-[120px]">
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 40,
          }}
          className="max-sm:grid-cols-1">
          {/* Opening times */}
          <div>
            <SecTitle>Opening times</SecTitle>
            {biz?.hours ? (
              <BusinessHours hours={biz.hours} open />
            ) : (
              <NewScheduleDisplay schedule={newSchedule} is24_7={is24_7} />
            )}
          </div>

          {/* Additional information */}
          <div>
            <SecTitle>Additional information</SecTitle>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {[
                "Accepts online bookings",
                "Instant confirmation",
                "Accepts card payments",
                biz?.verified ? "Verified business" : null,
                biz?.abn_number ? `ABN: ${biz.abn_number}` : null,
              ]
                .filter(Boolean)
                .map((item) => (
                  <div
                    key={item as string}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      fontSize: 14,
                      color: T.navy,
                    }}>
                    <div
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: "50%",
                        background: "#e8f5e9",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}>
                      <Check size={11} color="#2e7d32" strokeWidth={3} />
                    </div>
                    {item}
                  </div>
                ))}
            </div>
          </div>
        </div>
      </section>

      </div>
      <div
        role="tabpanel"
        id="biz-panel-location"
        aria-labelledby="biz-tab-location"
        tabIndex={0}
        hidden={activeTab !== "location"}
        className="focus-visible:outline-none">
      <section id="location" className="scroll-mt-[120px]" style={{ paddingBottom: 40 }}>
        <SecTitle>Location</SecTitle>
        {/* Leaflet can't size itself inside a hidden panel, so the map only
            mounts while this tab is open. */}
        {hasGeo ? (
          activeTab === "location" && (
          <div style={{ borderRadius: 16, overflow: "hidden", height: 280 }}>
            <MapComponent
              latitude={biz.latitude}
              longitude={biz.longitude}
              business={biz}
            />
          </div>
          )
        ) : (
          <div
            style={{
              height: 200,
              borderRadius: 16,
              background: T.bg,
              border: `1px dashed ${T.border}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: T.lightGray,
              fontSize: 14,
            }}>
            No location available
          </div>
        )}
        {address && (
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 8,
              marginTop: 14,
            }}>
            <MapPin
              size={15}
              color={T.gray}
              style={{ flexShrink: 0, marginTop: 2 }}
            />
            <div style={{ fontSize: 14, color: T.gray }}>
              {address}
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: "block",
                  color: T.blue,
                  fontWeight: 700,
                  textDecoration: "none",
                  marginTop: 4,
                  fontSize: 14,
                }}>
                Get directions
              </a>
            </div>
          </div>
        )}
      </section>
      </div>
    </div>
  );

  /* ═══════════════ STICKY SIDEBAR (desktop) ═══════════════ */
  const Sidebar = () => (
    <aside
      aria-labelledby="biz-visit-title"
      style={{
        position: "sticky",
        top: 100,
        borderRadius: 30,
        overflow: "hidden",
        background: T.white,
        boxShadow: "0 30px 80px rgba(5,30,58,0.12)",
      }}>
      {/* Identity */}
      <div style={{ padding: "28px 28px 0" }}>
        <h2
          id="biz-visit-title"
          className="m-0 mb-1 font-display text-[26px] font-extrabold leading-tight text-wha-navy">
          {name}
        </h2>
        {category && (
          <p
            style={{
              fontSize: 13,
              color: T.gray,
              textTransform: "capitalize",
              marginBottom: 10,
            }}>
            {category}
          </p>
        )}
        {ratingNum && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              marginBottom: 16,
            }}>
            <StarRow rating={ratingNum} size={13} />
            <span style={{ fontSize: 13, fontWeight: 700, color: T.navy }}>
              {ratingNum.toFixed(1)}
            </span>
            <span style={{ fontSize: 13, color: T.lightGray }}>
              ({totalReviews})
            </span>
          </div>
        )}
        {/* <BookNowBtn
          full
          onClick={() => router.push(`/bookings?business_id=${businessId}`)}
        /> */}
      </div>

      <div style={{ height: 1, background: T.border, margin: "20px 24px" }} />

      {/* Hours */}
      <div style={{ padding: "0 24px" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 7,
            marginBottom: 12,
          }}>
          <Clock size={14} color={T.gray} />
          <span style={{ fontSize: 14, fontWeight: 700, color: T.navy }}>
            Opening hours
          </span>
        </div>
        {biz?.hours ? (
          <BusinessHours hours={biz.hours} />
        ) : (
          <NewScheduleDisplay schedule={newSchedule} is24_7={is24_7} />
        )}
      </div>

      <div style={{ height: 1, background: T.border, margin: "20px 24px" }} />

      {/* Address */}
      {address && (
        <div style={{ padding: "0 24px 20px" }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
            <MapPin
              size={14}
              color={T.gray}
              style={{ flexShrink: 0, marginTop: 2 }}
            />
            <div>
              <p style={{ fontSize: 13, color: T.gray, lineHeight: 1.5 }}>
                {address}
              </p>
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  fontSize: 13,
                  color: T.blue,
                  fontWeight: 700,
                  textDecoration: "none",
                  display: "inline-block",
                  marginTop: 4,
                }}>
                Get directions
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Mini map */}
      {hasGeo && (
        <div
          style={{
            height: 180,
            position: "relative",
            overflow: "hidden",
          }}>
          <MapComponent
            latitude={biz.latitude}
            longitude={biz.longitude}
            business={biz}
          />
        </div>
      )}
    </aside>
  );

  /* ══════════════════════════════════════════════════════════
     RENDER
  ══════════════════════════════════════════════════════════ */
  const tabs = (
    [
      { id: "services", label: "Services" },
      { id: "team", label: "Team" },
      { id: "reviews", label: "Reviews" },
      { id: "photos", label: "Photos" },
      { id: "about", label: "About" },
      { id: "location", label: "Location" },
    ] as { id: BizTab; label: string }[]
  ).filter((t) => tabShown[t.id]);

  // Arrow keys move between tabs (WAI-ARIA tabs pattern, automatic activation).
  const onTabKey = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const i = tabs.findIndex((t) => t.id === activeTab);
    let next = -1;
    if (e.key === "ArrowRight") next = (i + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    selectTab(tabs[next].id);
    document.getElementById(`biz-tab-${tabs[next].id}`)?.focus();
  };

  const small = allImages.slice(1, 5);
  const hiddenCount = allImages.length - 1 - small.length;
  const roundBtn =
    "s26-lift flex h-11 w-11 items-center justify-center rounded-full border border-[#E8EDF5] bg-white text-wha-navy";

  return (
    <main className="s26-pg min-h-screen bg-wha-page text-wha-navy">
      <div className={`${CONTAINER} flex flex-col gap-7 pt-4 md:pt-6`}>
        {/* ── Gallery: big photo + up to four smaller ones (2fr 1fr 1fr) ── */}
        <div className="relative">
          {small.length === 0 ? (
            <button
              type="button"
              onClick={() => openLightbox(0)}
              aria-label={`Open photo of ${name}`}
              className="s26-lazy relative block h-[300px] w-full overflow-hidden rounded-[30px] md:h-[400px]">
              <Image
                fill
                src={allImages[0]}
                alt={name}
                className="object-cover"
                priority
                sizes="(max-width: 1280px) 100vw, 1280px"
              />
            </button>
          ) : (
            <div
              className={cn(
                "s26-stg grid h-[300px] gap-3 md:h-[472px] md:grid-rows-[230px_230px]",
                small.length >= 3
                  ? "md:grid-cols-[2fr_1fr_1fr]"
                  : "md:grid-cols-[2fr_1fr]",
              )}>
              <button
                type="button"
                onClick={() => openLightbox(0)}
                aria-label={`Open photo 1 of ${allImages.length}`}
                className="s26-lazy s26-card relative overflow-hidden rounded-[28px] md:row-span-2">
                <Image
                  fill
                  src={allImages[0]}
                  alt={name}
                  className="s26-zoom object-cover"
                  priority
                  sizes="(max-width: 768px) 100vw, 640px"
                />
              </button>
              {small.map((src, i) => (
                <button
                  key={`${src}-${i}`}
                  type="button"
                  onClick={() => openLightbox(i + 1)}
                  aria-label={`Open photo ${i + 2} of ${allImages.length}`}
                  className={cn(
                    "s26-lazy s26-card relative hidden overflow-hidden rounded-[22px] md:block",
                    (small.length === 1 ||
                      (small.length === 3 && i === 2)) &&
                      "md:row-span-2",
                  )}>
                  <Image
                    fill
                    src={src}
                    alt=""
                    className="s26-zoom object-cover"
                    loading="lazy"
                    sizes="320px"
                  />
                </button>
              ))}
            </div>
          )}
          {allImages.length > 1 && (
            <button
              type="button"
              onClick={() => openLightbox(0)}
              className={cn(
                "s26-lift absolute bottom-4 right-4 h-10 items-center rounded-full bg-white/95 px-4 text-[13px] font-bold text-wha-navy shadow-[0_8px_24px_rgba(5,30,58,0.18)]",
                hiddenCount > 0 ? "flex" : "flex md:hidden",
              )}>
              See all {allImages.length} photos
            </button>
          )}
        </div>

        {/* ── Name, rating, place, save/share ── */}
        <div className="flex flex-col gap-5 md:flex-row md:items-end">
          <div className="flex min-w-0 flex-1 flex-col gap-2.5">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="s26-big m-0 font-display text-[clamp(40px,5vw,72px)] font-extrabold leading-[0.95] tracking-[-0.04em]">
                <span className="s26-word">{name}</span>
              </h1>
              {biz?.verified && (
                <BadgeCheck
                  size={30}
                  fill={T.blue}
                  color={T.white}
                  aria-label="Verified business"
                />
              )}
            </div>
            <div className="s26-word s26-w2">
              <RatingSummary
                ratingNum={ratingNum}
                totalReviews={totalReviews}
                category={category}
              />
            </div>
            {(city || address) && (
              <span className="s26-word s26-w3 flex items-center gap-1.5 text-[15px] text-wha-ink-2">
                <MapPin size={15} aria-hidden="true" />
                <span className="capitalize">{city}</span>
                {city && address && <span aria-hidden="true">·</span>}
                <span>{address}</span>
              </span>
            )}
            {businessType && (
              <span className="self-start rounded-full bg-wha-ice px-3 py-1 text-xs font-bold text-wha-blue-dark">
                {businessType === "item_based" ? "Item booking" : "Service booking"}
              </span>
            )}
          </div>
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={handleShare}
              aria-label={`Share ${name}`}
              className={roundBtn}>
              <Share2 size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleFav}
              disabled={isPending}
              aria-pressed={!!isBusinessFavorite}
              aria-label={isBusinessFavorite ? `Remove ${name} from saved` : `Save ${name}`}
              className={cn(roundBtn, "s26-heart")}>
              {isPending ? (
                <Loader2 size={18} className="animate-spin" aria-hidden="true" />
              ) : (
                <Heart
                  size={18}
                  aria-hidden="true"
                  fill={isBusinessFavorite ? "currentColor" : "none"}
                  className={isBusinessFavorite ? "text-[#E11D48]" : undefined}
                />
              )}
            </button>
          </div>
        </div>

        {/* ── Tabs ── */}
        <div
          role="tablist"
          aria-label={`${name} sections`}
          className="s26-noscroll flex max-w-full gap-1.5 self-start overflow-x-auto rounded-[30px] border border-[#E8EDF5] bg-white p-1.5">
          {tabs.map((t) => {
            const selected = t.id === activeTab;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`biz-tab-${t.id}`}
                aria-selected={selected}
                aria-controls={`biz-panel-${t.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => selectTab(t.id)}
                onKeyDown={onTabKey}
                className={cn(
                  "flex h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue",
                  selected
                    ? "bg-wha-navy text-white"
                    : "text-wha-navy hover:bg-wha-ice",
                )}>
                {t.label}
                {t.id === "reviews" && totalReviews > 0 && (
                  <span
                    className={cn(
                      "text-xs font-semibold",
                      selected ? "text-white/70" : "text-wha-muted",
                    )}>
                    {totalReviews}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ══════════ MAIN CONTENT ══════════
          Rendered once and repositioned via responsive classes, instead of
          being called a second time from inside the desktop branch above —
          that used to mount the services/booking wizard and the Leaflet map
          twice at once (one just hidden with CSS), doubling their state and
          side effects any time the viewport crossed the lg breakpoint. */}
      <div className={`${CONTAINER} pb-20 pt-6 lg:grid lg:grid-cols-[1fr_400px] lg:items-start lg:gap-14`}>
        {MainContent()}
        <div className="hidden lg:block">{Sidebar()}</div>
      </div>

      {/* ══════════ LIGHTBOX ══════════ */}
      {lightboxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${name} photos`}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            background: "rgba(0,0,0,0.93)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
          onClick={() => setLightboxOpen(false)}>
          {/* Close */}
          <button
            type="button"
            aria-label="Close photos"
            onClick={() => setLightboxOpen(false)}
            style={{
              position: "absolute",
              top: 16,
              right: 16,
              width: 40,
              height: 40,
              borderRadius: "50%",
              background: "rgba(255,255,255,0.12)",
              border: "none",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              color: "#fff",
            }}>
            <X size={20} />
          </button>

          {/* Counter */}
          <div
            style={{
              position: "absolute",
              top: 20,
              left: "50%",
              transform: "translateX(-50%)",
              color: "rgba(255,255,255,0.75)",
              fontSize: 14,
              fontWeight: 600,
              pointerEvents: "none",
            }}>
            {lightboxIndex + 1} / {allImages.length}
          </div>

          {/* Left arrow */}
          {allImages.length > 1 && (
            <button
              type="button"
              aria-label="Previous photo"
              onClick={(e) => {
                e.stopPropagation();
                setLightboxIndex(
                  (i) => (i - 1 + allImages.length) % allImages.length,
                );
              }}
              style={{
                position: "absolute",
                left: 16,
                width: 44,
                height: 44,
                borderRadius: "50%",
                background: "rgba(255,255,255,0.12)",
                border: "none",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                color: "#fff",
              }}>
              <ChevronLeft size={24} />
            </button>
          )}

          {/* Image */}
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "relative",
              width: "min(90vw, 1100px)",
              height: "min(85vh, 740px)",
              borderRadius: 12,
              overflow: "hidden",
            }}>
            <Image
              key={lightboxIndex}
              src={allImages[lightboxIndex]}
              alt={`Photo ${lightboxIndex + 1}`}
              fill
              style={{ objectFit: "contain" }}
              sizes="90vw"
              priority
            />
          </div>

          {/* Right arrow */}
          {allImages.length > 1 && (
            <button
              type="button"
              aria-label="Next photo"
              onClick={(e) => {
                e.stopPropagation();
                setLightboxIndex((i) => (i + 1) % allImages.length);
              }}
              style={{
                position: "absolute",
                right: 16,
                width: 44,
                height: 44,
                borderRadius: "50%",
                background: "rgba(255,255,255,0.12)",
                border: "none",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                color: "#fff",
              }}>
              <ChevronRight size={24} />
            </button>
          )}
        </div>
      )}
    </main>
  );
}
