import Link from "next/link";
import Image from "next/image";
import PosterCard from "../cards/PosterCard";
import SectionHead from "../SectionHead";
import { AskChips, AskHeroButton } from "./AskBits";
import { ArrowRight } from "../icons";
import { CONTAINER, UNDER_HEADER } from "../layout";
import Faq from "@/components/SEO/Faq";
import { HOME_FAQ } from "@/components/SEO/faq-content";
import {
  businessArea,
  businessCategory,
  businessHref,
  businessImage,
  businessName,
  businessPriceFrom,
  businessRating,
  dayWindows,
  eventBadge,
  eventDateOnly,
  eventDay,
  eventHref,
  eventIsFree,
  eventOverlaps,
  eventPriceLabel,
  eventVenue,
  eventWhen,
  money,
  ratingLabel,
  titleCase,
} from "../format";

// The 2026 home page ("What's On"), server-rendered from the same event and
// business lists the site already uses. Every section is built from real
// listings and is left out when there's nothing real to show.

type Props = { city: string; events: any[]; businesses: any[] };

const STEPS = [
  {
    n: "01",
    t: "Find it",
    d: "Browse what’s on, or just ask WHA in your own words: “something fun with the kids this weekend”.",
  },
  {
    n: "02",
    t: "Book it",
    d: "Tickets, haircuts, photographers, classes. Pick what you want and pay in seconds.",
  },
  {
    n: "03",
    t: "Go",
    d: "Your tickets and bookings live in your account, with the details and directions in one place.",
  },
];

const ASK_CHIPS = [
  "Something fun to do tonight",
  "Free things to do with kids this weekend",
  "A photographer for a family shoot",
];

const FOOD = /food|restaurant|cafe|café|catering|truck|bakery|sweets|dining/i;

function withCity(path: string, city: string, extra: Record<string, string> = {}) {
  const p = new URLSearchParams(extra);
  if (city) p.set("city", city);
  const qs = p.toString();
  return qs ? `${path}?${qs}` : path;
}

