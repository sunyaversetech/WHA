// Business websites: the premium templates, and the extra standard ones that
// bring every family to ten.
//
// A premium template is a "design" (a page layout and a type style) written
// once, filled with a family's own words and one of that family's colour
// schemes. Five designs for each of eleven families gives 55. The words are
// starting points a business edits: they make no claims about licences,
// awards or years in business, because those would be published as fact.
// ==word== marks a highlighted word; {{name}}, {{city}} and {{category}} are
// filled from the business profile.
import type { FamilyKey } from "./templates";
import type { FontKey, SiteTheme } from "./theme";
import { accentBg, alt, build, center, header, theme, type S, type Template } from "./templateKit";

type QA = { q: string; a: string };

/** A family's own words, shared by its five premium designs. */
type Pack = {
  /** Main button and header button. */
  cta: string;
  headerCta: string;
  /** Small label above the hero headline. */
  eyebrow: string;
  /** Three headlines and the lines under them; designs pick different ones. */
  heroes: [string, string][];
  services: { title: string; eyebrow: string; intro: string };
  about: { title: string; eyebrow: string };
  why: { title: string; eyebrow: string; items: QA[] };
  steps: { title: string; eyebrow: string; items: QA[] };
  faq: QA[];
  close: { title: string; body: string };
  gallery: { title: string; eyebrow: string };
  booking: { title: string; intro: string };
  team: string;
  /** Words for the moving strip when the business has no services yet. */
  strip: string;
  /** One colour scheme and name for each of the five designs, in design order. */
  looks: [Look, Look, Look, Look, Look];
};

type Look = {
  name: string;
  accent: string;
  background?: string;
  surface?: string;
  heading?: FontKey;
  body?: FontKey;
};

type Design = {
  key: string;
  description: string;
  theme: (look: Look) => SiteTheme;
  header: (p: Pack) => ReturnType<typeof header>;
  sections: (p: Pack) => S[];
};

const grad = { background: "gradient", align: "center" } as const;
const inverse = { background: "inverse" } as const;
const spacious = { padding: "spacious" } as const;

/** Colours for a light scheme: the look's own, over a warm or cool paper. */
const light = (look: Look, paper: string, panel: string) => ({ accent: look.accent, background: look.background ?? paper, surface: look.surface ?? panel });

