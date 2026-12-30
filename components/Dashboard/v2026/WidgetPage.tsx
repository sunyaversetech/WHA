"use client";
// Website widget: the booking form a business puts on its own website.
// Pick how it looks, copy the snippet, and list the websites allowed to show
// it. Data: /api/mobile/v1/businesses/:id/embed (owners and admins).
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Check, Copy, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useBusinessDetail, useEmbedSettings, useSaveEmbedDomains } from "./api";
import { Btn, ChipChoice, Notice, PageHeader, Section } from "./ui";
import { SITE_URL } from "@/lib/seo";

type Mode = "inline" | "popup";
type Theme = "light" | "dark";

const noSubscribe = () => () => {};
const field =
  "h-11 w-full rounded-xl border-[1.5px] border-wha-line bg-white px-3.5 text-sm text-wha-navy outline-none focus:border-wha-navy";

function snippet(origin: string, slug: string, mode: Mode, theme: Theme, color: string, buttonText: string) {
  const colorAttr = color ? ` data-primary-color="${color}"` : "";
  if (mode === "popup") {
    return `<script src="${origin}/embed.js" data-business="${slug}" data-mode="popup" data-theme="${theme}"${colorAttr} data-button-text="${buttonText.replace(/"/g, "&quot;")}" async></script>`;
  }
  return `<div class="wha-booking" data-business="${slug}" data-theme="${theme}"${colorAttr}></div>\n<script src="${origin}/embed.js" async></script>`;
}

