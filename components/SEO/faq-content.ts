import type { FaqItem } from "./Faq";

// Ready-to-use FAQ copy for <Faq items={...} path="..." />. Every answer is
// limited to facts about WHA that are true today — if pricing or features
// change, update these too (they're also emitted as FAQPage JSON-LD that
// AI assistants quote).

// For the home page ("/"), just above the footer.
export const HOME_FAQ: FaqItem[] = [
  {
    question: "What is What's Happening Australia?",
    answer:
      "What's Happening Australia (WHA) is a website for finding things to do and booking local people in Australia. It lists upcoming events with tickets, local businesses and services you can book online, and deals from local businesses.",
  },
  {
    question: "How do I find things to do near me this weekend?",
    answer:
      'Open <a href="/events">Events</a>, pick your city and choose the dates you are free. You can also <a href="/search">search</a> for a type of event or business, and check <a href="/deals">Deals</a> for current offers.',
  },
  {
    question: "Does it cost anything to use WHA?",
    answer:
      "Browsing and searching WHA is free. When you buy event tickets on WHA there is a booking fee of A$2 per ticket plus a 2.5% card fee, shown before you pay.",
  },
  {
    question: "Can I book a local business on WHA?",
    answer:
      'Yes. Many businesses on WHA take bookings online — open a business page, choose a service and time, and book. You can <a href="/search">search by service</a>, such as a haircut, and filter by city.',
  },
  {
    question: "I run a business or events. How do I get listed?",
    answer:
      'See <a href="/for-businesses">WHA for businesses</a>. WHA charges a 5% fee per paid booking or ticket, and pays businesses out weekly, on Mondays.',
  },
];

// For the /for-businesses landing page, just above the final call to action.
export const FOR_BUSINESSES_FAQ: FaqItem[] = [
  {
    question: "How much does WHA charge businesses?",
    answer:
      "WHA charges a 5% fee on each paid booking or ticket sold through WHA. Buyers of event tickets pay a separate booking fee of A$2 per ticket plus a 2.5% card fee.",
  },
  {
    question: "When do I get paid?",
    answer: "WHA pays businesses out weekly, on Mondays, for paid bookings and ticket sales.",
  },
  {
    question: "Can customers book and pay online?",
    answer:
      "Yes. Customers can book your services or buy tickets to your events on your WHA page, and you manage bookings from your business dashboard.",
  },
  {
    question: "Can I sell tickets to my event on WHA?",
    answer:
      "Yes. You can publish an event with ticket options on WHA and sell tickets directly, or link out to an external ticketing page.",
  },
  {
    question: "How do customers find my business on WHA?",
    answer:
      "People find businesses through WHA search, city and category filters, deals and event pages. A complete profile — services, prices, opening hours, photos and a clear description — helps you show up for the right searches.",
  },
];

// Template for city pages (e.g. "/events?city=canberra" or a future
// "/canberra" page). Pass the city's display name.
export function cityFaq(city: string): FaqItem[] {
  return [
    {
      question: `What's on in ${city} this weekend?`,
      answer: `WHA lists upcoming events in ${city} — filter <a href="/events">Events</a> by ${city} and this weekend's dates to see what's on, then book tickets on WHA or through the organiser.`,
    },
    {
      question: `How can I find free things to do in ${city}?`,
      answer: `Browse WHA events in ${city} — many community events are free or low cost — and check <a href="/deals">Deals</a> for offers from local businesses. Our guide to <a href="/blog/free-and-cheap-things-to-do-in-australian-cities">free and cheap things to do</a> has more ideas.`,
    },
    {
      question: `Can I book local services in ${city} on WHA?`,
      answer: `Yes. <a href="/search">Search WHA</a> for a service in ${city}, such as a haircut, and book a time online with businesses that take bookings on WHA.`,
    },
  ];
}