const DESIGNS: Design[] = [
  // 1. A magazine cover: one very large serif headline, a wide photo, numbered rows.
  {
    key: "editorial",
    description: "A magazine look: an oversized serif headline, numbered services and a mosaic gallery.",
    theme: (look) =>
      theme({
        colors: { ...light(look, "#fbf9f5", "#f2eee7"), text: "#17130f", muted: "#5b544b", line: "#e2dcd1" },
        headingFont: look.heading ?? "instrument",
        bodyFont: look.body ?? "dmsans",
        headingWeight: 400,
        headingScale: 1.32,
        headingTracking: -0.02,
        radius: 6,
        buttonShape: "pill",
        width: "wide",
        spacing: "airy",
        markStyle: "italic",
        motion: "reveal",
      }),
    header: (p) => header({ ctaLabel: p.headerCta }),
    sections: (p) => [
      ["hero", "editorial", { eyebrow: p.eyebrow, headline: p.heroes[0][0], subheadline: p.heroes[0][1], primaryLabel: p.cta, secondary: "services" }],
      ["marquee", "outline", { source: "services", text: p.strip, speed: "slow" }],
      ["about", "overlap", { eyebrow: p.about.eyebrow, title: p.about.title, showButton: true }, spacious],
      ["services", "index", { eyebrow: p.services.eyebrow, title: p.services.title, intro: p.services.intro }, alt],
      ["features", "numbered", { eyebrow: p.steps.eyebrow, title: p.steps.title, items: p.steps.items }],
      ["gallery", "bento", { eyebrow: p.gallery.eyebrow, title: p.gallery.title }, alt],
      ["reviews", "featured", { eyebrow: "Reviews", title: "In their ==words==" }],
      ["faq", "split", { eyebrow: "Questions", title: "Good to ==know==", items: p.faq }, alt],
      ["booking", "split", { eyebrow: "Online booking", title: p.booking.title, intro: p.booking.intro }],
      ["cta", "card", { eyebrow: "{{city}}", title: p.close.title, body: p.close.body, buttonLabel: p.cta }],
      ["contact", "cards", { title: "Find us" }, alt],
    ],
  },
  // 2. Dark and glossy: a framed photo, glowing accent, big portraits.
  {
    key: "noir",
    description: "Dark and glossy: a framed photo with a rating card, glowing colour and large team portraits.",
    theme: (look) =>
      theme({
        mode: "dark",
        colors: { accent: look.accent, background: look.background ?? "#0b0d12", surface: look.surface ?? "#151922", line: "#262c3a" },
        headingFont: look.heading ?? "syne",
        bodyFont: look.body ?? "inter",
        headingWeight: 700,
        headingScale: 1.28,
        headingTracking: -0.02,
        radius: 18,
        buttonShape: "pill",
        cardStyle: "soft",
        markStyle: "color",
        motion: "reveal",
        glow: true,
      }),
    header: (p) => header({ ctaLabel: p.headerCta }),
    sections: (p) => [
      ["hero", "framed", { eyebrow: p.eyebrow, headline: p.heroes[1][0], subheadline: p.heroes[1][1], primaryLabel: p.cta, secondary: "services", height: "tall", overlay: 45 }],
      ["stats", "row", {}, { padding: "compact" }],
      ["services", "cards", { eyebrow: p.services.eyebrow, title: p.services.title, intro: p.services.intro }],
      ["features", "cards", { eyebrow: p.why.eyebrow, title: p.why.title, items: p.why.items }, alt],
      ["gallery", "bento", { eyebrow: p.gallery.eyebrow, title: p.gallery.title }],
      ["team", "portraits", { eyebrow: "The team", title: p.team }, alt],
      ["reviews", "featured", { eyebrow: "Reviews", title: "What people ==say==" }],
      ["cta", "image", { eyebrow: "{{city}}", title: p.close.title, body: p.close.body, buttonLabel: p.cta }],
      ["booking", "card", { eyebrow: "Online booking", title: p.booking.title, intro: p.booking.intro }, center],
      ["hours", "split", { eyebrow: "Visit", title: "Hours and ==location==" }, alt],
    ],
  },
  // 3. Soft and friendly: three photos, lifted cards, marker highlights.
  {
    key: "studio",
    description: "Soft and friendly: three photos beside the headline, lifted cards and marker-pen highlights.",
    theme: (look) =>
      theme({
        colors: light(look, "#ffffff", "#f5f6fa"),
        headingFont: look.heading ?? "outfit",
        bodyFont: look.body ?? "outfit",
        headingWeight: 600,
        headingScale: 1.26,
        headingTracking: -0.02,
        radius: 24,
        buttonShape: "pill",
        cardStyle: "elevated",
        markStyle: "highlight",
        motion: "reveal",
        glow: true,
      }),
    header: (p) => header({ ctaLabel: p.headerCta }),
    sections: (p) => [
      ["hero", "collage", { eyebrow: p.eyebrow, headline: p.heroes[2][0], subheadline: p.heroes[2][1], primaryLabel: p.cta, secondary: "services" }],
      ["stats", "cards", {}, { padding: "compact" }],
      ["features", "split", { eyebrow: p.why.eyebrow, title: p.why.title, items: p.why.items }, alt],
      ["services", "list", { eyebrow: p.services.eyebrow, title: p.services.title, intro: p.services.intro }],
      ["marquee", "solid", { source: "services", text: p.strip }, { background: "accent" }],
      ["reviews", "cards", { eyebrow: "Reviews", title: "Loved by ==locals==" }, { ...alt, ...center }],
      ["features", "numbered", { eyebrow: p.steps.eyebrow, title: p.steps.title, items: p.steps.items }],
      ["faq", "split", { eyebrow: "Questions", title: "Before you ==book==", items: p.faq }, alt],
      ["booking", "split", { eyebrow: "Online booking", title: p.booking.title, intro: p.booking.intro }],
      ["contact", "cards", { title: "Say hello" }, alt],
    ],
  },
  // 4. Bold and graphic: a centred headline, gradient panels, underlined words.
  {
    key: "bold",
    description: "Bold and graphic: a centred headline, colour-gradient panels and plain, confident columns.",
    theme: (look) =>
      theme({
        colors: light(look, "#ffffff", "#f3f4f6"),
        headingFont: look.heading ?? "spacegrotesk",
        bodyFont: look.body ?? "dmsans",
        headingWeight: 700,
        headingScale: 1.3,
        headingTracking: -0.03,
        radius: 10,
        buttonShape: "rounded",
        width: "wide",
        markStyle: "underline",
        motion: "reveal",
        glow: true,
      }),
    header: (p) => header({ variant: "centered", ctaLabel: p.headerCta }),
    sections: (p) => [
      ["hero", "editorial", { eyebrow: p.eyebrow, headline: p.heroes[1][0], subheadline: p.heroes[1][1], primaryLabel: p.cta, secondary: "contact" }, center],
      ["features", "columns", { eyebrow: p.why.eyebrow, title: p.why.title, items: p.why.items }],
      ["services", "index", { eyebrow: p.services.eyebrow, title: p.services.title, intro: p.services.intro }, alt],
      ["stats", "row", { eyebrow: "", title: "" }, grad],
      ["gallery", "carousel", { eyebrow: p.gallery.eyebrow, title: p.gallery.title }],
      ["team", "portraits", { eyebrow: "The team", title: p.team }, alt],
      ["reviews", "featured", { eyebrow: "Reviews", title: "Don't take ==our word== for it" }],
      ["booking", "card", { eyebrow: "Online booking", title: p.booking.title, intro: p.booking.intro }, { ...alt, ...center }],
      ["cta", "card", { eyebrow: "{{city}}", title: p.close.title, body: p.close.body, buttonLabel: p.cta }],
      ["hours", "split", { eyebrow: "Visit", title: "Hours and ==location==" }],
    ],
  },
  // 5. Quiet luxury: capitals, fine lines, full-height photo.
  {
    key: "signature",
    description: "Quiet luxury: spaced capitals, square corners, a full-height photo and a printed-menu price list.",
    theme: (look) =>
      theme({
        colors: { ...light(look, "#f8f5f0", "#efe9df"), text: "#1c1a17", muted: "#5d574e", line: "#ddd5c8" },
        headingFont: look.heading ?? "marcellus",
        bodyFont: look.body ?? "lora",
        headingWeight: 400,
        headingScale: 1.27,
        headingCase: "uppercase",
        headingTracking: 0.05,
        radius: 0,
        buttonShape: "square",
        cardStyle: "soft",
        spacing: "airy",
        markStyle: "color",
        motion: "reveal",
      }),
    header: (p) => header({ variant: "centered", ctaLabel: p.headerCta }),
    sections: (p) => [
      ["hero", "framed", { eyebrow: p.eyebrow, headline: p.heroes[0][0], subheadline: p.heroes[0][1], primaryLabel: p.cta, secondary: "none", height: "screen", overlay: 40 }],
      ["about", "overlap", { eyebrow: p.about.eyebrow, title: p.about.title, showButton: false }, spacious],
      ["marquee", "solid", { source: "services", text: p.strip, speed: "slow" }, inverse],
      ["services", "menu", { eyebrow: p.services.eyebrow, title: p.services.title, intro: p.services.intro }, center],
      ["stats", "split", { eyebrow: "At a glance", title: "{{name}} in ==numbers==" }, alt],
      ["gallery", "bento", { eyebrow: p.gallery.eyebrow, title: p.gallery.title }],
      ["reviews", "quote", { eyebrow: "Reviews", title: "Kind words" }, { ...alt, ...center }],
      ["cta", "image", { eyebrow: "{{city}}", title: p.close.title, body: p.close.body, buttonLabel: p.cta }],
      ["booking", "split", { eyebrow: "Online booking", title: p.booking.title, intro: p.booking.intro }],
      ["faq", "split", { eyebrow: "Questions", title: "Good to ==know==", items: p.faq }, alt],
      ["contact", "cards", { title: "Find us" }],
    ],
  },
];

