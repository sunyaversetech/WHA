import type { Metadata } from "next";

// The booking widget other websites show in a frame (public/embed.js). It
// sits inside the site's root layout, which leaves its header, footer and
// bottom bar out for /embed (each checks the path); this layout removes the
// page background, scrollbar and bottom padding so only the widget shows.
export const metadata: Metadata = {
  title: "Book online",
  robots: { index: false, follow: false },
};

const css = `
html, body { background: transparent !important; }
body { overflow: hidden !important; min-height: 0 !important; }
body > div.pb-16, div.pb-16:has([data-wha-embed]) { padding-bottom: 0 !important; }
`;

export default function EmbedLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: css }} />
      {children}
    </>
  );
}
