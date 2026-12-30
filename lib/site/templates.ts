// Business websites: starting templates, grouped into families of similar
// businesses. A template is only a starting document (theme + sections +
// words); everything in it can be changed in the editor afterwards.
// {{name}}, {{city}} and {{category}} are filled from the business profile.
import { DARK, LIGHT, DEFAULT_THEME, type SiteTheme } from "./theme";
import { newSection, type Section, type SectionStyle, type SectionType } from "./sections";
import { DEFAULT_HEADER, type SiteDoc, type SiteHeader } from "./doc";

export const FAMILIES = {
  food: { label: "Food and dining", categories: ["restaurant", "catering", "food truck"] },
  beauty: { label: "Hair and beauty", categories: ["barber"] },
  cleaning: { label: "Cleaning", categories: ["cleaning"] },
  trades: { label: "Trades and moving", categories: ["electrician", "painter", "plumber", "removalists"] },
  health: { label: "Health and wellness", categories: ["health"] },
  events: { label: "Events, weddings and clubs", categories: ["event-organizer", "wedding", "social club"] },
  travel: { label: "Travel and tours", categories: ["travel and tours"] },
  auto: { label: "Automotive and driving", categories: ["automotive", "driving school"] },
  retail: { label: "Shops and professional services", categories: ["retails", "consultancy", "others"] },
  outdoor: {
    label: "Water and outdoor hire",
    categories: ["kayak-rentals", "surfboard-rentals", "boat-rentals", "ski-rentals", "bike-rentals", "scooter-rentals"],
  },
  vehicles: { label: "Vehicle and equipment hire", categories: ["car-rentals", "camper-van-rentals", "equipment-rentals"] },
} as const;
export type FamilyKey = keyof typeof FAMILIES;

/** The family a business category belongs to (unknown categories go to "retail"). */
export function familyOf(category: string | null | undefined): FamilyKey {
  const c = (category ?? "").toLowerCase();
  for (const [key, f] of Object.entries(FAMILIES)) {
    if ((f.categories as readonly string[]).includes(c)) return key as FamilyKey;
  }
  return "retail";
}

export type Template = {
  id: string;
  name: string;
  family: FamilyKey;
  description: string;
  theme: SiteTheme;
  header: SiteHeader;
  sections: () => Section[];
};

type S = [type: SectionType, variant: string, props?: Record<string, unknown>, style?: Partial<SectionStyle>];
const build = (list: S[]) => () => list.map(([type, variant, props, style]) => newSection(type, variant, props, style));

const theme = (t: Partial<Omit<SiteTheme, "colors">> & { colors?: Partial<SiteTheme["colors"]> }): SiteTheme => {
  const mode = t.mode ?? "light";
  return { ...DEFAULT_THEME, ...t, mode, colors: { ...(mode === "dark" ? DARK : LIGHT), ...t.colors } };
};
const header = (h: Partial<SiteHeader> = {}): SiteHeader => ({ ...DEFAULT_HEADER, ...h });

const alt: Partial<SectionStyle> = { background: "alt" };
const accentBg: Partial<SectionStyle> = { background: "accent", align: "center" };
const center: Partial<SectionStyle> = { align: "center" };