const BOOK_ONLINE: QA = { q: "Book online, any time", a: "Pick a time that suits you and book in a minute, day or night." };
const REAL_REVIEWS: QA = { q: "Reviews from real customers", a: "Every review on this page comes from someone who booked with us." };
const CLEAR_PRICES: QA = { q: "Prices shown up front", a: "You see the price before you book, so there are no surprises." };

const PACKS: Record<FamilyKey, Pack> = {
  food: {
    cta: "Reserve a table",
    headerCta: "Reserve",
    eyebrow: "{{city}}",
    heroes: [
      ["Food worth ==sitting down== for", "{{name}} cooks with care in {{city}}. Book a table and stay a while."],
      ["A table is ==waiting== for you", "Good food, good company and a kitchen that takes its time. Find {{name}} in {{city}}."],
      ["Fresh plates, ==made today==", "Lunch, dinner and everything worth sharing, from {{name}} in {{city}}."],
    ],
    services: { title: "On the ==menu==", eyebrow: "Menu", intro: "Our menu changes as the seasons do. Here's what we're serving now." },
    about: { title: "The kitchen behind ==the plate==", eyebrow: "Our story" },
    why: {
      title: "Why people ==come back==",
      eyebrow: "Why {{name}}",
      items: [{ q: "Cooked to order", a: "Your food is made when you order it, not before." }, BOOK_ONLINE, CLEAR_PRICES, REAL_REVIEWS],
    },
    steps: {
      title: "Your table in ==three steps==",
      eyebrow: "How it works",
      items: [
        { q: "Pick a time", a: "See live times and choose the one that suits you." },
        { q: "Tell us who's coming", a: "Add your details and anything we should know, such as allergies." },
        { q: "Come hungry", a: "Your table is ready when you arrive." },
      ],
    },
    faq: [
      { q: "Do you cater for dietary needs?", a: "Tell us about allergies and preferences when you book and we'll plan around them where we can." },
      { q: "Can I book for a group?", a: "Yes. Book online for smaller groups, or call us about a larger one." },
      { q: "Do I need to book?", a: "Booking is the best way to be sure of a table at busy times." },
      { q: "Can I change my booking?", a: "Yes. Use the link in your confirmation email, or give us a call." },
    ],
    close: { title: "Hungry? ==Book your table==", body: "Choose a time online and we'll have your table ready." },
    gallery: { title: "From the ==pass==", eyebrow: "Gallery" },
    booking: { title: "Book a ==table==", intro: "Choose a time that suits you. You'll get a confirmation straight away." },
    team: "The people in the ==kitchen==",
    strip: "Breakfast\nLunch\nDinner\nCatering\nPrivate events",
    looks: [
      { name: "Maison", accent: "#8a1f2d" },
      { name: "Ember", accent: "#ff7a3d", background: "#0f0c0a", surface: "#1b1613" },
      { name: "Pantry", accent: "#2f6f4e", surface: "#eef5f0" },
      { name: "Chilli", accent: "#c2260d" },
      { name: "Trattoria", accent: "#7a4a1e" },
    ],
  },
  beauty: {
    cta: "Book an appointment",
    headerCta: "Book",
    eyebrow: "{{city}}",
    heroes: [
      ["Hair that ==turns heads==", "{{name}} looks after you from the first hello to the last look in the mirror. Find us in {{city}}."],
      ["Look sharp. ==Feel better==", "Cuts, colour and care from people who love what they do. Book {{name}} online."],
      ["Your chair is ==ready==", "Take an hour for yourself at {{name}} in {{city}}."],
    ],
    services: { title: "Services and ==prices==", eyebrow: "Services", intro: "Every service, with its price and how long it takes." },
    about: { title: "More than a ==haircut==", eyebrow: "Our story" },
    why: {
      title: "Why clients ==stay with us==",
      eyebrow: "Why {{name}}",
      items: [{ q: "We listen first", a: "Every appointment starts with what you want, not what we'd like to do." }, BOOK_ONLINE, CLEAR_PRICES, REAL_REVIEWS],
    },
    steps: {
      title: "Booked in ==a minute==",
      eyebrow: "How it works",
      items: [
        { q: "Choose a service", a: "Pick what you'd like done and who you'd like to see." },
        { q: "Pick a time", a: "See live times and choose the one that suits you." },
        { q: "Sit back", a: "We'll send a confirmation, and the chair is yours." },
      ],
    },
    faq: [
      { q: "Can I choose who I see?", a: "Yes. Pick a team member when you book, or choose the first one free." },
      { q: "What if I'm running late?", a: "Call us as soon as you can and we'll do our best to fit you in." },
      { q: "Can I change or cancel?", a: "Yes. Use the link in your confirmation email." },
      { q: "Do you take walk-ins?", a: "When we have a free chair. Booking online is the way to be sure." },
    ],
    close: { title: "Ready for a ==fresh look==?", body: "Pick a time online. It takes about a minute." },
    gallery: { title: "Fresh from the ==chair==", eyebrow: "Our work" },
    booking: { title: "Book your ==appointment==", intro: "Choose a service, a team member and a time." },
    team: "Meet your ==stylists==",
    strip: "Cuts\nColour\nStyling\nShaves\nTreatments",
    looks: [
      { name: "Salon Blanc", accent: "#7c3f58" },
      { name: "Blade", accent: "#d4a657", background: "#0d0d0d", surface: "#191919" },
      { name: "Blush", accent: "#b6456f", surface: "#fbf1f5" },
      { name: "Fade", accent: "#1d4ed8" },
      { name: "Gilded", accent: "#8a6a2f" },
    ],
  },
  cleaning: {
    cta: "Book a clean",
    headerCta: "Book",
    eyebrow: "Cleaning in {{city}}",
    heroes: [
      ["Come home to ==clean==", "{{name}} looks after homes and offices around {{city}}, so you don't have to."],
      ["A cleaner space, ==without the effort==", "Book {{name}} online and get your weekend back."],
      ["Spotless, ==every time==", "Regular cleans and one-off jobs around {{city}}. Book in a minute."],
    ],
    services: { title: "What we ==clean==", eyebrow: "Services", intro: "Pick the clean that fits your place. Prices are shown up front." },
    about: { title: "People who ==care about the details==", eyebrow: "About us" },
    why: {
      title: "Why choose ==us==",
      eyebrow: "Why {{name}}",
      items: [{ q: "A checklist for every job", a: "We work through the same list each visit, so nothing gets missed." }, BOOK_ONLINE, CLEAR_PRICES, REAL_REVIEWS],
    },
    steps: {
      title: "Clean in ==three steps==",
      eyebrow: "How it works",
      items: [
        { q: "Choose your clean", a: "Pick the service that matches your home or office." },
        { q: "Pick a day", a: "See live times and choose the one that suits you." },
        { q: "We take it from there", a: "We arrive at the time you booked and get to work." },
      ],
    },
    faq: [
      { q: "Do I need to be home?", a: "No. Tell us how to get in when you book." },
      { q: "Do you bring supplies?", a: "Tell us what you have when you book and we'll bring the rest." },
      { q: "Can I book a regular clean?", a: "Yes. Book your first clean online and ask us about a regular time." },
      { q: "What if I need to reschedule?", a: "Use the link in your confirmation email, or give us a call." },
    ],
    close: { title: "Get your ==weekend back==", body: "Book a clean online in about a minute." },
    gallery: { title: "Our ==work==", eyebrow: "Before and after" },
    booking: { title: "Book your ==clean==", intro: "Choose a service and a time. You'll get a confirmation straight away." },
    team: "The people who ==do the work==",
    strip: "Home cleans\nOffice cleans\nEnd of lease\nDeep cleans\nWindows",
    looks: [
      { name: "Linen", accent: "#2b6777" },
      { name: "Gleam", accent: "#5eead4", background: "#07131a", surface: "#0f2029" },
      { name: "Fresh Air", accent: "#0e7490", surface: "#ecf7f9" },
      { name: "Shine", accent: "#2563eb" },
      { name: "Pristine", accent: "#3f6b5c" },
    ],
  },
  trades: {
    cta: "Book a job",
    headerCta: "Book",
    eyebrow: "{{category}} in {{city}}",
    heroes: [
      ["Done right, ==the first time==", "{{name}} takes care of jobs big and small around {{city}}."],
      ["The job, ==sorted==", "Tell us what needs doing and book a time online. {{name}} does the rest."],
      ["Reliable work, ==on time==", "Book {{name}} online for work around {{city}}."],
    ],
    services: { title: "What we ==do==", eyebrow: "Services", intro: "Common jobs and their prices. For anything else, give us a call." },
    about: { title: "Work we ==stand behind==", eyebrow: "About us" },
    why: {
      title: "Why people ==call us==",
      eyebrow: "Why {{name}}",
      items: [{ q: "We turn up when we say", a: "You book a time, and that's when we arrive." }, { q: "We leave it tidy", a: "We clean up after ourselves before we go." }, CLEAR_PRICES, REAL_REVIEWS],
    },
    steps: {
      title: "From problem to ==sorted==",
      eyebrow: "How it works",
      items: [
        { q: "Tell us the job", a: "Choose a service, or call us if you're not sure what you need." },
        { q: "Pick a time", a: "See live times and choose the one that suits you." },
        { q: "We get it done", a: "We arrive, do the work and talk you through it." },
      ],
    },
    faq: [
      { q: "Which areas do you cover?", a: "We work around {{city}}. Ask us about your address." },
      { q: "Can I get a quote first?", a: "Yes. Call us and tell us about the job." },
      { q: "What if the job is bigger than expected?", a: "We'll explain what we've found and agree the next step with you before going further." },
      { q: "How do I pay?", a: "You'll see the payment options when you book online." },
    ],
    close: { title: "Got a job that ==needs doing==?", body: "Book a time online, or call us and talk it through." },
    gallery: { title: "Recent ==work==", eyebrow: "Projects" },
    booking: { title: "Book a ==time==", intro: "Choose a service and a time. You'll get a confirmation straight away." },
    team: "The people on ==the tools==",
    strip: "Repairs\nInstallations\nMaintenance\nQuotes\nCall-outs",
    looks: [
      { name: "Blueprint", accent: "#1e3a5f", heading: "fraunces" },
      { name: "Night Shift", accent: "#facc15", background: "#0b0f14", surface: "#161b22", heading: "bricolage" },
      { name: "Toolbox", accent: "#c2410c", surface: "#f8f1ec" },
      { name: "Hi-Vis", accent: "#b45309", heading: "archivo" },
      { name: "Craftsman", accent: "#5b4636" },
    ],
  },
  health: {
    cta: "Book an appointment",
    headerCta: "Book",
    eyebrow: "{{city}}",
    heroes: [
      ["Care that ==takes its time==", "{{name}} is here to help you feel better, at your pace. Find us in {{city}}."],
      ["Feel like ==yourself== again", "Book an appointment with {{name}} online, at a time that suits you."],
      ["Good health, ==made simpler==", "Appointments with {{name}} in {{city}}, booked in a minute."],
    ],
    services: { title: "How we can ==help==", eyebrow: "Services", intro: "Each appointment, with its price and how long it takes." },
    about: { title: "Care built around ==you==", eyebrow: "Our approach" },
    why: {
      title: "Why people ==choose us==",
      eyebrow: "Why {{name}}",
      items: [{ q: "Time to listen", a: "We start by understanding what you need, without rushing." }, BOOK_ONLINE, CLEAR_PRICES, REAL_REVIEWS],
    },
    steps: {
      title: "Your first ==visit==",
      eyebrow: "How it works",
      items: [
        { q: "Choose an appointment", a: "Pick the service that fits, and who you'd like to see." },
        { q: "Pick a time", a: "See live times and choose the one that suits you." },
        { q: "Come as you are", a: "We'll send a confirmation with everything you need to know." },
      ],
    },
    faq: [
      { q: "Do I need a referral?", a: "Not usually. Call us if you're unsure about your situation." },
      { q: "What should I bring?", a: "Anything that helps us understand your history, such as recent results or notes." },
      { q: "Can I change my appointment?", a: "Yes. Use the link in your confirmation email, or give us a call." },
      { q: "Which appointment should I book?", a: "If you're not sure, call us and we'll point you to the right one." },
    ],
    close: { title: "Take the ==first step==", body: "Book an appointment online in about a minute." },
    gallery: { title: "Our ==space==", eyebrow: "The clinic" },
    booking: { title: "Book an ==appointment==", intro: "Choose a service and a time. You'll get a confirmation straight away." },
    team: "The people who'll ==look after you==",
    strip: "Consultations\nTreatments\nFollow-ups\nAssessments\nWellbeing",
    looks: [
      { name: "Sage", accent: "#3f6b5c" },
      { name: "Still", accent: "#7dd3c0", background: "#0a1413", surface: "#12201e", heading: "outfit" },
      { name: "Bloom", accent: "#0f766e", surface: "#edf7f5" },
      { name: "Vital", accent: "#0369a1" },
      { name: "Retreat", accent: "#6b5b3e" },
    ],
  },
  events: {
    cta: "Book with us",
    headerCta: "Enquire",
    eyebrow: "{{city}}",
    heroes: [
      ["Days people ==talk about== for years", "{{name}} plans and runs events around {{city}}, so you can enjoy your own."],
      ["Your event, ==beautifully run==", "Tell {{name}} what you have in mind. We'll take care of the rest."],
      ["Let's make it ==a day to remember==", "Weddings, parties and gatherings around {{city}}, with {{name}}."],
    ],
    services: { title: "What we ==offer==", eyebrow: "Services", intro: "Start with a conversation. Book a time to talk it through." },
    about: { title: "We sweat the ==small stuff==", eyebrow: "Our story" },
    why: {
      title: "Why people ==trust us== with the day",
      eyebrow: "Why {{name}}",
      items: [{ q: "One point of contact", a: "You talk to the same person from the first chat to the last dance." }, { q: "A plan you can see", a: "We share the plan with you, so you always know what happens next." }, BOOK_ONLINE, REAL_REVIEWS],
    },
    steps: {
      title: "From idea to ==the day==",
      eyebrow: "How it works",
      items: [
        { q: "Book a chat", a: "Pick a time online and tell us what you have in mind." },
        { q: "We plan it together", a: "We turn your ideas into a plan and keep you posted." },
        { q: "Enjoy your event", a: "On the day, we run things so you don't have to." },
      ],
    },
    faq: [
      { q: "How far ahead should I book?", a: "The earlier the better, especially for popular dates. Ask us about yours." },
      { q: "Can you work with my venue?", a: "Tell us where you have in mind when we talk." },
      { q: "Can you work to my budget?", a: "Tell us your budget up front and we'll plan around it." },
      { q: "What happens after I book a chat?", a: "You'll get a confirmation, and we'll talk at the time you chose." },
    ],
    close: { title: "Tell us about ==your day==", body: "Book a time to talk. No pressure, just ideas." },
    gallery: { title: "Events we've ==loved==", eyebrow: "Gallery" },
    booking: { title: "Book a ==chat==", intro: "Choose a time and tell us a little about your event." },
    team: "The people behind ==the day==",
    strip: "Weddings\nParties\nGatherings\nCelebrations\nCommunity events",
    looks: [
      { name: "Vow", accent: "#8a5a44", heading: "cormorant", body: "dmsans" },
      { name: "Afterparty", accent: "#f472b6", background: "#0d0a14", surface: "#181224" },
      { name: "Confetti", accent: "#b6456f", surface: "#fbf1f5" },
      { name: "Headline", accent: "#6d28d9" },
      { name: "Evermore", accent: "#77633a" },
    ],
  },
  travel: {
    cta: "Book a trip",
    headerCta: "Book",
    eyebrow: "From {{city}}",
    heroes: [
      ["Go somewhere ==worth the story==", "{{name}} runs trips and tours from {{city}}. Pick a date and pack a bag."],
      ["The trip, ==already planned==", "Choose a tour with {{name}} and leave the details to us."],
      ["See more, ==worry less==", "Tours and trips from {{city}}, booked online in a minute."],
    ],
    services: { title: "Trips and ==tours==", eyebrow: "Tours", intro: "Each tour, with its price and how long it runs." },
    about: { title: "We know ==the way==", eyebrow: "About us" },
    why: {
      title: "Why travel ==with us==",
      eyebrow: "Why {{name}}",
      items: [{ q: "The planning is done", a: "Routes, stops and timings are sorted before you arrive." }, BOOK_ONLINE, CLEAR_PRICES, REAL_REVIEWS],
    },
    steps: {
      title: "From here to ==there==",
      eyebrow: "How it works",
      items: [
        { q: "Choose a trip", a: "Pick the tour that sounds like your kind of day." },
        { q: "Pick a date", a: "See live dates and times and choose yours." },
        { q: "Turn up and go", a: "We'll send the meeting point and what to bring." },
      ],
    },
    faq: [
      { q: "What should I bring?", a: "Your confirmation email lists what you'll need for your trip." },
      { q: "Where do we meet?", a: "The meeting point is in your confirmation email." },
      { q: "What if the weather is bad?", a: "If we need to change plans, we'll contact you as early as we can." },
      { q: "Can I book for a group?", a: "Yes. Book online, or call us about a larger group." },
    ],
    close: { title: "Your next trip ==starts here==", body: "Pick a date online and we'll take care of the rest." },
    gallery: { title: "Places we ==go==", eyebrow: "Gallery" },
    booking: { title: "Book your ==trip==", intro: "Choose a tour and a date. You'll get a confirmation straight away." },
    team: "Your ==guides==",
    strip: "Day trips\nTours\nGroup trips\nWeekends away\nPrivate tours",
    looks: [
      { name: "Atlas", accent: "#1f5f6b" },
      { name: "Red Eye", accent: "#fb923c", background: "#0a0f14", surface: "#131a22" },
      { name: "Postcard", accent: "#0e7490", surface: "#ecf7f9" },
      { name: "Departures", accent: "#be123c" },
      { name: "Voyage", accent: "#5c4a2a" },
    ],
  },
  auto: {
    cta: "Book a time",
    headerCta: "Book",
    eyebrow: "{{category}} in {{city}}",
    heroes: [
      ["Back on the road, ==without the wait==", "{{name}} looks after drivers around {{city}}. Book a time online."],
      ["Driving, ==made easier==", "Book {{name}} online and know exactly when you'll be seen."],
      ["Good hands for ==every drive==", "Book {{name}} in {{city}} in about a minute."],
    ],
    services: { title: "What we ==offer==", eyebrow: "Services", intro: "Each service, with its price and how long it takes." },
    about: { title: "People who ==love cars==", eyebrow: "About us" },
    why: {
      title: "Why drivers ==choose us==",
      eyebrow: "Why {{name}}",
      items: [{ q: "We explain before we start", a: "You'll know what we're doing and why, in plain words." }, BOOK_ONLINE, CLEAR_PRICES, REAL_REVIEWS],
    },
    steps: {
      title: "Booked in ==three steps==",
      eyebrow: "How it works",
      items: [
        { q: "Choose a service", a: "Pick what you need. Call us if you're not sure." },
        { q: "Pick a time", a: "See live times and choose the one that suits you." },
        { q: "We take it from there", a: "Turn up at your time and we'll look after the rest." },
      ],
    },
    faq: [
      { q: "How long will it take?", a: "Each service shows how long it takes when you book." },
      { q: "Can I change my booking?", a: "Yes. Use the link in your confirmation email, or give us a call." },
      { q: "What if I'm not sure what I need?", a: "Call us and describe what's going on. We'll point you to the right service." },
      { q: "How do I pay?", a: "You'll see the payment options when you book online." },
    ],
    close: { title: "Ready when ==you are==", body: "Pick a time online. It takes about a minute." },
    gallery: { title: "In the ==workshop==", eyebrow: "Gallery" },
    booking: { title: "Book a ==time==", intro: "Choose a service and a time. You'll get a confirmation straight away." },
    team: "The people who'll ==look after you==",
    strip: "Servicing\nRepairs\nLessons\nInspections\nDetailing",
    looks: [
      { name: "Grand Tourer", accent: "#7a1f1f", heading: "fraunces" },
      { name: "Redline", accent: "#ef4444", background: "#0b0b0d", surface: "#17171a", heading: "bricolage" },
      { name: "Pit Stop", accent: "#1d4ed8", surface: "#eff3fb" },
      { name: "Torque", accent: "#b91c1c", heading: "archivo" },
      { name: "Heritage", accent: "#4a4f3a" },
    ],
  },
  retail: {
    cta: "Book a time",
    headerCta: "Book",
    eyebrow: "{{city}}",
    heroes: [
      ["Good advice, ==close to home==", "{{name}} helps people around {{city}}. Book a time and come and see us."],
      ["Here to ==help==", "Tell {{name}} what you need and book a time online."],
      ["Local, friendly and ==easy to book==", "Find {{name}} in {{city}} and book in about a minute."],
    ],
    services: { title: "What we ==offer==", eyebrow: "Services", intro: "Each service, with its price and how long it takes." },
    about: { title: "A local business ==that listens==", eyebrow: "About us" },
    why: {
      title: "Why people ==choose us==",
      eyebrow: "Why {{name}}",
      items: [{ q: "Straight answers", a: "We tell you what we think, in plain words." }, BOOK_ONLINE, CLEAR_PRICES, REAL_REVIEWS],
    },
    steps: {
      title: "How it ==works==",
      eyebrow: "Three steps",
      items: [
        { q: "Choose a service", a: "Pick what you need. Call us if you're not sure." },
        { q: "Pick a time", a: "See live times and choose the one that suits you." },
        { q: "Come and see us", a: "We'll send a confirmation with our address." },
      ],
    },
    faq: [
      { q: "Do I need to book?", a: "Booking means we'll be ready for you when you arrive." },
      { q: "Can I change my booking?", a: "Yes. Use the link in your confirmation email, or give us a call." },
      { q: "What if I'm not sure what I need?", a: "Call us and we'll talk it through." },
      { q: "How do I pay?", a: "You'll see the payment options when you book online." },
    ],
    close: { title: "Let's ==talk==", body: "Book a time online, or give us a call." },
    gallery: { title: "Take a ==look around==", eyebrow: "Gallery" },
    booking: { title: "Book a ==time==", intro: "Choose a service and a time. You'll get a confirmation straight away." },
    team: "The people you'll ==meet==",
    strip: "Advice\nAppointments\nConsultations\nIn store\nSupport",
    looks: [
      { name: "Gazette", accent: "#1e3a5f" },
      { name: "After Hours", accent: "#a78bfa", background: "#0c0b14", surface: "#171524" },
      { name: "Corner Shop", accent: "#b45309", surface: "#fbf4ea" },
      { name: "Signal", accent: "#0f766e" },
      { name: "Emporium", accent: "#5b3a2e" },
    ],
  },
  outdoor: {
    cta: "Book your hire",
    headerCta: "Hire now",
    eyebrow: "Hire in {{city}}",
    heroes: [
      ["Your day outside ==starts here==", "{{name}} has the gear ready in {{city}}. Pick a time and go."],
      ["Gear up and ==get out there==", "Book your hire with {{name}} online and skip the queue."],
      ["Less planning, ==more adventure==", "Hire from {{name}} in {{city}}, booked in a minute."],
    ],
    services: { title: "What you can ==hire==", eyebrow: "Hire", intro: "Each hire, with its price and how long you get." },
    about: { title: "We love it ==out here==", eyebrow: "About us" },
    why: {
      title: "Why hire ==with us==",
      eyebrow: "Why {{name}}",
      items: [{ q: "Ready when you arrive", a: "Your gear is set aside for the time you booked." }, { q: "We'll show you how", a: "New to it? We'll run you through the basics before you head off." }, CLEAR_PRICES, REAL_REVIEWS],
    },
    steps: {
      title: "Out there in ==three steps==",
      eyebrow: "How it works",
      items: [
        { q: "Choose your gear", a: "Pick what you'd like to hire and for how long." },
        { q: "Pick a time", a: "See live times and choose the one that suits you." },
        { q: "Turn up and go", a: "We'll have it ready and get you on your way." },
      ],
    },
    faq: [
      { q: "Do I need experience?", a: "Tell us if you're new and we'll run you through the basics." },
      { q: "What should I bring?", a: "Your confirmation email lists what you'll need." },
      { q: "What if the weather is bad?", a: "If conditions aren't right, we'll contact you about moving your booking." },
      { q: "Can I book for a group?", a: "Yes. Book online, or call us about a larger group." },
    ],
    close: { title: "The weather's ==not going to wait==", body: "Book your hire online and we'll have it ready." },
    gallery: { title: "Out on ==the water==", eyebrow: "Gallery" },
    booking: { title: "Book your ==hire==", intro: "Choose your gear and a time. You'll get a confirmation straight away." },
    team: "Your ==crew==",
    strip: "Hourly hire\nHalf day\nFull day\nGroups\nLessons",
    looks: [
      { name: "Coastline", accent: "#1f5f6b" },
      { name: "Deep Water", accent: "#38bdf8", background: "#06121c", surface: "#0e1f2d" },
      { name: "Sandbar", accent: "#c2410c", surface: "#fbf3ea" },
      { name: "Swell", accent: "#0369a1" },
      { name: "Boathouse", accent: "#3d5a4c" },
    ],
  },
  vehicles: {
    cta: "Book your hire",
    headerCta: "Hire now",
    eyebrow: "Hire in {{city}}",
    heroes: [
      ["The right wheels, ==ready to go==", "{{name}} hires out vehicles and equipment in {{city}}. Book online and pick up."],
      ["Hire it. ==Use it==. Hand it back", "Book with {{name}} online and know it's set aside for you."],
      ["Simple hire, ==clear prices==", "Vehicles and equipment from {{name}} in {{city}}."],
    ],
    services: { title: "What you can ==hire==", eyebrow: "Hire", intro: "Each hire, with its price and how long you get." },
    about: { title: "Hire made ==simple==", eyebrow: "About us" },
    why: {
      title: "Why hire ==with us==",
      eyebrow: "Why {{name}}",
      items: [{ q: "Set aside for you", a: "What you book is held for your pick-up time." }, { q: "A quick handover", a: "We run you through it before you leave, so you're confident using it." }, CLEAR_PRICES, REAL_REVIEWS],
    },
    steps: {
      title: "Hire in ==three steps==",
      eyebrow: "How it works",
      items: [
        { q: "Choose what you need", a: "Pick the vehicle or equipment and how long you need it." },
        { q: "Pick a time", a: "See live times and choose your pick-up." },
        { q: "Pick up and go", a: "We'll have it ready and run you through it." },
      ],
    },
    faq: [
      { q: "What do I need to bring?", a: "Your confirmation email lists what you'll need at pick-up." },
      { q: "Can I extend my hire?", a: "Call us before your hire ends and we'll check what's free." },
      { q: "Can I change my booking?", a: "Yes. Use the link in your confirmation email, or give us a call." },
      { q: "Do you deliver?", a: "Ask us about delivery to your address." },
    ],
    close: { title: "Need it ==this week==?", body: "Book online and we'll have it ready for you." },
    gallery: { title: "The ==fleet==", eyebrow: "Gallery" },
    booking: { title: "Book your ==hire==", intro: "Choose what you need and a pick-up time." },
    team: "The people at ==the desk==",
    strip: "Daily hire\nWeekly hire\nWeekend hire\nLong term\nDelivery",
    looks: [
      { name: "Open Road", accent: "#1e3a5f" },
      { name: "Midnight Run", accent: "#facc15", background: "#0b0f14", surface: "#161b22", heading: "bricolage" },
      { name: "Road Trip", accent: "#c2410c", surface: "#fbf3ea" },
      { name: "Payload", accent: "#b45309", heading: "archivo" },
      { name: "Touring", accent: "#3f4a3a" },
    ],
  },
};

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export const PREMIUM_TEMPLATES: Template[] = (Object.keys(PACKS) as FamilyKey[]).flatMap((family) => {
  const pack = PACKS[family];
  return DESIGNS.map((design, i): Template => {
    const look = pack.looks[i];
    return {
      id: `${family}-${slug(look.name)}`,
      name: look.name,
      family,
      tier: "premium",
      description: design.description,
      theme: design.theme(look),
      header: design.header(pack),
      sections: build(design.sections(pack)),
    };
  });
});

