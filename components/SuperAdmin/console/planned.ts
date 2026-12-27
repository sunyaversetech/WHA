// Console sections from the 2026 design that have no backend yet. Each page
// shows the design's layout (tabs, columns, tiles) with no data, what the
// section will do, and exactly what backend it needs. Nothing here is data.

export type PlannedTab = { label: string; columns: string[] };

export type PlannedSpec = {
  title: string;
  sub: string;
  tabs: PlannedTab[];
  tiles?: string[];
  will: string[];
  needs: string[];
  superOnly?: boolean;
};

export const PLANNED: Record<string, PlannedSpec> = {
  bookings: {
    title: "Bookings & orders",
    sub: "Every booking, ticket order and deal redemption",
    tabs: [
      { label: "All", columns: ["Booking", "Customer", "Business", "Type", "When", "Amount", "Status"] },
      { label: "Services", columns: ["Booking", "Customer", "Business", "Type", "When", "Amount", "Status"] },
      { label: "Tickets", columns: ["Booking", "Customer", "Business", "Type", "When", "Amount", "Status"] },
      { label: "Deals", columns: ["Booking", "Customer", "Business", "Type", "When", "Amount", "Status"] },
    ],
    will: [
      "Search any booking by ID, customer or business",
      "See what the customer paid, the WHA fee, card fee and what the business gets",
      "Follow the timeline: booked, confirmed, reminded, checked in, completed",
      "Refund in full or in part, to card or as WHA points, and choose who pays",
      "Resend a confirmation or flag a booking as suspicious",
    ],
    needs: [
      "A super-admin list of bookings, ticket purchases and deal redemptions across all businesses (filter by type, search, paging)",
      "A booking detail route with payment breakdown and status history",
      "Admin refund and resend-confirmation actions",
    ],
  },
  disputes: {
    title: "Refunds & disputes",
    sub: "Refunds a business declined and card chargebacks",
    tabs: [
      { label: "Open", columns: ["Case", "Customer", "Business", "Booking", "Amount", "Opened", "Deadline"] },
      { label: "Waiting on someone", columns: ["Case", "Customer", "Business", "Booking", "Amount", "Opened", "Deadline"] },
      { label: "Resolved", columns: ["Case", "Customer", "Business", "Booking", "Amount", "Opened", "Deadline"] },
    ],
    will: [
      "Cases where a customer escalated a refund the business declined",
      "Card chargebacks with the bank’s reason and evidence deadline",
      "The conversation and evidence (booking log, scan log, receipts) in one place",
      "Decide: full, partial or no refund, and who pays",
      "Submit evidence to the bank or accept a chargeback",
      "Hold a business’s payouts while a case is open",
    ],
    needs: [
      "A dispute/refund-request model with messages and evidence",
      "Stripe chargeback webhooks stored as cases",
      "Admin decide, message and respond-to-chargeback actions",
    ],
  },
  moderation: {
    title: "Reviews & reports",
    sub: "Content customers or our filter flagged",
    tabs: [
      { label: "Open", columns: ["Content", "Business", "Reason", "Reported by", "When", "Status"] },
      { label: "Done", columns: ["Content", "Business", "Reason", "Reported by", "When", "Status"] },
    ],
    will: [
      "Reviews, photos and listings that customers reported or our filter flagged",
      "See the author’s history and whether the review is from a verified booking",
      "Keep, hide or remove the content, with a reason sent to the author",
      "Suspend repeat offenders",
    ],
    needs: [
      "A way for customers to report reviews and listings (a reports model)",
      "A super-admin list of reported or flagged reviews",
      "Admin keep / hide actions (removing a review already works through POST /api/review/delete/[id])",
    ],
  },
  payouts: {
    title: "Payouts",
    sub: "Money we send to businesses every Monday",
    superOnly: true,
    tabs: [
      { label: "Upcoming", columns: ["Business", "Payout day", "Bookings", "Amount", "Bank account", "Status"] },
      { label: "Held", columns: ["Business", "Payout day", "Bookings", "Amount", "Bank account", "Status"] },
      { label: "Failed", columns: ["Business", "Payout day", "Bookings", "Amount", "Bank account", "Status"] },
      { label: "Paid", columns: ["Business", "Payout day", "Bookings", "Amount", "Bank account", "Status"] },
    ],
    tiles: ["Next payout", "Held", "Failed", "Paid this month"],
    will: [
      "Upcoming, held, failed and paid payouts for every business",
      "Each payout broken down into bookings, WHA fees and card fees",
      "Hold or release a business’s payouts with a reason",
      "Retry a failed payout after the business fixes their bank details",
    ],
    needs: [
      "A super-admin list of payouts across businesses (the Payout model exists; no admin route reads it)",
      "Admin hold / release / retry actions",
    ],
  },
  fees: {
    title: "Fees & plans",
    sub: "What WHA charges, special rates and tax invoices",
    superOnly: true,
    tabs: [
      { label: "Plans", columns: ["Plan", "Price", "Card fees", "Businesses", "Status"] },
      { label: "Special rates", columns: ["Business", "Rate", "Why", "Until", "Status"] },
      { label: "Tax invoices", columns: ["Invoice", "Business", "Period", "WHA fees", "GST included", "Status"] },
    ],
    tiles: ["Take rate", "WHA revenue", "GST collected", "Next BAS due"],
    will: [
      "The plans businesses can choose and what each includes",
      "Special fee rates for launch offers and partners, with end dates",
      "Monthly tax invoices for WHA fees, with GST",
      "Revenue, take rate and GST collected",
    ],
    needs: [
      "Plan and fee settings stored on the platform and per business",
      "Fee calculation on each booking and tax invoice generation",
      "Admin routes to read and change plans and special rates",
    ],
  },
  rewards: {
    title: "Rewards points",
    sub: "How customers earn and spend WHA points",
    superOnly: true,
    tabs: [
      { label: "Rules", columns: ["Rule", "Setting", "Status"] },
      { label: "Campaigns", columns: ["Campaign", "Bonus", "Dates", "Status"] },
    ],
    tiles: ["Points given out", "Points used", "Owed to customers", "Customers with points"],
    will: [
      "Set how many points customers earn and what they’re worth",
      "Run bonus-points campaigns for set dates",
      "See points issued, spent and still owed",
      "Adjust a customer’s points with a reason",
    ],
    needs: [
      "Admin totals over the PointsEntry ledger",
      "Editable earn/spend rules and bonus campaigns",
      "An admin route to add or remove points for a customer",
    ],
  },
  reports: {
    title: "Reports",
    sub: "Monthly numbers for the whole marketplace",
    tabs: [
      { label: "Money", columns: ["Month", "Gross value", "WHA revenue", "Take rate", "Refunds", "Promo cost", "Points cost"] },
      { label: "Customers", columns: ["Month", "New sign-ups", "Active", "Booked again", "Bookings", "Avg order"] },
      { label: "Businesses", columns: ["Month", "New sign-ups", "Verified", "Live", "Took a booking", "Left"] },
      { label: "Marketplace", columns: ["Month", "Searches", "Ask WHA chats", "Viewed a listing", "Booked", "Conversion"] },
    ],
    tiles: ["Gross value", "WHA revenue", "Refunds", "Cost of promos + points"],
    will: [
      "Month-by-month money, customer, business and marketplace numbers",
      "Download any report as a spreadsheet",
      "Admins without money access see a reduced Money report",
    ],
    needs: [
      "Monthly aggregation routes over bookings, payments, users, businesses and search events",
      "Search and listing-view tracking",
    ],
  },
  ai: {
    title: "Ask WHA (AI)",
    sub: "How the assistant is doing and what it’s allowed to do",
    tabs: [
      { label: "Questions with no good answer", columns: ["Question (anonymised)", "Asked (7d)", "Why", "Status"] },
      { label: "Safety rules", columns: ["Topic", "What Ask WHA does", "Rule"] },
      { label: "Settings", columns: ["Setting", "Value", "Status"] },
    ],
    tiles: ["Chats", "Led to a booking", "Answer rating", "AI cost"],
    will: [
      "Questions Ask WHA couldn’t answer well, so we can add listings or content",
      "Safety rules for topics the assistant must handle carefully",
      "Turn Ask WHA on or off and change its settings",
      "Chats, bookings from chats, ratings and cost",
    ],
    needs: [
      "Logging of Ask WHA questions and outcomes (anonymised)",
      "Stored assistant settings and safety rules with an admin route",
    ],
  },
  campaigns: {
    title: "Notifications & campaigns",
    sub: "Messages to customers and businesses",
    tabs: [
      { label: "Campaigns", columns: ["Campaign", "Channel", "Audience", "When", "Result", "Status"] },
      { label: "Automatic messages", columns: ["Message", "Channel", "Sent", "Status"] },
    ],
    tiles: ["Push opt-in", "Email opt-in", "Unsubscribed", "Quiet hours"],
    will: [
      "Send push and email campaigns to a chosen audience and city",
      "Schedule campaigns and see opens and bookings",
      "Edit the automatic messages (booking confirmations, reminders)",
      "Respect quiet hours and unsubscribes",
    ],
    needs: [
      "A campaign model with audience rules and scheduling",
      "A send job for push (PushToken exists) and marketing email",
      "Editable message templates with an admin route",
    ],
  },
  support: {
    title: "Support tickets",
    sub: "Help requests from the app and website",
    tabs: [
      { label: "Open", columns: ["Ticket", "From", "Priority", "Assigned", "Waiting"] },
      { label: "Waiting", columns: ["Ticket", "From", "Priority", "Assigned", "Waiting"] },
      { label: "Solved", columns: ["Ticket", "From", "Priority", "Assigned", "Waiting"] },
    ],
    tiles: ["Open tickets", "First reply", "Solved", "Satisfaction"],
    will: [
      "Help requests from customers and businesses in one inbox",
      "Assign, reply and set priority",
      "Link a ticket to the customer, business or booking it’s about",
      "Reply times and satisfaction",
    ],
    needs: [
      "A support ticket model with messages",
      "A way to open tickets from the app and website (today /support is a static page)",
      "Admin list, reply and assign routes",
    ],
  },
  team: {
    title: "Admin team & roles",
    sub: "Who can sign in to this console and what they can do",
    superOnly: true,
    tabs: [
      { label: "People", columns: ["Person", "Role", "2-step sign-in", "Last sign-in", "Status"] },
      { label: "Roles", columns: ["Role", "People"] },
    ],
    will: [
      "Invite admins and choose their role",
      "A limited Admin role that can’t see money, fees, team or settings",
      "Require 2-step sign-in for every admin",
      "Remove access straight away",
    ],
    needs: [
      "Admin roles and permissions (today there is one “super-admin” account type and no limited admin)",
      "Invite and remove-admin routes",
      "Sign-in history per admin",
    ],
  },
  audit: {
    title: "Audit log",
    sub: "Every admin action, kept for 7 years",
    tabs: [
      { label: "All", columns: ["When", "Admin", "Action", "On", "Details"] },
      { label: "Accounts", columns: ["When", "Admin", "Action", "On", "Details"] },
      { label: "Money", columns: ["When", "Admin", "Action", "On", "Details"] },
      { label: "Content", columns: ["When", "Admin", "Action", "On", "Details"] },
      { label: "Settings", columns: ["When", "Admin", "Action", "On", "Details"] },
    ],
    will: [
      "Every action an admin takes: approvals, blocks, refunds, fee changes, deletions",
      "Filter by area and search by admin or record",
      "Export for compliance",
    ],
    needs: [
      "An audit-log model written by every super-admin route",
      "A read-only admin route to list and filter it",
    ],
  },
  settings: {
    title: "Platform settings",
    sub: "Feature switches, app versions, legal documents and company details",
    superOnly: true,
    tabs: [
      { label: "Feature switches", columns: ["Feature", "Status"] },
      { label: "App", columns: ["Setting", "Now", "Status"] },
      { label: "Legal", columns: ["Document", "Current version", "Status"] },
      { label: "Company", columns: ["Detail", "Value"] },
    ],
    will: [
      "Turn features on and off without a release",
      "Set the minimum app version and maintenance messages",
      "Publish new versions of the terms and privacy policy",
      "Company details used on invoices",
    ],
    needs: ["A platform settings store with an admin read/write route", "Versioned legal documents"],
  },
};
