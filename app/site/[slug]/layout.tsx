import { siteFontVariables } from "./fonts";

// Business websites (<slug>.whaustralia.com or the business's own domain;
// proxy.ts rewrites those hosts to /site/:slug). They sit inside the root
// layout, so WHA's own header, footer and bottom bar are hidden here. On a
// business's domain the browser's path is "/", so those components can't
// tell from the path alone: the site's [data-wha-site] marker hides them.
const css = `
body:has([data-wha-site]) [data-wha-chrome] { display: none !important; }
body:has([data-wha-site]) div.pb-16 { padding-bottom: 0 !important; }
body:has([data-wha-site]) { background: transparent; }
`;

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={siteFontVariables}>
      <style dangerouslySetInnerHTML={{ __html: css }} />
      {children}
    </div>
  );
}