// ---------------------------------------------------------------- more standard templates
// Two more for each family, from the basic layouts only.

type Plain = { name: string; accent: string; surface?: string; heading: FontKey; body: FontKey; dark?: boolean; radius?: number };

const MORE: Record<FamilyKey, [Plain, Plain]> = {
  food: [
    { name: "Corner Cafe", accent: "#9a3412", surface: "#fbf3ea", heading: "fraunces", body: "dmsans", radius: 12 },
    { name: "Supper Club", accent: "#e7c27a", heading: "playfair", body: "inter", dark: true, radius: 2 },
  ],
  beauty: [
    { name: "Mirror", accent: "#9d174d", surface: "#fbf1f5", heading: "dmserif", body: "dmsans", radius: 20 },
    { name: "Clipper", accent: "#f5f5f5", heading: "oswald", body: "inter", dark: true, radius: 0 },
  ],
  cleaning: [
    { name: "Bright", accent: "#0369a1", surface: "#eef6fb", heading: "poppins", body: "inter", radius: 16 },
    { name: "Tidy", accent: "#166534", surface: "#eef6f0", heading: "nunito", body: "nunito", radius: 22 },
  ],
  trades: [
    { name: "On Site", accent: "#1e40af", surface: "#eff3fb", heading: "worksans", body: "worksans", radius: 6 },
    { name: "Workshop", accent: "#f97316", heading: "oswald", body: "dmsans", dark: true, radius: 4 },
  ],
  health: [
    { name: "Practice", accent: "#0f766e", surface: "#edf7f5", heading: "manrope", body: "inter", radius: 14 },
    { name: "Stillwater", accent: "#57534e", surface: "#f5f2ee", heading: "lora", body: "dmsans", radius: 18 },
  ],
  events: [
    { name: "Invitation", accent: "#7c2d12", surface: "#fbf3ea", heading: "cormorant", body: "dmsans", radius: 2 },
    { name: "Spotlight", accent: "#f0abfc", heading: "bricolage", body: "inter", dark: true, radius: 16 },
  ],
  travel: [
    { name: "Itinerary", accent: "#155e75", surface: "#ecf7f9", heading: "manrope", body: "manrope", radius: 14 },
    { name: "Trailhead", accent: "#3f6212", surface: "#f2f6ea", heading: "fraunces", body: "worksans", radius: 8 },
  ],
  auto: [
    { name: "Service Bay", accent: "#b91c1c", surface: "#f6f0f0", heading: "oswald", body: "inter", radius: 4 },
    { name: "Night Drive", accent: "#60a5fa", heading: "bricolage", body: "inter", dark: true, radius: 12 },
  ],
  retail: [
    { name: "Storefront", accent: "#1f2937", surface: "#f4f4f5", heading: "inter", body: "inter", radius: 10 },
    { name: "Letterhead", accent: "#7c2d12", surface: "#f8f3ec", heading: "lora", body: "lora", radius: 2 },
  ],
  outdoor: [
    { name: "Tide", accent: "#0e7490", surface: "#ecf7f9", heading: "poppins", body: "dmsans", radius: 18 },
    { name: "Campfire", accent: "#fb923c", heading: "bricolage", body: "dmsans", dark: true, radius: 14 },
  ],
  vehicles: [
    { name: "Depot", accent: "#1e3a8a", surface: "#eff3fb", heading: "worksans", body: "worksans", radius: 6 },
    { name: "Keys", accent: "#15803d", surface: "#eef6f0", heading: "manrope", body: "inter", radius: 16 },
  ],
};