export default function WidgetPage() {
  const { data: biz } = useBusinessDetail();
  const settings = useEmbedSettings();
  const save = useSaveEmbedDomains();
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => SITE_URL);

  const [mode, setMode] = useState<Mode>("inline");
  const [theme, setTheme] = useState<Theme>("light");
  const [color, setColor] = useState("0b2545");
  const [useColor, setUseColor] = useState(false);
  const [buttonText, setButtonText] = useState("Book now");
  const [newDomain, setNewDomain] = useState("");
  const [copied, setCopied] = useState(false);
  const [height, setHeight] = useState(560);
  const frame = useRef<HTMLIFrameElement>(null);

  const staff = biz ? biz.role !== "owner" && biz.role !== "admin" : false;
  const data = settings.data;
  const hex = useColor && /^[0-9a-fA-F]{6}$/.test(color) ? color.toLowerCase() : "";
  const code = data ? snippet(origin, data.slug, mode, theme, hex, buttonText.trim() || "Book now") : "";
  const previewUrl = useMemo(() => {
    if (!data) return null;
    const q = new URLSearchParams({ theme });
    if (hex) q.set("primaryColor", hex);
    return `/embed/${encodeURIComponent(data.slug)}?${q}`;
  }, [data, theme, hex]);

  // The preview reports its height the same way it does on a customer's website.
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      if (e.data?.type === "WHA_EMBED_RESIZE" && Number(e.data.height) > 0) setHeight(Math.min(Math.ceil(Number(e.data.height)), 1600));
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy. Select the code and copy it yourself.");
    }
  };

  const setDomains = (list: string[], done?: () => void) =>
    save.mutate(list, {
      onSuccess: () => done?.(),
      onError: (err: Error) => toast.error(err.message),
    });

  const addDomain = (e: React.FormEvent) => {
    e.preventDefault();
    const value = newDomain.trim();
    if (!value || !data) return;
    setDomains([...data.allowed_domains, value], () => {
      setNewDomain("");
      toast.success("Website added");
    });
  };

  if (staff) {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader title="Website widget" sub="Take bookings on your own website" />
        <Notice tone="amber">The website widget is set up by owners and admins of this business.</Notice>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Website widget" sub="Take bookings on your own website. WHA handles the times, bookings and payments." />

      {settings.isError ? <Notice tone="red">{(settings.error as Error).message}</Notice> : null}
      {data && !data.bookable ? (
        <Notice tone="amber">Customers can&apos;t book this business yet, so the widget will say booking isn&apos;t available until the business is live.</Notice>
      ) : null}

      <Section title="1. Websites that can show your widget">
        <p className="m-0 mb-3 text-sm leading-6 text-wha-muted">
          For your customers&apos; safety the widget only works on the websites you list here. Add your website&apos;s address, for example{" "}
          <span className="font-semibold text-wha-navy">yourbusiness.com.au</span>. The &ldquo;www&rdquo; version is included automatically.
        </p>
        {settings.isLoading ? (
          <div className="h-11 animate-pulse rounded-xl bg-[#F1F4FA]" />
        ) : (
          <>
            {data && data.allowed_domains.length > 0 ? (
              <ul className="m-0 mb-3 flex list-none flex-col gap-2 p-0">
                {data.allowed_domains.map((d) => (
                  <li key={d} className="flex items-center gap-3 rounded-xl border border-[#E8EDF5] px-3.5 py-2">
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-wha-navy">{d}</span>
                    <button
                      type="button"
                      disabled={save.isPending}
                      onClick={() => setDomains(data.allowed_domains.filter((x) => x !== d))}
                      aria-label={`Remove ${d}`}
                      className="grid size-9 place-items-center rounded-full text-wha-muted hover:bg-[#F1F4FA] hover:text-[#8A1C1C] disabled:opacity-50">
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <Notice tone="blue">No websites yet. Until you add one, the widget only works in the preview below.</Notice>
            )}
            {data && data.allowed_domains.length < data.max_domains ? (
              <form onSubmit={addDomain} className="mt-3 flex flex-wrap gap-2">
                <label className="min-w-0 flex-1 basis-56">
                  <span className="sr-only">Website address</span>
                  <input
                    value={newDomain}
                    onChange={(e) => setNewDomain(e.target.value)}
                    placeholder="yourbusiness.com.au"
                    inputMode="url"
                    autoCapitalize="none"
                    spellCheck={false}
                    className={field}
                  />
                </label>
                <Btn type="submit" variant="primary" disabled={save.isPending || !newDomain.trim()}>
                  {save.isPending ? "Saving…" : "Add website"}
                </Btn>
              </form>
            ) : data ? (
              <p className="m-0 mt-3 text-xs text-wha-muted">You can list up to {data.max_domains} websites. Remove one to add another.</p>
            ) : null}
          </>
        )}
      </Section>

      <Section title="2. Choose how it looks">
        <div className="flex flex-col gap-4">
          <ChipChoice
            label="How it appears"
            value={mode}
            onChange={setMode}
            options={[
              { value: "inline", label: "In the page" },
              { value: "popup", label: "Floating button" },
            ]}
          />
          <ChipChoice
            label="Theme"
            value={theme}
            onChange={setTheme}
            options={[
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
            ]}
          />
          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-semibold text-wha-ink-2">Button colour</span>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm text-wha-navy">
                <input type="checkbox" checked={useColor} onChange={(e) => setUseColor(e.target.checked)} className="size-4" />
                Use my brand colour
              </label>
              {useColor ? (
                <>
                  <input
                    type="color"
                    aria-label="Pick a colour"
                    value={`#${/^[0-9a-fA-F]{6}$/.test(color) ? color : "0b2545"}`}
                    onChange={(e) => setColor(e.target.value.slice(1))}
                    className="h-11 w-14 cursor-pointer rounded-xl border-[1.5px] border-wha-line bg-white p-1"
                  />
                  <label className="w-32">
                    <span className="sr-only">Colour code</span>
                    <input
                      value={color}
                      onChange={(e) => setColor(e.target.value.replace(/[^0-9a-fA-F]/g, "").slice(0, 6))}
                      placeholder="0b2545"
                      spellCheck={false}
                      className={field}
                    />
                  </label>
                </>
              ) : null}
            </div>
          </div>
          {mode === "popup" ? (
            <label className="flex max-w-xs flex-col gap-2">
              <span className="text-[13px] font-semibold text-wha-ink-2">Button text</span>
              <input value={buttonText} maxLength={40} onChange={(e) => setButtonText(e.target.value)} className={field} />
            </label>
          ) : null}
        </div>
      </Section>

      <Section
        title="3. Copy this code into your website"
        action={
          <Btn variant="primary" onClick={copy} disabled={!code}>
            {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
            {copied ? "Copied" : "Copy code"}
          </Btn>
        }>
        <p className="m-0 mb-3 text-sm leading-6 text-wha-muted">
          {mode === "inline"
            ? "Paste it where the booking form should appear. It works on any website builder that lets you add custom HTML."
            : "Paste it anywhere in your page, for example just before </body>. A button appears in the bottom-right corner of every page that has it."}
        </p>
        <pre className="m-0 overflow-x-auto whitespace-pre-wrap break-all rounded-xl bg-[#0B1B33] p-4 font-mono text-[13px] leading-6 text-[#E6EDF7]" tabIndex={0} aria-label="Code to copy">
          {code || "Loading…"}
        </pre>
      </Section>

      <Section title="Preview">
        <p className="m-0 mb-3 text-sm leading-6 text-wha-muted">
          This is the real widget. A booking made here is a real booking.
          {mode === "popup" ? " On your website it opens in a popup when the button is pressed." : ""}
        </p>
        {mode === "popup" ? (
          <div className="mb-3 flex justify-end">
            <span
              className="inline-flex min-h-12 items-center rounded-full border border-black/15 px-[22px] text-[15px] font-bold shadow-[0_8px_24px_rgba(3,19,39,0.25)]"
              style={{
                background: hex ? `#${hex}` : theme === "dark" ? "#f2f5f9" : "#0b2545",
                color: (hex ? parseInt(hex.slice(0, 2), 16) * 0.2126 + parseInt(hex.slice(2, 4), 16) * 0.7152 + parseInt(hex.slice(4, 6), 16) * 0.0722 > 153 : theme === "dark") ? "#0b1b33" : "#ffffff",
              }}>
              {buttonText.trim() || "Book now"}
            </span>
          </div>
        ) : null}
        <div className={`mx-auto w-full max-w-[520px] rounded-2xl p-3 ${theme === "dark" ? "bg-[#0B1118]" : "bg-[#F1F4FA]"}`}>
          {previewUrl ? (
            <iframe
              ref={frame}
              key={previewUrl}
              src={previewUrl}
              title="Widget preview"
              scrolling="no"
              style={{ height }}
              className="block w-full border-0 bg-transparent"
            />
          ) : (
            <div className="h-80 animate-pulse rounded-xl bg-white/60" />
          )}
        </div>
      </Section>
    </div>
  );
}