export const TEMPLATES: Template[] = [
  // ---------------------------------------------------------------- food
  {
    id: "food-bistro",
    name: "Bistro",
    family: "food",
    description: "Elegant serif type, a full-width photo and a printed-menu look.",
    theme: theme({ colors: { accent: "#8a1f2d", surface: "#f6f2ef" }, headingFont: "playfair", bodyFont: "lora", headingWeight: 600, radius: 4, buttonShape: "square" }),
    header: header({ variant: "centered", ctaLabel: "Reserve" }),
    sections: build([
      ["hero", "full", { headline: "{{name}}", subheadline: "Seasonal cooking in {{city}}. Come hungry, stay a while.", primaryLabel: "Reserve a table", secondary: "services", height: "screen", overlay: 45 }, center],
      ["services", "menu", { title: "On the menu", showDuration: false }, alt],
      ["about", "imageRight", { title: "Our kitchen" }],
      ["gallery", "masonry", { title: "From the pass", columns: "3" }, alt],
      ["reviews", "quote", { title: "Kind words" }, center],
      ["booking", "split", { title: "Book a table", intro: "Choose a time that suits you. We'll have your table ready." }],
      ["hours", "table", { title: "When we're open" }, alt],
      ["contact", "split", { title: "Find us" }],
    ]),
  },
  {
    id: "food-street",
    name: "Street Food",
    family: "food",
    description: "Loud display type, a photo carousel and bold dark colours.",
    theme: theme({ mode: "dark", colors: { accent: "#f59e0b", background: "#111111", surface: "#1b1b1b" }, headingFont: "bebas", bodyFont: "dmsans", headingWeight: 400, headingCase: "uppercase", headingTracking: 0.03, headingScale: 1.35, radius: 10 }),
    header: header({ ctaLabel: "Order now" }),
    sections: build([
      ["hero", "carousel", { headline: "{{name}}", subheadline: "Fresh, fast and full of flavour around {{city}}.", primaryLabel: "Order now", secondary: "contact", height: "tall", overlay: 50 }],
      ["services", "cards", { title: "The menu", showDuration: false }],
      ["cta", "banner", { title: "Where are we this week?", body: "Follow along or give us a call to find the truck.", buttonLabel: "Call us", action: "call" }, accentBg],
      ["gallery", "grid", { title: "Food we're proud of", columns: "4" }],
      ["reviews", "carousel", { title: "Happy customers" }, alt],
      ["hours", "compact", { title: "Opening times" }],
      ["contact", "centered", { title: "Catch us" }, center],
    ]),
  },
  {
    id: "food-fresh",
    name: "Fresh Kitchen",
    family: "food",
    description: "Light and friendly with green accents, made for cafes and caterers.",
    theme: theme({ colors: { accent: "#2f6f4e", surface: "#eef5f0" }, headingFont: "manrope", bodyFont: "manrope", headingWeight: 800, radius: 18 }),
    header: header({ ctaLabel: "Book" }),
    sections: build([
      ["hero", "split", { headline: "Good food from {{name}}", subheadline: "Made fresh in {{city}} for lunches, events and everything in between.", secondary: "services" }],
      ["about", "imageRight", { title: "Who we are" }, alt],
      ["services", "list", { title: "What we offer" }],
      ["reviews", "cards", { title: "What people say" }, alt],
      ["faq", "accordion", { title: "Good to know", items: [
        { q: "Do you cater for dietary needs?", a: "Yes. Tell us about allergies and preferences when you book and we'll plan around them." },
        { q: "How far ahead should I book?", a: "For events, two weeks is ideal. For smaller orders, a few days is usually fine." },
        { q: "Do you deliver?", a: "We deliver around {{city}}. Ask us about your address." },
      ] }],
      ["booking", "card", { title: "Book with us" }, alt],
      ["contact", "split", {}],
    ]),
  },

  // ---------------------------------------------------------------- beauty
  {
    id: "beauty-barber",
    name: "Classic Barber",
    family: "beauty",
    description: "Strong condensed type on a dark background with copper highlights.",
    theme: theme({ mode: "dark", colors: { accent: "#c2742f", background: "#131313", surface: "#1d1d1d" }, headingFont: "oswald", bodyFont: "worksans", headingWeight: 600, headingCase: "uppercase", headingTracking: 0.04, radius: 6, buttonShape: "rounded" }),
    header: header({ ctaLabel: "Book a cut" }),
    sections: build([
      ["hero", "full", { headline: "{{name}}", subheadline: "Sharp cuts and proper shaves in {{city}}.", primaryLabel: "Book a cut", height: "screen", overlay: 55 }],
      ["services", "list", { title: "Cuts and prices" }],
      ["team", "grid", { title: "Your barbers" }, alt],
      ["booking", "split", { title: "Book your chair", intro: "Pick your barber and a time that works for you." }],
      ["reviews", "carousel", { title: "Word from the chair" }, alt],
      ["hours", "table", {}],
      ["contact", "split", {}],
    ]),
  },
  {
    id: "beauty-studio",
    name: "Studio",
    family: "beauty",
    description: "Soft colours and a modern serif for salons and beauty studios.",
    theme: theme({ colors: { accent: "#a23a5f", surface: "#f8eff2" }, headingFont: "fraunces", bodyFont: "dmsans", headingWeight: 500, radius: 22 }),
    header: header({ ctaLabel: "Book now" }),
    sections: build([
      ["hero", "split", { headline: "Feel like yourself at {{name}}", subheadline: "Hair and beauty in {{city}}, with time to get it right.", secondary: "services" }],
      ["services", "cards", { title: "Treatments" }, alt],
      ["gallery", "masonry", { title: "Recent work", columns: "3" }],
      ["booking", "card", { title: "Book your appointment" }, alt],
      ["reviews", "cards", { title: "Lovely words" }],
      ["contact", "split", { title: "Visit the studio" }, alt],
    ]),
  },
  {
    id: "beauty-minimal",
    name: "Minimal Salon",
    family: "beauty",
    description: "Black and white, lots of space, square edges.",
    theme: theme({ colors: { accent: "#111111", surface: "#f5f5f5" }, headingFont: "inter", bodyFont: "inter", headingWeight: 600, headingTracking: -0.03, radius: 0, buttonShape: "square", spacing: "airy" }),
    header: header({ variant: "minimal", ctaLabel: "Book" }),
    sections: build([
      ["hero", "centered", { headline: "{{name}}", subheadline: "{{city}}", secondary: "services", height: "medium" }, center],
      ["services", "list", { title: "Services" }],
      ["team", "list", { title: "Team" }, alt],
      ["gallery", "grid", { title: "Work", columns: "4" }],
      ["booking", "card", { title: "Book" }, alt],
      ["faq", "list", { title: "Before your visit", items: [
        { q: "How early should I arrive?", a: "Five minutes before your time is perfect." },
        { q: "Can I change my booking?", a: "Yes. Use the link in your confirmation email, or call us." },
      ] }],
      ["contact", "centered", {}, center],
    ]),
  },

  // ---------------------------------------------------------------- cleaning
  {
    id: "cleaning-sparkle",
    name: "Sparkle",
    family: "cleaning",
    description: "Bright sky blue, friendly type and clear prices.",
    theme: theme({ colors: { accent: "#0369a1", surface: "#eef6fb" }, headingFont: "poppins", bodyFont: "poppins", headingWeight: 700, radius: 16 }),
    header: header({ ctaLabel: "Book a clean" }),
    sections: build([
      ["hero", "split", { headline: "A cleaner home, without the hassle", subheadline: "{{name}} cleans homes and offices across {{city}}. Book online in a minute.", primaryLabel: "Book a clean", secondary: "call" }],
      ["services", "cards", { title: "Cleaning services" }, alt],
      ["cta", "banner", { title: "Moving out?", body: "Ask about end-of-lease cleaning.", buttonLabel: "Call us", action: "call" }, accentBg],
      ["reviews", "cards", { title: "Happy customers" }],
      ["faq", "accordion", { title: "Questions", items: [
        { q: "Do I need to be home?", a: "No. Many customers leave a key or a code. Tell us what works for you when you book." },
        { q: "Do you bring your own products?", a: "Yes, we bring everything we need. Tell us if you'd like us to use yours." },
        { q: "Are you insured?", a: "Yes. Ask us for a copy of our insurance at any time." },
      ] }, alt],
      ["booking", "card", { title: "Book online" }],
      ["contact", "split", {}, alt],
    ]),
  },
  {
    id: "cleaning-fresh",
    name: "Fresh Start",
    family: "cleaning",
    description: "Calm green, rounded shapes and a big photo.",
    theme: theme({ colors: { accent: "#047857", surface: "#ecf6f1" }, headingFont: "nunito", bodyFont: "nunito", headingWeight: 800, radius: 24 }),
    header: header({ ctaLabel: "Get booked in" }),
    sections: build([
      ["hero", "full", { headline: "Come home to clean", subheadline: "Regular and one-off cleans from {{name}} in {{city}}.", height: "tall", overlay: 35 }],
      ["about", "imageLeft", { title: "Why customers choose us" }],
      ["services", "list", { title: "What we clean" }, alt],
      ["reviews", "quote", {}, center],
      ["hours", "compact", { title: "When we work" }, alt],
      ["booking", "split", { title: "Book your clean" }],
      ["contact", "centered", {}, { ...center, background: "alt" }],
    ]),
  },
  {
    id: "cleaning-pro",
    name: "Pro Clean",
    family: "cleaning",
    description: "Navy and white with square edges, for commercial cleaners.",
    theme: theme({ colors: { accent: "#1e3a8a", surface: "#f1f4fa" }, headingFont: "manrope", bodyFont: "inter", headingWeight: 800, radius: 4, buttonShape: "square" }),
    header: header({ ctaLabel: "Request a clean" }),
    sections: build([
      ["hero", "centered", { headline: "Commercial and residential cleaning in {{city}}", subheadline: "{{name}}: reliable crews, clear quotes, no surprises.", height: "medium" }, center],
      ["services", "cards", { title: "Our services" }, alt],
      ["team", "grid", { title: "Our team" }],
      ["faq", "accordion", { title: "Common questions", items: [
        { q: "Do you clean outside business hours?", a: "Yes. We can clean early mornings, evenings and weekends." },
        { q: "Can I get a regular schedule?", a: "Yes. Weekly, fortnightly and monthly cleans are available." },
      ] }, alt],
      ["booking", "split", { title: "Book online" }],
      ["contact", "split", {}, alt],
    ]),
  },

  // ---------------------------------------------------------------- trades
  {
    id: "trades-reliable",
    name: "Reliable",
    family: "trades",
    description: "Dark navy with safety amber and big, clear headings.",
    theme: theme({ colors: { accent: "#d97706", surface: "#f3f4f6", text: "#0f172a" }, headingFont: "worksans", bodyFont: "worksans", headingWeight: 800, radius: 8, buttonShape: "rounded" }),
    header: header({ ctaLabel: "Book a job" }),
    sections: build([
      ["hero", "split", { headline: "{{name}}: local {{category}} you can count on", subheadline: "Fast, tidy work across {{city}}. Upfront prices and on-time arrivals.", primaryLabel: "Book a job", secondary: "call" }],
      ["services", "cards", { title: "What we do" }, alt],
      ["cta", "banner", { title: "Urgent job?", body: "Call us and we'll tell you how soon we can get there.", buttonLabel: "Call now", action: "call" }, { background: "inverse", align: "center" }],
      ["reviews", "cards", { title: "Recent customers" }],
      ["faq", "accordion", { title: "Questions", items: [
        { q: "Do you give quotes?", a: "Yes. Book a visit and we'll quote before starting any work." },
        { q: "Are you licensed and insured?", a: "Yes. Ask to see our licence and insurance at any time." },
        { q: "Which areas do you cover?", a: "{{city}} and the surrounding suburbs." },
      ] }, alt],
      ["contact", "split", {}],
    ]),
  },
  {
    id: "trades-craft",
    name: "Craft",
    family: "trades",
    description: "A serif headline and a photo gallery to show off finished work.",
    theme: theme({ colors: { accent: "#9a3412", surface: "#f5f1ee" }, headingFont: "dmserif", bodyFont: "dmsans", headingWeight: 400, radius: 6 }),
    header: header({ ctaLabel: "Get a quote" }),
    sections: build([
      ["hero", "full", { headline: "Quality work, done properly", subheadline: "{{name}}, {{city}}.", primaryLabel: "Get a quote", height: "tall", overlay: 45 }],
      ["about", "imageRight", { title: "How we work" }],
      ["gallery", "grid", { title: "Finished jobs", columns: "3" }, alt],
      ["reviews", "quote", {}, center],
      ["booking", "split", { title: "Book a visit" }, alt],
      ["contact", "split", {}],
    ]),
  },
  {
    id: "trades-straight",
    name: "Straight Talk",
    family: "trades",
    description: "Heavy uppercase type, red accents and no fuss.",
    theme: theme({ colors: { accent: "#b91c1c", surface: "#f4f4f5" }, headingFont: "archivo", bodyFont: "inter", headingWeight: 400, headingCase: "uppercase", headingTracking: 0.01, radius: 0, buttonShape: "square" }),
    header: header({ ctaLabel: "Book" }),
    sections: build([
      ["hero", "centered", { headline: "{{category}} in {{city}}", subheadline: "{{name}}. Honest prices. Work done right the first time.", secondary: "call", height: "medium" }, center],
      ["services", "list", { title: "Services and prices" }, alt],
      ["faq", "list", { title: "Fair questions", items: [
        { q: "What does a call-out cost?", a: "Our call-out fee is listed with our services. We tell you the full price before we start." },
        { q: "Do you clean up after?", a: "Always. We leave the job site as tidy as we found it." },
      ] }],
      ["cta", "banner", { title: "Need us today?", buttonLabel: "Call now", action: "call" }, accentBg],
      ["contact", "centered", {}, center],
    ]),
  },

  // ---------------------------------------------------------------- health
  {
    id: "health-calm",
    name: "Calm",
    family: "health",
    description: "Sage green and a light serif for therapists and studios.",
    theme: theme({ colors: { accent: "#3d6b5e", surface: "#f1f5f3", background: "#fbfcfb" }, headingFont: "cormorant", bodyFont: "nunito", headingWeight: 600, headingScale: 1.3, radius: 20, spacing: "airy" }),
    header: header({ ctaLabel: "Book a session" }),
    sections: build([
      ["hero", "split", { headline: "Care that takes its time", subheadline: "{{name}} in {{city}}.", primaryLabel: "Book a session", secondary: "services" }],
      ["about", "imageLeft", { title: "About {{name}}" }, alt],
      ["services", "list", { title: "Sessions" }],
      ["team", "grid", { title: "Practitioners" }, alt],
      ["booking", "card", { title: "Book online" }],
      ["reviews", "cards", { title: "From our clients" }, alt],
      ["contact", "split", {}],
    ]),
  },
  {
    id: "health-clinic",
    name: "Clinic",
    family: "health",
    description: "Clean, clinical blue with clear information and questions.",
    theme: theme({ colors: { accent: "#0b5c8a", surface: "#eef5fa" }, headingFont: "inter", bodyFont: "inter", headingWeight: 700, radius: 12 }),
    header: header({ ctaLabel: "Book an appointment" }),
    sections: build([
      ["hero", "centered", { headline: "{{name}}", subheadline: "Appointments in {{city}}, bookable online any time.", primaryLabel: "Book an appointment", secondary: "services", height: "medium" }, center],
      ["services", "cards", { title: "Appointments" }, alt],
      ["team", "grid", { title: "Our practitioners" }],
      ["faq", "accordion", { title: "Before your appointment", items: [
        { q: "What should I bring?", a: "Any referral letters and a list of current medications." },
        { q: "How do I cancel?", a: "Use the link in your confirmation email, or call us at least 24 hours ahead." },
      ] }, alt],
      ["hours", "table", {}],
      ["booking", "split", { title: "Book online" }, alt],
      ["contact", "split", {}],
    ]),
  },
  {
    id: "health-move",
    name: "Move",
    family: "health",
    description: "Energetic dark design with a background video for fitness studios.",
    theme: theme({ mode: "dark", colors: { accent: "#f97316", background: "#0e1116", surface: "#171b22" }, headingFont: "oswald", bodyFont: "manrope", headingWeight: 700, headingCase: "uppercase", headingTracking: 0.02, radius: 10 }),
    header: header({ ctaLabel: "Book a class" }),
    sections: build([
      ["hero", "video", { headline: "Train at {{name}}", subheadline: "Classes and sessions in {{city}}.", primaryLabel: "Book a class", height: "screen", overlay: 55 }],
      ["services", "cards", { title: "Classes" }],
      ["reviews", "carousel", { title: "Members say" }, alt],
      ["booking", "split", { title: "Book your spot" }],
      ["contact", "split", {}, alt],
    ]),
  },

  // ---------------------------------------------------------------- events
  {
    id: "events-celebration",
    name: "Celebration",
    family: "events",
    description: "Romantic serif type and a photo carousel for weddings and events.",
    theme: theme({ colors: { accent: "#8b2252", surface: "#f8f1f4" }, headingFont: "playfair", bodyFont: "lora", headingWeight: 500, radius: 8, spacing: "airy" }),
    header: header({ variant: "centered", ctaLabel: "Check dates" }),
    sections: build([
      ["hero", "carousel", { headline: "{{name}}", subheadline: "Unforgettable days in {{city}}.", primaryLabel: "Check dates", height: "screen", overlay: 40 }, center],
      ["about", "imageRight", { title: "Our story" }],
      ["gallery", "masonry", { title: "Moments", columns: "3" }, alt],
      ["reviews", "quote", {}, center],
      ["faq", "accordion", { title: "Planning questions", items: [
        { q: "How far ahead should we book?", a: "Popular dates go 6 to 12 months ahead. Check availability as early as you can." },
        { q: "Can we visit first?", a: "Yes. Book a visit and we'll show you around." },
      ] }, alt],
      ["booking", "split", { title: "Check availability" }],
      ["contact", "split", {}, alt],
    ]),
  },
  {
    id: "events-night",
    name: "Night",
    family: "events",
    description: "A dark, loud look with background video for parties and venues.",
    theme: theme({ mode: "dark", colors: { accent: "#e11d48", background: "#120e1a", surface: "#1d1727" }, headingFont: "bebas", bodyFont: "dmsans", headingWeight: 400, headingCase: "uppercase", headingTracking: 0.04, headingScale: 1.35, radius: 8 }),
    header: header({ ctaLabel: "Get tickets" }),
    sections: build([
      ["hero", "video", { headline: "{{name}}", subheadline: "{{city}}'s night out.", primaryLabel: "Book now", height: "screen", overlay: 55 }, center],
      ["services", "cards", { title: "What's on" }],
      ["gallery", "carousel", { title: "Last time" }, alt],
      ["cta", "banner", { title: "Planning a private event?", buttonLabel: "Get in touch", action: "email" }, accentBg],
      ["contact", "centered", {}, center],
    ]),
  },
  {
    id: "events-community",
    name: "Community",
    family: "events",
    description: "Friendly and open, for clubs and community groups.",
    theme: theme({ colors: { accent: "#1d4ed8", surface: "#eff3fb" }, headingFont: "nunito", bodyFont: "nunito", headingWeight: 800, radius: 18 }),
    header: header({ ctaLabel: "Join in" }),
    sections: build([
      ["hero", "split", { headline: "Welcome to {{name}}", subheadline: "A community in {{city}}. Everyone's welcome.", primaryLabel: "Join in" }],
      ["text", "columns", { title: "What we're about", body: "Tell visitors what your club does, who it's for and how to get involved.\n\nAdd anything else people should know before coming along." }, alt],
      ["services", "list", { title: "Ways to get involved" }],
      ["gallery", "grid", { title: "Out and about", columns: "3" }, alt],
      ["faq", "list", { title: "Questions", items: [{ q: "Can I come along before joining?", a: "Yes, come and meet us first." }] }],
      ["contact", "split", {}, alt],
    ]),
  },

  // ---------------------------------------------------------------- travel
  {
    id: "travel-explorer",
    name: "Explorer",
    family: "travel",
    description: "A tall full-width photo, teal accents and tour cards.",
    theme: theme({ colors: { accent: "#0f766e", surface: "#edf6f5" }, headingFont: "manrope", bodyFont: "manrope", headingWeight: 800, radius: 16 }),
    header: header({ ctaLabel: "Book a tour" }),
    sections: build([
      ["hero", "full", { headline: "See {{city}} with {{name}}", subheadline: "Small-group tours with local guides.", primaryLabel: "Book a tour", height: "screen", overlay: 40 }],
      ["services", "cards", { title: "Tours" }, alt],
      ["gallery", "carousel", { title: "On the road" }],
      ["reviews", "cards", { title: "Traveller reviews" }, alt],
      ["faq", "accordion", { title: "Before you go", items: [
        { q: "What should I bring?", a: "Comfortable shoes, water and a hat. We'll send details with your booking." },
        { q: "What if it rains?", a: "Most tours run in any weather. If we cancel, you'll get a full refund." },
      ] }],
      ["booking", "split", { title: "Book your tour" }, alt],
      ["contact", "split", {}],
    ]),
  },
  {
    id: "travel-coastal",
    name: "Coastal",
    family: "travel",
    description: "Ocean blues, a soft serif and a background video.",
    theme: theme({ colors: { accent: "#075985", surface: "#eef6fb", background: "#fbfdff" }, headingFont: "fraunces", bodyFont: "dmsans", headingWeight: 500, radius: 20 }),
    header: header({ ctaLabel: "Book" }),
    sections: build([
      ["hero", "video", { headline: "{{name}}", subheadline: "Trips and experiences from {{city}}.", height: "tall", overlay: 35 }],
      ["about", "imageLeft", { title: "Why travel with us" }],
      ["services", "list", { title: "Experiences" }, alt],
      ["reviews", "quote", {}, center],
      ["booking", "card", { title: "Book online" }, alt],
      ["contact", "split", {}],
    ]),
  },
  {
    id: "travel-adventure",
    name: "Adventure",
    family: "travel",
    description: "Dark and bold with orange accents and a photo carousel.",
    theme: theme({ mode: "dark", colors: { accent: "#ea580c", background: "#10130f", surface: "#1a1e18" }, headingFont: "oswald", bodyFont: "worksans", headingWeight: 600, headingCase: "uppercase", headingTracking: 0.03, radius: 8 }),
    header: header({ ctaLabel: "Book now" }),
    sections: build([
      ["hero", "carousel", { headline: "Adventure starts in {{city}}", subheadline: "{{name}}", height: "screen", overlay: 50 }],
      ["services", "cards", { title: "Adventures" }],
      ["cta", "banner", { title: "Group or private trip?", buttonLabel: "Ask us", action: "email" }, accentBg],
      ["gallery", "grid", { title: "Out there", columns: "3" }],
      ["faq", "accordion", { title: "Need to know", items: [{ q: "Do I need experience?", a: "Most trips suit beginners. Each trip lists what you need." }] }, alt],
      ["contact", "split", {}],
    ]),
  },

  // ---------------------------------------------------------------- auto
  {
    id: "auto-garage",
    name: "Garage",
    family: "auto",
    description: "Dark slate with red accents and clear service prices.",
    theme: theme({ mode: "dark", colors: { accent: "#ef4444", background: "#111827", surface: "#1b2433" }, headingFont: "worksans", bodyFont: "worksans", headingWeight: 800, radius: 8, buttonShape: "rounded" }),
    header: header({ ctaLabel: "Book a service" }),
    sections: build([
      ["hero", "full", { headline: "{{name}}", subheadline: "Servicing and repairs in {{city}}.", primaryLabel: "Book a service", secondary: "call", height: "tall", overlay: 55 }],
      ["services", "list", { title: "Services and prices" }],
      ["cta", "banner", { title: "Broken down?", buttonLabel: "Call us", action: "call" }, accentBg],
      ["reviews", "cards", { title: "Customer reviews" }, alt],
      ["hours", "table", { title: "Workshop hours" }],
      ["contact", "split", {}, alt],
    ]),
  },
  {
    id: "auto-learn",
    name: "Learn to Drive",
    family: "auto",
    description: "Friendly blue with lesson cards and instructor profiles.",
    theme: theme({ colors: { accent: "#1d4ed8", surface: "#eef3fd" }, headingFont: "poppins", bodyFont: "poppins", headingWeight: 700, radius: 16 }),
    header: header({ ctaLabel: "Book a lesson" }),
    sections: build([
      ["hero", "split", { headline: "Learn to drive with confidence", subheadline: "Patient instructors from {{name}} across {{city}}.", primaryLabel: "Book a lesson" }],
      ["services", "cards", { title: "Lessons and packages" }, alt],
      ["team", "grid", { title: "Your instructors" }],
      ["faq", "accordion", { title: "Learner questions", items: [
        { q: "Can you pick me up?", a: "Yes, we pick up from home, school or work in {{city}}." },
        { q: "Do you help with the driving test?", a: "Yes. We offer test preparation and can provide the car on the day." },
      ] }, alt],
      ["booking", "split", { title: "Book a lesson" }],
      ["contact", "split", {}, alt],
    ]),
  },
  {
    id: "auto-detail",
    name: "Detail",
    family: "auto",
    description: "Black and white, heavy type and a background video.",
    theme: theme({ colors: { accent: "#0f172a", surface: "#f4f5f7" }, headingFont: "archivo", bodyFont: "inter", headingWeight: 400, headingCase: "uppercase", radius: 2, buttonShape: "square" }),
    header: header({ variant: "minimal", ctaLabel: "Book" }),
    sections: build([
      ["hero", "video", { headline: "{{name}}", subheadline: "Detailing in {{city}}.", height: "screen", overlay: 45 }],
      ["services", "cards", { title: "Packages" }],
      ["gallery", "grid", { title: "Before and after", columns: "2" }, alt],
      ["reviews", "cards", {}],
      ["booking", "card", { title: "Book a detail" }, alt],
      ["contact", "centered", {}, center],
    ]),
  },

  // ---------------------------------------------------------------- retail / professional
  {
    id: "retail-boutique",
    name: "Boutique",
    family: "retail",
    description: "Refined serif type and a large photo for shops and boutiques.",
    theme: theme({ colors: { accent: "#1c1917", surface: "#f5f5f4" }, headingFont: "cormorant", bodyFont: "dmsans", headingWeight: 600, headingScale: 1.3, radius: 0, buttonShape: "square", spacing: "airy" }),
    header: header({ variant: "centered", ctaLabel: "Visit us" }),
    sections: build([
      ["hero", "full", { headline: "{{name}}", subheadline: "{{city}}", primaryLabel: "Visit us", secondary: "contact", height: "screen", overlay: 30 }, center],
      ["about", "imageLeft", { title: "The shop" }],
      ["gallery", "masonry", { title: "In store", columns: "3" }, alt],
      ["hours", "table", {}],
      ["contact", "split", { title: "Visit" }, alt],
    ]),
  },
  {
    id: "retail-advisor",
    name: "Advisor",
    family: "retail",
    description: "Trustworthy navy and plain type for consultants and advisers.",
    theme: theme({ colors: { accent: "#1e3a8a", surface: "#f1f4f9" }, headingFont: "inter", bodyFont: "inter", headingWeight: 700, radius: 10 }),
    header: header({ ctaLabel: "Book a meeting" }),
    sections: build([
      ["hero", "centered", { headline: "Clear advice from {{name}}", subheadline: "Helping people and businesses in {{city}}.", primaryLabel: "Book a meeting", secondary: "services", height: "medium" }, center],
      ["text", "columns", { title: "How we help", body: "Describe the problems you solve and who you work with.\n\nExplain what working with you looks like, from the first meeting onwards." }, alt],
      ["services", "list", { title: "Services" }],
      ["team", "grid", { title: "Who you'll work with" }, alt],
      ["faq", "accordion", { title: "Questions", items: [{ q: "Is the first meeting free?", a: "Tell visitors how your first meeting works." }] }],
      ["booking", "split", { title: "Book a meeting" }, alt],
      ["contact", "split", {}],
    ]),
  },
  {
    id: "retail-local",
    name: "Local Shop",
    family: "retail",
    description: "Warm orange, rounded shapes and a photo carousel.",
    theme: theme({ colors: { accent: "#c2410c", surface: "#f8f1ec" }, headingFont: "nunito", bodyFont: "nunito", headingWeight: 800, radius: 20 }),
    header: header({ ctaLabel: "Come in" }),
    sections: build([
      ["hero", "carousel", { headline: "{{name}}", subheadline: "Your local shop in {{city}}.", primaryLabel: "Find us", secondary: "call", height: "tall", overlay: 40 }],
      ["about", "imageRight", { title: "About the shop" }],
      ["gallery", "grid", { title: "Have a look", columns: "3" }, alt],
      ["reviews", "cards", {}],
      ["hours", "compact", {}, alt],
      ["contact", "split", {}],
    ]),
  },

  // ---------------------------------------------------------------- outdoor hire
  {
    id: "outdoor-shoreline",
    name: "Shoreline",
    family: "outdoor",
    description: "Ocean cyan and a background video for water hire.",
    theme: theme({ colors: { accent: "#0e7490", surface: "#ecf7f9" }, headingFont: "manrope", bodyFont: "manrope", headingWeight: 800, radius: 18 }),
    header: header({ ctaLabel: "Hire now" }),
    sections: build([
      ["hero", "video", { headline: "Get out on the water", subheadline: "{{name}}, {{city}}. Hire by the hour or the day.", primaryLabel: "Hire now", height: "screen", overlay: 40 }],
      ["services", "cards", { title: "What you can hire" }, alt],
      ["booking", "split", { title: "Check times and book", intro: "Pick your gear, choose a time and pay online." }],
      ["faq", "accordion", { title: "Before you head out", items: [
        { q: "Do I need experience?", a: "No. We'll show you the basics before you go." },
        { q: "What should I bring?", a: "Sunscreen, a hat, water and clothes you don't mind getting wet." },
        { q: "What happens if the weather turns?", a: "If conditions aren't safe we'll move your booking or refund you." },
      ] }, alt],
      ["reviews", "cards", {}],
      ["hours", "compact", {}, alt],
      ["contact", "split", { title: "Where to find us" }],
    ]),
  },
  {
    id: "outdoor-trailhead",
    name: "Trailhead",
    family: "outdoor",
    description: "Deep forest green with amber accents for bikes and trails.",
    theme: theme({ mode: "dark", colors: { accent: "#f59e0b", background: "#0f1a14", surface: "#18261e" }, headingFont: "oswald", bodyFont: "worksans", headingWeight: 600, headingCase: "uppercase", headingTracking: 0.03, radius: 8 }),
    header: header({ ctaLabel: "Book gear" }),
    sections: build([
      ["hero", "full", { headline: "Ride and explore {{city}}", subheadline: "{{name}}", primaryLabel: "Book gear", height: "screen", overlay: 50 }],
      ["services", "list", { title: "Hire and prices" }],
      ["gallery", "carousel", { title: "Out on the trails" }, alt],
      ["faq", "accordion", { title: "Good to know", items: [{ q: "Are helmets included?", a: "Yes, a helmet comes with every hire." }] }],
      ["booking", "split", { title: "Book online" }, alt],
      ["contact", "split", {}],
    ]),
  },
  {
    id: "outdoor-weekend",
    name: "Weekend",
    family: "outdoor",
    description: "Bright and playful with a carousel and reviews slider.",
    theme: theme({ colors: { accent: "#be123c", surface: "#fbf0f2" }, headingFont: "poppins", bodyFont: "poppins", headingWeight: 700, radius: 22 }),
    header: header({ ctaLabel: "Book now" }),
    sections: build([
      ["hero", "carousel", { headline: "Make a day of it", subheadline: "Hire from {{name}} in {{city}}.", height: "tall", overlay: 35 }],
      ["services", "cards", { title: "Hire options" }, alt],
      ["reviews", "carousel", { title: "Good times" }],
      ["cta", "banner", { title: "Booking for a group?", body: "Call us for group times and prices.", buttonLabel: "Call us", action: "call" }, accentBg],
      ["contact", "split", {}],
    ]),
  },

  // ---------------------------------------------------------------- vehicle / equipment hire
  {
    id: "vehicles-roadready",
    name: "Road Ready",
    family: "vehicles",
    description: "Clean blue and white with your fleet front and centre.",
    theme: theme({ colors: { accent: "#1d4ed8", surface: "#eff3fb" }, headingFont: "inter", bodyFont: "inter", headingWeight: 800, headingTracking: -0.02, radius: 12 }),
    header: header({ ctaLabel: "Book now" }),
    sections: build([
      ["hero", "split", { headline: "Hire from {{name}}", subheadline: "Simple, fair hire in {{city}}. Book online in minutes.", secondary: "services" }],
      ["services", "cards", { title: "Our fleet" }, alt],
      ["faq", "accordion", { title: "Hire questions", items: [
        { q: "What do I need to bring?", a: "Your licence and the card you booked with." },
        { q: "Is there a bond?", a: "Bond details are shown with each item when you book." },
        { q: "Can I return it early?", a: "Yes. Talk to us about any changes to your hire." },
      ] }],
      ["booking", "split", { title: "Check availability" }, alt],
      ["hours", "table", { title: "Pick-up hours" }],
      ["contact", "split", {}, alt],
    ]),
  },
  {
    id: "vehicles-vanlife",
    name: "Vanlife",
    family: "vehicles",
    description: "Earthy green and a soft serif for campervan hire.",
    theme: theme({ colors: { accent: "#166534", surface: "#eef4ef", background: "#fbfcfa" }, headingFont: "fraunces", bodyFont: "dmsans", headingWeight: 600, radius: 18 }),
    header: header({ ctaLabel: "Plan a trip" }),
    sections: build([
      ["hero", "full", { headline: "Your road trip starts here", subheadline: "Campervans from {{name}}, {{city}}.", primaryLabel: "Plan a trip", height: "screen", overlay: 35 }],
      ["about", "imageRight", { title: "Why hire with us" }],
      ["services", "cards", { title: "Vans" }, alt],
      ["gallery", "masonry", { title: "Where people went", columns: "3" }],
      ["reviews", "quote", {}, { ...center, background: "alt" }],
      ["booking", "split", { title: "Book your van" }],
      ["contact", "split", {}, alt],
    ]),
  },
  {
    id: "vehicles-heavy",
    name: "Heavy Duty",
    family: "vehicles",
    description: "Black and safety yellow, heavy type, for equipment hire.",
    theme: theme({ mode: "dark", colors: { accent: "#facc15", background: "#0b0f14", surface: "#161b22" }, headingFont: "archivo", bodyFont: "worksans", headingWeight: 400, headingCase: "uppercase", radius: 0, buttonShape: "square" }),
    header: header({ ctaLabel: "Hire now" }),
    sections: build([
      ["hero", "centered", { headline: "Equipment hire in {{city}}", subheadline: "{{name}}. Daily and weekly rates.", secondary: "call", height: "medium" }, center],
      ["services", "list", { title: "Equipment and rates" }],
      ["cta", "banner", { title: "Need delivery?", buttonLabel: "Call us", action: "call" }, accentBg],
      ["faq", "accordion", { title: "Hire terms", items: [{ q: "Do you deliver to site?", a: "Yes, ask us about delivery to your site." }] }, alt],
      ["contact", "split", {}],
    ]),
  },
];

/** A ready-to-edit document from a template. */
export function docFromTemplate(id: string): SiteDoc | null {
  const t = TEMPLATES.find((x) => x.id === id);
  if (!t) return null;
  return { v: 1, template: t.id, theme: t.theme, header: t.header, footer: { note: "" }, sections: t.sections() };
}

/** Templates for a family first, then the rest. */
export function templatesFor(family: FamilyKey): Template[] {
  return [...TEMPLATES.filter((t) => t.family === family), ...TEMPLATES.filter((t) => t.family !== family)];
}
