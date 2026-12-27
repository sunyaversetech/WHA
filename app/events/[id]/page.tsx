import type { Metadata } from "next";
import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { getQueryClient } from "@/lib/get-query-client";
import { absoluteUrl, breadcrumbJsonLd, businessEntityId, DEFAULT_OG_IMAGE, SITE_NAME } from "@/lib/seo";
import JsonLd from "@/components/SEO/JsonLd";
import EventDetailPage from "@/components/Event/SingleEventPage";
import { formatEventDisplayDate, formatEventJsonLdDateTime } from "@/lib/event-date";
import { deriveAddressRegion, extractAuStateFromCity } from "@/lib/au-address";
import { generateSlug } from "@/server/lib/slug";
import { toPlainObject } from "@/lib/serialize";
import { getEvent, normalizeSlug } from "./get-event";
import { getEventsListData } from "@/server/lib/getEventsListData";
import PosterCard from "@/components/Site2026/cards/PosterCard";
import {
  eventBadge,
  eventHref,
  eventPriceLabel,
  eventVenue,
  eventWhen,
} from "@/components/Site2026/format";

// "More like this" under the event: up to three other upcoming events in
// the same category (and city, when the event has one), rendered on the
// server so the links are in the HTML. A failed lookup just hides it.
async function MoreLikeThis({ event }: { event: any }) {
  if (!event?.category) return null;
  const list = await getEventsListData({
    category: event.category,
    search: "",
    community: "",
    city: event.city_name || event.city || "",
    from: "",
    to: "",
    lat: "",
    lng: "",
    radius: "",
  }).catch(() => ({ data: [] as any[] }));
  const picks = toPlainObject((list.data ?? []) as any[])
    .filter((e: any) => String(e._id) !== String(event._id) && e.image)
    .slice(0, 3);
  if (picks.length === 0) return null;
  return (
    <section aria-labelledby="more-like-this" className="flex flex-col gap-6">
      <h2
        id="more-like-this"
        className="m-0 font-display text-[28px] font-extrabold tracking-[-0.02em] md:text-[34px]">
        More like this
      </h2>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
        {picks.map((e: any) => (
          <PosterCard
            key={String(e._id)}
            href={eventHref(e)}
            title={e.title}
            image={e.image}
            sub={eventWhen(e)}
            sub2={eventVenue(e)}
            price={eventPriceLabel(e)}
            badge={eventBadge(e)}
            save={{ id: String(e._id), kind: "Event" }}
            sizes="(max-width: 640px) 100vw, 260px"
          />
        ))}
      </div>
    </section>
  );
}

type Props = { params: Promise<{ id: string }> };

function truncate(text: string, max: number) {
  if (!text) return text;
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const event = await getEvent(id);

  if (event === null) {
    return { title: "Event not found", robots: { index: false, follow: false } };
  }
  if (!event) {
    // DB error — fall back to generic site metadata rather than falsely
    // telling crawlers this page doesn't exist.
    return {};
  }

  // "Event — Venue, City · 14 Mar 2027": the date and city are what people
  // search with ("… canberra march"), and they disambiguate recurring
  // events that share a title.
  const venue = event.venue && !event.location_tba ? event.venue : null;
  const cityName = event.city_name || event.city || null;
  const place = [venue, cityName].filter(Boolean).join(", ") || event.location || null;
  const dateLabel = formatEventDisplayDate(event.dateRange?.from);
  const title = [event.title, [place, dateLabel].filter(Boolean).join(" · ")].filter(Boolean).join(" — ");
  const description = truncate(
    event.description?.replace(/\s+/g, " ").trim() ||
      `${event.title}${place ? ` at ${place}` : ""}${dateLabel ? ` on ${dateLabel}` : ""}. See times, venue and tickets on What's Happening Australia.`,
    160,
  );
  // event.slug, not the raw URL param — keeps the uppercase/ObjectId
  // variants this route also resolves from claiming their own canonical.
  const url = absoluteUrl(`/events/${event.slug || id}`);
  const image = event.image ? { url: event.image, alt: event.title } : DEFAULT_OG_IMAGE;

  return {
    title,
    description,
    alternates: { canonical: url },
    // Archived events still have a real page, but there's no reason to let
    // search engines keep indexing something that's no longer live.
    robots: event.archived ? { index: false, follow: false } : undefined,
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      locale: "en_AU",
      title,
      description,
      url,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image.url],
    },
  };
}

