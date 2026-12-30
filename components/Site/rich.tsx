// Light text formatting for business websites. A business types plain text;
// a few marks style single words:
//   **bold**   *italic*   ==highlighted==   [link text](https://…)
// Nothing here is HTML: unknown marks are shown as typed, and links must be
// http(s), so pasted text can't inject markup.
import type { ReactNode } from "react";

const TOKEN = /(\*\*[^*\n]+?\*\*|==[^=\n]+?==|\*[^*\n]+?\*|\[[^\]\n]+?\]\(https?:\/\/[^\s)]+\))/g;

export function rich(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let key = 0;
  for (const m of text.matchAll(TOKEN)) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    const tok = m[0];
    if (tok.startsWith("**")) {
      out.push(<strong key={key++}>{tok.slice(2, -2)}</strong>);
    } else if (tok.startsWith("==")) {
      out.push(
        <span key={key++} className="w-mark">
          {tok.slice(2, -2)}
        </span>,
      );
    } else if (tok.startsWith("*")) {
      out.push(<em key={key++}>{tok.slice(1, -1)}</em>);
    } else {
      const split = tok.lastIndexOf("](");
      out.push(
        <a key={key++} href={tok.slice(split + 2, -1)} target="_blank" rel="noopener noreferrer">
          {tok.slice(1, split)}
        </a>,
      );
    }
    last = at + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** The same text with the marks removed (page titles, alt text, descriptions). */
export function plain(text: string): string {
  return text.replace(TOKEN, (tok) => {
    if (tok.startsWith("**") || tok.startsWith("==")) return tok.slice(2, -2);
    if (tok.startsWith("*")) return tok.slice(1, -1);
    return tok.slice(1, tok.lastIndexOf("]("));
  });
}