const plainTheme = (p: Plain): SiteTheme =>
  theme({
    mode: p.dark ? "dark" : "light",
    colors: p.dark ? { accent: p.accent } : { accent: p.accent, surface: p.surface },
    headingFont: p.heading,
    bodyFont: p.body,
    headingWeight: ["dmserif", "bebas", "archivo"].includes(p.heading) ? 400 : 700,
    radius: p.radius ?? 14,
    buttonShape: (p.radius ?? 14) <= 4 ? "square" : (p.radius ?? 14) >= 16 ? "pill" : "rounded",
  });

/** Strips ==marks== for the standard templates, which keep their headings plain. */
const bare = (text: string) => text.replace(/==/g, "");

export const MORE_TEMPLATES: Template[] = (Object.keys(MORE) as FamilyKey[]).flatMap((family) => {
  const pack = PACKS[family];
  const [first, second] = MORE[family];
  return [
    {
      id: `${family}-${slug(first.name)}`,
      name: first.name,
      family,
      description: "A full-width photo up top, then your services, story, reviews and hours.",
      theme: plainTheme(first),
      header: header({ ctaLabel: pack.headerCta }),
      sections: build([
        ["hero", "full", { headline: bare(pack.heroes[2][0]), subheadline: pack.heroes[2][1], primaryLabel: pack.cta, secondary: "services", height: "tall", overlay: 45 }],
        ["services", "cards", { title: bare(pack.services.title), intro: pack.services.intro }],
        ["about", "imageLeft", { title: bare(pack.about.title) }, alt],
        ["reviews", "cards", { title: "What customers say" }],
        ["cta", "banner", { title: bare(pack.close.title), body: pack.close.body, buttonLabel: pack.cta }, accentBg],
        ["booking", "card", { title: bare(pack.booking.title), intro: pack.booking.intro }, center],
        ["hours", "table", { title: "Opening hours" }, alt],
        ["contact", "split", {}],
      ]),
    },
    {
      id: `${family}-${slug(second.name)}`,
      name: second.name,
      family,
      description: "A short one-page site: headline, booking, services, questions and how to find you.",
      theme: plainTheme(second),
      header: header({ variant: "minimal", ctaLabel: pack.headerCta }),
      sections: build([
        ["hero", "centered", { headline: bare(pack.heroes[1][0]), subheadline: pack.heroes[1][1], primaryLabel: pack.cta, secondary: "call", height: "medium" }, center],
        ["booking", "card", { title: bare(pack.booking.title), intro: pack.booking.intro }, { ...alt, ...center }],
        ["services", "list", { title: bare(pack.services.title) }],
        ["gallery", "grid", { title: bare(pack.gallery.title), columns: "4" }, alt],
        ["faq", "accordion", { title: "Questions", items: pack.faq }],
        ["contact", "centered", { title: "Find us" }, { ...alt, ...center }],
      ]),
    },
  ] satisfies Template[];
});
