# Business websites

Every business on WHA can build its own website in the dashboard (**Website** in the side menu), publish it at a free address, and connect its own domain. Online booking is built into the page, so there's no widget to paste.

- Free address: `https://<slug>.whaustralia.com`
- Own domain: for example `https://pirkacanberra.com.au`, with `www.` redirecting to it
- Editor: `/dashboard/website`. Owners and admins only.

## How it fits together

| Piece | Where |
| --- | --- |
| Site document (theme + sections), templates, fonts | `lib/site/` (`doc.ts`, `sections.ts`, `theme.ts`, `templates.ts`) |
| Rendering | `components/Site/` (`SiteRenderer.tsx`, `SiteSections.tsx`, `HeroMedia.tsx`, `PreviewHost.tsx`) |
| The page visitors see | `app/site/[slug]/` (`page.tsx`, `layout.tsx`, `fonts.ts`, `robots.txt`, `sitemap.xml`) |
| Which host shows which business | `server/lib/siteHost.ts`, used by `proxy.ts` |
| Data for a site (services, hours, reviews, team, photos, booking) | `server/lib/siteData.ts` |
| Dashboard API | `app/api/mobile/v1/businesses/[id]/site/` (`route.ts`, `publish`, `upload`, `domain`) |
| Domain connection | `server/lib/vercelDomains.ts`, `server/lib/siteAdmin.ts` |
| Editor UI | `components/Dashboard/v2026/website/` |

- **Draft and live.** The editor saves to `Business.site.draft`. **Publish** copies the draft to `site.live`, which is what visitors see. Every save is cleaned by `cleanDoc()`: unknown fields are dropped, numbers are clamped, and images must come from our own hosts.
- **Content stays current.** Facts such as services, prices, opening hours, reviews, team and photos are read live from WHA on every visit. Only the layout and wording are saved in the document.
- **Routing.** `proxy.ts` rewrites `<slug>.whaustralia.com` and connected domains to `/site/<slug>`.
  - `/api`, `/_next`, `/embed` and static files pass through unchanged.
  - A custom domain's slug comes from `/api/site/resolve` and is cached in Redis for 5 minutes. A miss is cached for 1 minute.
  - `/site/<slug>` on whaustralia.com itself only works with `?preview=1`, which is how the editor shows its preview. Without it, it redirects to the business's address.
- **WHA's own header, footer and bottom bar** are hidden on sites by the `[data-wha-site]` marker in `app/site/[slug]/layout.tsx`.

## One-time setup

### 1. Free addresses: wildcard domain

In Vercel, **Project → Settings → Domains**, add `*.whaustralia.com`. whaustralia.com already uses Vercel's nameservers, so Vercel handles the DNS and certificates itself.

### 2. Own domains: Vercel API access

Set these environment variables in Vercel, then redeploy:

| Variable | Value |
| --- | --- |
| `VERCEL_API_TOKEN` | A token from **Account Settings → Tokens**, scoped to the team that owns the project. |
| `VERCEL_PROJECT_ID` | **Project → Settings → General → Project ID** |
| `VERCEL_TEAM_ID` | **Team Settings → General → Team ID** (leave unset if the project isn't in a team) |
| `SITE_ROOT_DOMAIN` | Optional. Defaults to `whaustralia.com`. |

Without `VERCEL_API_TOKEN` and `VERCEL_PROJECT_ID`, the editor says custom domains aren't switched on yet, and free addresses still work.

When a business connects a domain, WHA adds it (and `www.`, redirecting to it) to the Vercel project, and shows the DNS records to add at the registrar: an A record for the root domain, CNAME records for subdomains and `www`, and a TXT record if Vercel asks for one. **Check again** asks Vercel whether the DNS is right; once it is, the domain becomes the site's address and its canonical URL.

### 3. Uploads: S3 CORS

Images (up to 10 MB) and hero videos (MP4 or WebM, up to 50 MB) go straight from the browser to S3 under `sites/<businessId>/`, using a signed form. S3 enforces the size limit. The bucket has to accept a browser `POST` from the dashboard. In **S3 → wha-sunya-my-uploads → Permissions → CORS**, add:

```json
[
  {
    "AllowedOrigins": ["https://whaustralia.com", "https://www.whaustralia.com", "http://localhost:3000"],
    "AllowedMethods": ["POST"],
    "AllowedHeaders": ["*"],
    "MaxAgeSeconds": 3600
  }
]
```

**Done on 30 December 2026:** the bucket had no CORS configuration, and this rule was added (id `wha-browser-uploads`, `MaxAgeSeconds` 3000). A test image uploaded through the signed form, was publicly readable, and was then deleted.

Uploaded files must be publicly readable, as the existing profile photos are. If the bucket only allows public reads for certain prefixes, add `sites/*`.

## Trying it locally

- Run `npm run dev` and open `http://<slug>.localhost:3000/?preview=1` (Chrome sends `*.localhost` to your own machine). Without `?preview=1`, the page only shows once the site is published.
- Preview a template: `http://<slug>.localhost:3000/?preview=1&template=food-street`.
- In the dashboard, the editor's preview runs at `/site/<slug>?preview=1`.

## Templates

There are 110 templates: 10 for each of 11 families of similar categories (`FAMILIES` in `lib/site/templates.ts`). Five in each family are **premium** (`tier: "premium"`) and five are standard.

| File | What it holds |
|---|---|
| `lib/site/templates.ts` | The families, and the first 3 standard templates of each. |
| `lib/site/templatesPremium.ts` | The 55 premium templates, and 2 more standard ones per family. |
| `lib/site/templateKit.ts` | The helpers every template is written with (`theme`, `header`, `build`). |

- The editor lists the business's own family first, premium templates on top, with a Premium / Standard filter.
- A template is a theme plus a list of sections with starting words. `{{name}}`, `{{city}}` and `{{category}}` are filled from the business profile.
- **Premium is a label only.** There is no billing yet, so every business can use every template.

**How the premium templates are built.** `templatesPremium.ts` has five *designs* (a page layout and a type style: editorial, noir, studio, bold, signature) and one *pack* of words per family. Each family also gives a name and colour scheme for each design. Five designs × eleven packs = 55 templates.

- To change a family's words, edit its pack in `PACKS`.
- To add a sixth design, add an entry to `DESIGNS` and a sixth look to every pack.
- Template words must not claim licences, awards or years in business: they are published as fact if the business doesn't edit them.

To add a single standard template, add an entry to `BASE` in `templates.ts` with a unique `id`, its `family`, a `theme(...)` and a `build([...])` list of `[type, layout, props, style]` sections.

## What a business can change

- **Site style:**
  - Colours, with 8 starting palettes and a warning when text is hard to read. Button text is dark or white, whichever reads better on the brand colour.
  - Light or dark.
  - Heading and body fonts, from 21 options; each font's actual weights; text size; heading size.
  - Line spacing, heading letter spacing and ALL CAPS.
  - Corner rounding, button shape, space between sections and page width.
  - Finishing touches: card style (outlined, flat, shadow), how highlighted words look (brand colour, italic, underline, marker), sections rising in on scroll, and a colour glow behind the top section.
  - Header layout, links, sticky header and button text; footer note.
- **Sections:** hero, online booking, services, about, gallery, opening hours, reviews, team, questions, call to action, text block, contact, why choose us, numbers, and moving strip.
  - Each has 2–8 layouts (the hero has 8).
  - Each can be added, removed, hidden, duplicated, and reordered by dragging or with buttons.
  - Each has its own background (including a gradient), spacing, alignment, heading size, heading font and content width.
  - Where the layout allows it: cards per row, picture shape, and swapping the two sides. `STYLE_OPTIONS` in `lib/site/sections.ts` says which layouts each applies to.
  - "Numbers" shows only real figures from WHA (rating, reviews, services, team size) plus numbers the business types in.
- **Text formatting:** in headings and paragraphs, select words and press **B**, **I** or **A** (highlight). These are stored as `**bold**`, `*italic*` and `==highlight==`, and drawn by `components/Site/rich.tsx`. Links can be typed as `[label](https://…)`.
- **Editing:** undo and redo, a live preview at desktop, tablet and phone widths, and clicking a section in the preview to edit it.
  - The preview is drawn at the real device width (desktop is at least 1280px) and scaled down to fit, so a small laptop still shows the desktop layout.
  - **Hide editor** / **Show editor** gives the preview the full width. Clicking a section brings the editor back.
  - **Full screen** shows the preview over the whole window, unsaved changes included, with working menu links. **Close** or Escape returns to the editor. The same frame is used throughout, so nothing reloads.
