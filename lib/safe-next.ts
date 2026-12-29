// Where to send someone after they sign in or sign up, carried as ?next=.
// Only a path on this site is accepted, never another origin.

export const ADD_BUSINESS_PATH = "/business/new";

export function safeNext(value: string | null | undefined): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null;
  // Never bounce back into the sign-in pages.
  if (value.startsWith("/auth")) return null;
  return value;
}

/** `path?next=…`, when there is somewhere to go next. */
export function withNext(path: string, next: string | null | undefined): string {
  const safe = safeNext(next);
  return safe ? `${path}?next=${encodeURIComponent(safe)}` : path;
}

/** The ?next= of the page being viewed (browser only). */
export function nextFromLocation(): string | null {
  if (typeof window === "undefined") return null;
  return safeNext(new URLSearchParams(window.location.search).get("next"));
}