export default function HomePage({ city, events, businesses }: Props) {
  const place = city || "Australia";

  const upcoming = [...events]
    .filter((e) => eventDay(e))
    .sort((a, b) => (eventDay(a)! < eventDay(b)! ? -1 : eventDay(a)! > eventDay(b)! ? 1 : 0));
  const withImg = upcoming.filter((e) => e.image);
  const bizWithImg = businesses.filter((b) => businessImage(b));
  const bizRanked = [...bizWithImg].sort((a, b) => {
    const s = Number(!!b.isSponsor) - Number(!!a.isSponsor);
    if (s) return s;
    return (businessRating(b)?.avg ?? 0) - (businessRating(a)?.avg ?? 0);
  });

  /* Hero cards: two upcoming events and one business, all real. */
  const heroCards = [
    ...withImg.slice(0, 2).map((e) => ({
      href: eventHref(e),
      img: e.image as string,
      t: e.title as string,
      m: [eventDateOnly(e), eventPriceLabel(e)].filter(Boolean).join(" · "),
    })),
    ...bizRanked.slice(0, 1).map((b) => ({
      href: businessHref(b),
      img: businessImage(b) as string,
      t: businessName(b),
      m: ratingLabel(b) || businessCategory(b),
    })),
  ].slice(0, 3);

  /* Tickers: real event names, then the kinds of things people can book. */
  const ticker = upcoming.slice(0, 8).map((e) => [e.title, eventDateOnly(e)].filter(Boolean).join(" · "));
  const ticker2 = Array.from(
    new Set(
      [...businesses.map((b) => businessCategory(b)), ...upcoming.map((e) => titleCase(e.category))].filter(Boolean),
    ),
  ).slice(0, 10);

  /* This weekend, or the soonest events when nothing's on this weekend. */
  const { weekendFrom, weekendTo } = dayWindows();
  const weekendEvents = withImg.filter((e) => eventOverlaps(e, weekendFrom, weekendTo));
  const showWeekend = weekendEvents.length > 0;
  const rail = (showWeekend ? weekendEvents : withImg).slice(0, 4);

  /* Collections: free events, then the busiest event categories. */
  const byCat = new Map<string, any[]>();
  for (const e of withImg) {
    if (!e.category) continue;
    const list = byCat.get(e.category) ?? [];
    list.push(e);
    byCat.set(e.category, list);
  }
  const freeEvents = withImg.filter((e) => eventIsFree(e));
  const collections = [
    ...(freeEvents.length
      ? [
          {
            title: "Free to go",
            img: freeEvents[0].image as string,
            href: withCity("/search", city, { tab: "events", free: "1" }),
          },
        ]
      : []),
    ...[...byCat.entries()]
      .sort((a, b) => b[1].length - a[1].length)
      .map(([cat, list]) => ({
        title: titleCase(cat),
        img: list[0].image as string,
        href: withCity("/search", city, { tab: "events", category: cat }),
      })),
  ].slice(0, 4);

  /* Top 10: places to eat when there are enough rated ones, else top rated overall. */
  const rated = businesses
    .map((b) => ({ b, r: businessRating(b) }))
    .filter((x) => x.r)
    .sort((a, b) => b.r!.avg - a.r!.avg || b.r!.count - a.r!.count);
  const ratedFood = rated.filter((x) => FOOD.test(`${x.b.business_category ?? ""} ${x.b.category ?? ""}`));
  const topList = (ratedFood.length >= 3 ? ratedFood : rated).slice(0, 10);
  const topTitle = ratedFood.length >= 3 ? "Top-rated places to eat." : "Locals’ favourites.";

  const services = bizRanked.slice(0, 4);

  return (
    <main className="s26-pg bg-wha-page text-wha-navy">
      {/* ── Hero ── */}
      <section
        aria-labelledby="home-title"
        className={`relative overflow-hidden bg-wha-navy pb-[90px] pt-[120px] text-white md:pt-[150px] lg:min-h-[820px] ${UNDER_HEADER}`}>
        <span
          aria-hidden="true"
          className="s26-orb absolute -left-40 -top-[200px] h-[620px] w-[620px] rounded-full bg-[radial-gradient(circle,rgba(55,113,219,0.55),rgba(55,113,219,0)_68%)]"
        />
        <span
          aria-hidden="true"
          className="s26-orb2 absolute -bottom-[220px] -right-[120px] h-[560px] w-[560px] rounded-full bg-[radial-gradient(circle,rgba(42,89,178,0.6),rgba(42,89,178,0)_70%)]"
        />
        <span
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.07)_1px,transparent_1px)] [background-size:22px_22px]"
        />
        <div className={`${CONTAINER} relative flex flex-col items-center gap-12 lg:flex-row`}>
          <div className="flex min-w-0 flex-[1.25] flex-col gap-7">
            <span className="s26-word flex items-center gap-2.5 font-label text-xs font-semibold uppercase tracking-[2px] text-[#9DB6E3]">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-wha-blue-soft shadow-[0_0_0_6px_rgba(111,160,255,0.18)]"
              />
              Live in {place} · this week
            </span>
            <h1
              id="home-title"
              className="s26-big m-0 font-display text-[46px] font-extrabold leading-[48px] tracking-[-0.045em] sm:text-[64px] sm:leading-[64px] lg:text-[104px] lg:leading-[0.95]">
              <span className="s26-word">What’s</span> <span className="s26-word s26-w2">happening</span>
              <br />
              <span className="s26-word s26-w3 s26-outline">around</span>{" "}
              <span className="s26-word s26-w4 text-wha-blue-soft">you.</span>
            </h1>
            <p className="s26-word s26-w5 m-0 max-w-[520px] text-[17px] leading-[1.55] text-[#C9D6EE] md:text-[19px]">
              Events worth leaving the house for, and local people worth booking. Find it, book it and go, all in
              one place.
            </p>
            <div className="s26-word s26-w5 flex max-w-[600px] flex-col gap-3">
              <AskHeroButton />
              <div className="flex flex-wrap gap-2.5">
                <Link
                  href={withCity("/search", city, { tab: "events" })}
                  className="s26-lift flex h-11 items-center rounded-full border-[1.5px] border-white/35 px-[18px] font-bold text-white hover:text-white">
                  Browse events
                </Link>
                <Link
                  href={withCity("/search", city, { tab: "services" })}
                  className="s26-lift flex h-11 items-center rounded-full border-[1.5px] border-white/35 px-[18px] font-bold text-white hover:text-white">
                  Book a service
                </Link>
              </div>
            </div>
          </div>
          {heroCards.length > 0 && (
            <div className="relative hidden h-[560px] min-w-0 flex-1 lg:block">
              {heroCards.map((h, i) => (
                <Link
                  key={h.href}
                  href={h.href}
                  className={`s26-hc s26-hc${i + 1} absolute w-[270px] overflow-hidden rounded-[26px] bg-wha-navy-2 text-left text-white shadow-[0_30px_70px_rgba(0,0,0,0.45)] hover:text-white ${
                    i === 0 ? "left-0 top-6" : i === 1 ? "right-0 top-0" : "bottom-0 left-[28%]"
                  }`}>
                  <span className="s26-lazy relative block h-[300px]">
                    <Image src={h.img} alt={h.t} fill sizes="270px" priority={i === 0} className="object-cover" />
                  </span>
                  <span className="flex flex-col gap-1 px-[18px] pb-[18px] pt-4">
                    <span className="truncate font-display text-xl font-bold">{h.t}</span>
                    {h.m && <span className="text-[13px] text-[#C9D6EE]">{h.m}</span>}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>
        <a
          href="#whats-on"
          className="absolute bottom-[26px] left-1/2 hidden -translate-x-1/2 flex-col items-center gap-2 font-label text-[11px] tracking-[2px] text-[#9DB6E3] hover:text-white md:flex">
          SCROLL
          <span aria-hidden="true" className="h-9 w-px bg-[linear-gradient(#9DB6E3,transparent)]" />
          <span className="sr-only">to what’s on</span>
        </a>
      </section>

      {/* ── Happening now (tickers) ── */}
      {(ticker.length >= 3 || ticker2.length >= 3) && (
        <section aria-label="Happening now" className="flex flex-col gap-2.5 overflow-hidden bg-wha-navy pb-[18px]">
          {ticker.length >= 3 && (
            <div className="s26-mask overflow-hidden">
              <div className="s26-marq">
                {[0, 1].map((copy) =>
                  ticker.map((t, i) => (
                    <span
                      key={`${copy}-${i}`}
                      aria-hidden={copy === 1 ? true : undefined}
                      className="flex items-center gap-7 whitespace-nowrap px-7 font-display text-2xl font-bold text-white md:text-[34px]">
                      {t}
                      <span aria-hidden="true" className="text-wha-blue">
                        ✦
                      </span>
                    </span>
                  )),
                )}
              </div>
            </div>
          )}
          {ticker2.length >= 3 && (
            <div className="s26-mask overflow-hidden" aria-hidden="true">
              <div className="s26-marqR">
                {[0, 1].map((copy) =>
                  ticker2.map((t, i) => (
                    <span
                      key={`${copy}-${i}`}
                      className="s26-outline whitespace-nowrap px-6 font-display text-2xl font-extrabold md:text-[34px]">
                      {t}
                    </span>
                  )),
                )}
              </div>
            </div>
          )}
        </section>
      )}

      <div id="whats-on" className={`${CONTAINER} flex flex-col gap-24 pt-[72px]`}>
        <nav
          aria-label="Show"
          className="s26-rv flex gap-2 self-start rounded-full border border-[#E8EDF5] bg-white p-1.5">
          {[
            { label: "What’s On", href: withCity("/", city), on: true },
            { label: "Events", href: withCity("/search", city, { tab: "events" }), on: false },
            { label: "Services", href: withCity("/search", city, { tab: "services" }), on: false },
          ].map((t) => (
            <Link
              key={t.label}
              href={t.href}
              aria-current={t.on ? "page" : undefined}
              className={`s26-lift flex h-11 items-center rounded-full px-[18px] text-[15px] font-bold ${
                t.on ? "bg-wha-navy text-white hover:text-white" : "text-wha-ink-2 hover:bg-wha-page hover:text-wha-navy"
              }`}>
              {t.label}
            </Link>
          ))}
        </nav>

        {rail.length > 0 && (
          <section aria-labelledby="home-weekend" className="-mt-12 flex flex-col gap-8">
            <SectionHead
              id="home-weekend"
              eyebrow={showWeekend ? "This weekend" : "Coming up"}
              title="Don’t stay in."
              seeAll={{ href: withCity("/search", city, { tab: "events" }) }}
            />
            <div className="s26-rvs grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {rail.map((e) => (
                <PosterCard
                  key={e._id}
                  href={eventHref(e)}
                  title={e.title}
                  image={e.image}
                  sub={eventWhen(e)}
                  sub2={eventVenue(e)}
                  price={eventPriceLabel(e)}
                  badge={eventBadge(e)}
                  save={{ id: String(e._id), kind: "Event" }}
                />
              ))}
            </div>
          </section>
        )}

        {collections.length >= 2 && (
          <section aria-labelledby="home-collections" className="flex flex-col gap-8">
            <SectionHead id="home-collections" eyebrow="Collections" title="Pick a mood." />
            <ul className="s26-mask s26-noscroll -mx-1 my-0 flex list-none snap-x snap-mandatory gap-[22px] overflow-x-auto px-1 pb-6 pt-2.5">
              {collections.map((c) => (
                <li key={c.title} className="flex-[0_0_min(440px,80%)] snap-start">
                  <Link
                    href={c.href}
                    className="s26-card relative block h-[280px] overflow-hidden rounded-[28px] bg-wha-navy text-white hover:text-white md:h-[340px]">
                    <span className="s26-lazy absolute inset-0">
                      <Image src={c.img} alt="" fill sizes="440px" className="s26-zoom object-cover" />
                    </span>
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 bg-[linear-gradient(180deg,rgba(5,30,58,0.05),rgba(5,30,58,0.78))]"
                    />
                    <span className="absolute bottom-6 left-[26px] right-[26px] flex items-end gap-3">
                      <span className="flex-1 font-display text-[28px] font-extrabold leading-none tracking-[-0.02em] md:text-[34px]">
                        {c.title}
                      </span>
                      <span
                        aria-hidden="true"
                        className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-wha-navy">
                        <ArrowRight />
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {topList.length >= 3 && (
        <section aria-labelledby="home-top" className="mt-24 bg-white py-24">
          <div className={`${CONTAINER} flex flex-col gap-10`}>
            <SectionHead id="home-top" eyebrow={`Top ${topList.length}`} title={topTitle} />
            <ol className="s26-rvs m-0 grid list-none grid-cols-1 gap-x-14 p-0 md:grid-cols-2">
              {topList.map(({ b, r }, i) => (
                <li key={b._id} className="border-b border-[#EDF0F6]">
                  <Link
                    href={businessHref(b)}
                    className="s26-row flex items-center gap-5 rounded-xl px-2.5 py-[18px] text-wha-navy hover:text-wha-navy">
                    <span
                      aria-hidden="true"
                      className="s26-outlineN w-[70px] shrink-0 font-display text-[54px] font-extrabold leading-none">
                      {i + 1}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="truncate font-display text-[22px] font-bold">
                        <span className="sr-only">{i + 1}. </span>
                        {businessName(b)}
                      </span>
                      <span className="truncate text-sm text-wha-muted">
                        {[businessCategory(b), businessArea(b)].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm font-bold">
                      <span aria-hidden="true">★ </span>
                      <span className="sr-only">Rated </span>
                      {r!.avg.toFixed(1)}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}

      <section aria-labelledby="home-how" className="py-[110px]">
        <div className={`${CONTAINER} flex flex-col items-start gap-16 lg:flex-row`}>
          <div className="flex w-full flex-col gap-[18px] lg:sticky lg:top-[120px] lg:w-[40%]">
            <span className="font-label text-xs font-semibold uppercase tracking-[2px] text-wha-blue-dark">How it works</span>
            <h2
              id="home-how"
              className="m-0 font-display text-[clamp(34px,4vw,56px)] font-extrabold leading-none tracking-[-0.03em]">
              From “what should we do?” to “we’re here.”
            </h2>
            <p className="m-0 text-[17px] leading-relaxed text-wha-ink-2">
              One place for the whole night: finding it, booking it and getting there.
            </p>
          </div>
          <ol className="m-0 flex w-full flex-1 list-none flex-col gap-[22px] p-0">
            {STEPS.map((st) => (
              <li
                key={st.n}
                className="s26-rv flex items-start gap-7 rounded-[28px] border border-[#E8EDF5] bg-white p-7 md:p-9">
                <span aria-hidden="true" className="font-display text-5xl font-extrabold leading-[0.9] text-wha-blue md:text-[64px]">
                  {st.n}
                </span>
                <span className="flex flex-col gap-2.5">
                  <h3 className="m-0 font-display text-[26px] font-extrabold tracking-[-0.02em] md:text-[30px]">{st.t}</h3>
                  <p className="m-0 text-base leading-relaxed text-wha-ink-2">{st.d}</p>
                </span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="home-ask" className={`s26-rv ${CONTAINER}`}>
        <div className="relative flex flex-col gap-[26px] overflow-hidden rounded-[36px] bg-wha-navy p-8 text-white md:p-16">
          <span
            aria-hidden="true"
            className="s26-orb absolute -right-[140px] -top-[180px] h-[520px] w-[520px] rounded-full bg-[radial-gradient(circle,rgba(55,113,219,0.55),rgba(55,113,219,0)_70%)]"
          />
          <span className="relative font-label text-xs font-semibold uppercase tracking-[2px] text-[#9DB6E3]">Ask WHA</span>
          <h2
            id="home-ask"
            className="relative m-0 max-w-[760px] font-display text-[clamp(34px,4vw,56px)] font-extrabold leading-none tracking-[-0.03em] text-white">
            Not sure what you feel like? Just say it.
          </h2>
          <AskChips chips={ASK_CHIPS} />
        </div>
      </section>

      {services.length > 0 && (
        <section aria-labelledby="home-services" className={`${CONTAINER} flex flex-col gap-8 pt-[110px]`}>
          <SectionHead
            id="home-services"
            eyebrow="Services"
            title="Book people locals love."
            seeAll={{ href: withCity("/search", city, { tab: "services" }) }}
          />
          <div className="s26-rvs grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {services.map((b) => {
              const from = businessPriceFrom(b);
              return (
                <PosterCard
                  key={b._id}
                  href={businessHref(b)}
                  title={businessName(b)}
                  image={businessImage(b)}
                  sub={[businessCategory(b), businessArea(b)].filter(Boolean).join(" · ")}
                  sub2={ratingLabel(b)}
                  price={from != null ? `From ${money(from)}` : undefined}
                  save={{ id: String(b._id), kind: "User" }}
                />
              );
            })}
          </div>
        </section>
      )}

      <section aria-labelledby="home-biz" className={`s26-rv ${CONTAINER} pt-[110px]`}>
        <div className="flex flex-col items-start gap-10 rounded-[36px] bg-wha-ice-2 p-8 md:p-14 lg:flex-row lg:items-center">
          <div className="flex flex-1 flex-col gap-3.5">
            <span className="font-label text-xs font-semibold uppercase tracking-[2px] text-wha-blue-dark">For businesses</span>
            <h2
              id="home-biz"
              className="m-0 font-display text-[clamp(34px,4vw,56px)] font-extrabold leading-none tracking-[-0.03em]">
              Get found. Get booked. Get paid.
            </h2>
            <p className="m-0 max-w-[560px] text-[17px] leading-relaxed text-wha-ink-2">
              List your business, take bookings and sell tickets with one simple app.
            </p>
          </div>
          <Link
            href="/for-businesses"
            className="s26-lift inline-flex h-[52px] items-center justify-center gap-2.5 rounded-full bg-wha-navy px-[26px] text-[15px] font-bold text-white hover:text-white">
            See how it works <ArrowRight />
          </Link>
        </div>
      </section>

      <div className={`${CONTAINER} pt-[110px] pb-24`}>
        <Faq items={HOME_FAQ} path="/" />
      </div>
    </main>
  );
}