export default async function Page({ params }: Props) {
  const { id } = await params;

  // Case canonicalization and the not-found check both already happened in
  // layout.tsx (must run there, outside loading.tsx's Suspense boundary —
  // see that file's comment) — getEvent() here is the same cache()-deduped
  // call, so this doesn't re-query.
  const event = await getEvent(id);

  const queryClient = getQueryClient();
  if (event) {
    // Same shape the client's useGetSingleEvent/useFetcher expects from
    // GET /api/event/single-event/[id], and the same query key
    // (["singleEvent", slug]) it reads — so the client mounts with this
    // data already in cache instead of re-fetching it from scratch.
    queryClient.setQueryData(
      ["singleEvent", normalizeSlug(id)],
      toPlainObject({
        message: "Event fetched successfully",
        data: event,
      }),
    );
  }

  if (!event) {
    // DB error (undefined) — degrade gracefully rather than 404 a page
    // that may well exist once the DB is reachable again.
    return <EventDetailPage />;
  }

  const url = absoluteUrl(`/events/${event.slug || id}`);

  const startDate = formatEventJsonLdDateTime(event.dateRange?.from, event.startTime);
  const endDate = formatEventJsonLdDateTime(event.dateRange?.to, event.endTime);

  // Real venue takes priority; a TBA (or simply missing) venue falls back
  // to a city-level Place instead of inventing a venue name ("To Be
  // Announced" was going straight into the Place name before this). If
  // there's no venue AND no city either, there's nothing honest to put
  // in `location` at all - skip the whole Event block below rather than
  // emit one Google would flag as invalid.
  const cityName = event.city_name || event.city || null;
  const hasRealVenue = !!event.venue && !event.location_tba;
  const region = hasRealVenue
    ? deriveAddressRegion({
        addressText: event.location,
        lat: event.latitude,
        lng: event.longitude,
      })
    : extractAuStateFromCity(cityName) ??
      deriveAddressRegion({
        addressText: event.location,
        lat: event.latitude,
        lng: event.longitude,
      });

  const hasGeo =
    hasRealVenue && typeof event.latitude === "number" && typeof event.longitude === "number";
  const location =
    hasRealVenue || cityName
      ? {
          "@type": "Place",
          name: hasRealVenue ? event.venue : cityName,
          address: {
            "@type": "PostalAddress",
            // The stored location is the venue's full address line when a
            // venue is set — the most precise address we have.
            ...(hasRealVenue && event.location && { streetAddress: event.location }),
            ...(cityName && { addressLocality: cityName }),
            ...(region && { addressRegion: region }),
            addressCountry: "AU",
          },
          ...(hasGeo && {
            geo: { "@type": "GeoCoordinates", latitude: event.latitude, longitude: event.longitude },
          }),
        }
      : null;

  // validFrom: Google wants "when this offer became available", which we
  // don't track separately from when the listing itself was created —
  // using that as a stand-in is approximate but still more honest than
  // omitting the field or reusing startDate (tickets don't go on sale the
  // moment the event starts).
  const validFrom = event.createdAt ? new Date(event.createdAt).toISOString() : undefined;

  function optionAvailability(option: any): string {
    if (option.capacity == null) return "https://schema.org/InStock";
    const taken = (option.sold ?? 0) + (option.held ?? 0);
    return taken >= option.capacity ? "https://schema.org/SoldOut" : "https://schema.org/InStock";
  }

  // Internal (price_category !== "external"/"registration") tickets are
  // bought right on this page, so each Offer's url is the event page
  // itself. Some paid events price per ticket tier via `options` (e.g.
  // "VIP"/"General") instead of a single top-level ticket_price — those
  // previously got no Offer at all, same gap the external-ticketing case
  // had before this (now fixed below): one Offer per priced tier, since
  // Event.offers accepts an array for exactly this case.
  const pricedOptions = Array.isArray(event.options)
    ? event.options.filter((o: any) => o.price != null)
    : [];

  const offersJsonLd =
    event.price_category === "registration"
      ? null
      : event.price_category === "external"
        ? event.ticket_link
          ? {
              "@type": "Offer",
              url: event.ticket_link,
              availability: "https://schema.org/InStock",
              priceCurrency: "AUD",
              ...(event.ticket_price != null && { price: event.ticket_price }),
              ...(validFrom && { validFrom }),
            }
          : null
        : pricedOptions.length > 0
          ? pricedOptions.map((o: any) => ({
              "@type": "Offer",
              name: o.name,
              price: o.price,
              priceCurrency: "AUD",
              availability: optionAvailability(o),
              url,
              ...(validFrom && { validFrom }),
            }))
          : event.ticket_price != null
            ? {
                "@type": "Offer",
                price: event.ticket_price,
                priceCurrency: "AUD",
                availability:
                  event.max_quantity != null && (event.sold_quantity ?? 0) >= event.max_quantity
                    ? "https://schema.org/SoldOut"
                    : "https://schema.org/InStock",
                url,
                ...(validFrom && { validFrom }),
              }
            : null;

  const organizerBusinessSlug = event.user?.slug || generateSlug(event.user?.business_name || "");

  const eventJsonLd = location && {
    "@context": "https://schema.org",
    "@type": "Event",
    "@id": `${url}#event`,
    name: event.title,
    description: event.description?.replace(/\s+/g, " ").trim(),
    startDate,
    endDate,
    // Cancelled events keep their page (people still look them up), so the
    // status has to say so rather than claim it's going ahead.
    eventStatus: event.cancelled_at
      ? "https://schema.org/EventCancelled"
      : "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location,
    image: event.image ? [event.image] : [DEFAULT_OG_IMAGE.url],
    url,
    // No `performer` — host_name is the event's own host/organizer contact
    // (the UI literally labels it "Host"), not the performing act. Schema.org
    // Event.performer should only ever reflect real performer data, which we
    // don't currently store, so it's correctly omitted rather than guessed.
    ...(event.user?.business_name && {
      organizer: {
        "@type": "Organization",
        // Same @id as the LocalBusiness node on the organiser's own page.
        ...(organizerBusinessSlug && { "@id": businessEntityId(organizerBusinessSlug) }),
        name: event.user.business_name,
        ...(organizerBusinessSlug && {
          url: absoluteUrl(`/businesses/${organizerBusinessSlug}`),
        }),
      },
    }),
    ...(offersJsonLd && { offers: offersJsonLd }),
  };

  const breadcrumbs = breadcrumbJsonLd([
    { name: "Events", path: "/events" },
    { name: event.title, path: `/events/${event.slug || id}` },
  ]);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      {eventJsonLd && <JsonLd data={eventJsonLd} />}
      <JsonLd data={breadcrumbs} />
      <EventDetailPage moreLikeThis={<MoreLikeThis event={event} />} />
    </HydrationBoundary>
  );
}
