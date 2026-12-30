"use client";
// Form controls for the website editor. Each one edits a single value and
// reports changes straight away; the editor keeps the document and saves it.
import { useId, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ImagePlus, Loader2, Plus, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useSiteUpload } from "../api";

export const inputClass =
  "h-10 w-full rounded-xl border-[1.5px] border-wha-line bg-white px-3 text-sm text-wha-navy outline-none focus:border-wha-navy";

export function Field({ label, hint, children, htmlFor }: { label: string; hint?: string; children: React.ReactNode; htmlFor?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="text-[13px] font-semibold text-wha-ink-2">
          {label}
        </label>
      ) : (
        <span className="text-[13px] font-semibold text-wha-ink-2">{label}</span>
      )}
      {children}
      {hint ? <span className="text-xs leading-[18px] text-wha-muted">{hint}</span> : null}
    </div>
  );
}

/** Wraps the selected text of a field in a mark, or removes the mark if it is already there. */
function wrapSelection(el: HTMLInputElement | HTMLTextAreaElement, mark: string, max: number): string | null {
  const { value, selectionStart, selectionEnd } = el;
  const from = selectionStart ?? 0;
  const to = selectionEnd ?? 0;
  if (from === to) return null;
  const picked = value.slice(from, to);
  const wrapped = value.slice(from - mark.length, from) === mark && value.slice(to, to + mark.length) === mark;
  const next = wrapped
    ? value.slice(0, from - mark.length) + picked + value.slice(to + mark.length)
    : value.slice(0, from) + mark + picked + mark + value.slice(to);
  if (next.length > max) return null;
  const shift = wrapped ? -mark.length : mark.length;
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(from + shift, to + shift);
  });
  return next;
}

const MARKS = [
  { mark: "**", label: "Bold", face: <span className="font-extrabold">B</span> },
  { mark: "*", label: "Italic", face: <span className="font-serif italic">I</span> },
  { mark: "==", label: "Highlight in your brand colour", face: <span className="rounded-sm bg-[#FFE9A8] px-1">A</span> },
] as const;

export function TextInput({ label, value, onChange, max, placeholder, hint, multiline, format }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  max: number;
  placeholder?: string;
  hint?: string;
  multiline?: boolean;
  /** Shows bold, italic and highlight buttons that act on the selected words. */
  format?: boolean;
}) {
  const id = useId();
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const apply = (mark: string) => {
    const el = ref.current;
    if (!el) return;
    const next = wrapSelection(el, mark, max);
    if (next === null) {
      toast.message(el.selectionStart === el.selectionEnd ? "Select the words to format first." : "There's no room left in this field.");
      return;
    }
    onChange(next);
  };
  return (
    <Field label={label} hint={hint} htmlFor={id}>
      {format ? (
        <div role="toolbar" aria-label={`Format ${label}`} className="flex gap-1">
          {MARKS.map((m) => (
            <button
              key={m.mark}
              type="button"
              aria-label={m.label}
              title={m.label}
              // Keep the selection in the field while the button is pressed.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => apply(m.mark)}
              className="grid h-7 min-w-8 place-items-center rounded-lg border border-wha-line bg-white px-2 text-[13px] text-wha-navy hover:border-wha-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wha-blue">
              {m.face}
            </button>
          ))}
        </div>
      ) : null}
      {multiline ? (
        <textarea
          id={id}
          ref={ref}
          value={value}
          maxLength={max}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          rows={value.length > 240 ? 7 : 4}
          className="resize-y rounded-xl border-[1.5px] border-wha-line bg-white px-3 py-2.5 text-sm leading-6 text-wha-navy outline-none focus:border-wha-navy"
        />
      ) : (
        <input id={id} ref={ref} value={value} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={inputClass} />
      )}
      {value.length > max * 0.8 ? <span className="self-end text-[11px] text-wha-muted">{value.length}/{max}</span> : null}
    </Field>
  );
}

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-1 text-sm text-wha-navy">
      <span>{label}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span
        aria-hidden="true"
        className="relative h-6 w-11 shrink-0 rounded-full bg-wha-line transition-colors peer-checked:bg-wha-navy peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-wha-blue after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5"
      />
    </label>
  );
}

/** One choice from a few options, as chips. */
export function Chips<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <Field label={label}>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const on = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(o.value)}
              className={cn(
                "min-h-8 rounded-full border-[1.5px] px-3 text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wha-blue",
                on ? "border-wha-navy bg-wha-navy text-white" : "border-wha-line bg-white text-wha-navy hover:border-wha-navy",
              )}>
              {o.label}
            </button>
          );
        })}
      </div>
    </Field>
  );
}

export function SelectInput({ label, value, options, onChange }: {
  label: string;
  value: string;
  options: { value: string; label: string; group?: string }[];
  onChange: (v: string) => void;
}) {
  const id = useId();
  const groups = [...new Set(options.map((o) => o.group ?? ""))];
  return (
    <Field label={label} htmlFor={id}>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={inputClass}>
        {groups.map((g) =>
          g ? (
            <optgroup key={g} label={g}>
              {options.filter((o) => o.group === g).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </optgroup>
          ) : (
            options.filter((o) => !o.group).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))
          ),
        )}
      </select>
    </Field>
  );
}

export function Slider({ label, value, min, max, step = 1, onChange, format }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id}>
      <div className="flex items-center gap-3">
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="h-2 flex-1 cursor-pointer accent-[#0b2545]"
        />
        <span className="w-14 text-right text-[13px] tabular-nums text-wha-navy">{format ? format(value) : value}</span>
      </div>
    </Field>
  );
}

export function ColorInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const id = useId();
  // What's typed while it isn't a full colour code yet; otherwise the real value shows.
  const [typing, setTyping] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-2">
      <input
        id={id}
        type="color"
        value={value}
        aria-label={`${label} colour`}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-11 shrink-0 cursor-pointer rounded-lg border-[1.5px] border-wha-line bg-white p-0.5"
      />
      <label htmlFor={`${id}-hex`} className="min-w-0 flex-1 text-[13px] text-wha-ink-2">
        {label}
      </label>
      <input
        id={`${id}-hex`}
        value={typing ?? value}
        onChange={(e) => {
          const v = e.target.value.trim();
          if (/^#[0-9a-f]{6}$/i.test(v)) {
            setTyping(null);
            onChange(v.toLowerCase());
          } else {
            setTyping(v);
          }
        }}
        onBlur={() => setTyping(null)}
        spellCheck={false}
        className="h-9 w-[92px] rounded-lg border-[1.5px] border-wha-line px-2 font-mono text-xs text-wha-navy outline-none focus:border-wha-navy"
      />
    </div>
  );
}

// ---------------------------------------------------------------- media

function useUploader() {
  const upload = useSiteUpload();
  const [busy, setBusy] = useState(0);
  const run = async (files: File[], kind: "image" | "video") => {
    setBusy((n) => n + files.length);
    const urls: string[] = [];
    for (const f of files) {
      try {
        urls.push(await upload(f, kind));
      } catch (e) {
        toast.error(`${f.name}: ${(e as Error).message}`);
      } finally {
        setBusy((n) => n - 1);
      }
    }
    return urls;
  };
  return { run, busy: busy > 0 };
}

export function ImagesInput({ label, value, onChange, max, hint, photos }: {
  label: string;
  value: string[];
  onChange: (v: string[]) => void;
  max: number;
  hint?: string;
  /** The business's profile photos, offered to pick from. */
  photos: string[];
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const { run, busy } = useUploader();
  const [picking, setPicking] = useState(false);
  const single = max === 1;
  const room = max - value.length;
  const add = (urls: string[]) => onChange(single ? urls.slice(0, 1) : [...value, ...urls].slice(0, max));
  const move = (i: number, d: -1 | 1) => {
    const next = [...value];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const unused = photos.filter((p) => !value.includes(p));

  return (
    <Field label={label} hint={hint}>
      {value.length ? (
        <ul className={cn("m-0 grid list-none gap-2 p-0", single ? "grid-cols-1" : "grid-cols-3")}>
          {value.map((src, i) => (
            <li key={src + i} className="group relative overflow-hidden rounded-lg border border-wha-line bg-[#F1F4FA]">
              {/* eslint-disable-next-line @next/next/no-img-element -- small editor thumbnails */}
              <img src={src} alt="" className={cn("block w-full object-cover", single ? "aspect-video" : "aspect-square")} />
              <div className="absolute inset-x-1 bottom-1 flex justify-between gap-1">
                {!single ? (
                  <span className="flex gap-1">
                    <button type="button" aria-label="Move earlier" disabled={i === 0} onClick={() => move(i, -1)} className="grid size-7 place-items-center rounded-full bg-white/95 text-wha-navy shadow disabled:opacity-40">
                      <ArrowLeft size={13} aria-hidden="true" />
                    </button>
                    <button type="button" aria-label="Move later" disabled={i === value.length - 1} onClick={() => move(i, 1)} className="grid size-7 place-items-center rounded-full bg-white/95 text-wha-navy shadow disabled:opacity-40">
                      <ArrowRight size={13} aria-hidden="true" />
                    </button>
                  </span>
                ) : (
                  <span />
                )}
                <button type="button" aria-label="Remove image" onClick={() => onChange(value.filter((_, x) => x !== i))} className="grid size-7 place-items-center rounded-full bg-white/95 text-[#B42318] shadow">
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {single || room > 0 ? (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border-[1.5px] border-wha-navy px-3 text-[13px] font-semibold text-wha-navy disabled:opacity-50">
            {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Upload size={14} aria-hidden="true" />}
            {busy ? "Uploading…" : single && value.length ? "Replace" : "Upload"}
          </button>
          {unused.length ? (
            <button
              type="button"
              aria-expanded={picking}
              onClick={() => setPicking((p) => !p)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border-[1.5px] border-wha-line px-3 text-[13px] font-semibold text-wha-navy">
              <ImagePlus size={14} aria-hidden="true" /> My photos
            </button>
          ) : null}
        </div>
      ) : null}
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        multiple={!single}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={async (e) => {
          const files = Array.from(e.target.files ?? []).slice(0, single ? 1 : Math.max(0, room));
          e.target.value = "";
          if (files.length) add(await run(files, "image"));
        }}
      />
      {picking && unused.length ? (
        <ul className="m-0 grid max-h-56 list-none grid-cols-4 gap-1.5 overflow-y-auto rounded-xl border border-wha-line p-1.5">
          {unused.map((src) => (
            <li key={src}>
              <button
                type="button"
                aria-label="Use this photo"
                onClick={() => {
                  add([src]);
                  if (single) setPicking(false);
                }}
                className="block w-full overflow-hidden rounded-md focus-visible:outline-2 focus-visible:outline-wha-blue">
                {/* eslint-disable-next-line @next/next/no-img-element -- small editor thumbnails */}
                <img src={src} alt="" className="aspect-square w-full object-cover" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </Field>
  );
}

export function VideoInput({ label, value, onChange, hint }: { label: string; value: string; onChange: (v: string) => void; hint?: string }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const { run, busy } = useUploader();
  return (
    <Field label={label} hint={hint}>
      {value ? (
        <div className="relative overflow-hidden rounded-lg border border-wha-line bg-black">
          <video src={value} muted playsInline controls preload="metadata" className="block aspect-video w-full" />
          <button type="button" aria-label="Remove video" onClick={() => onChange("")} className="absolute top-2 right-2 grid size-8 place-items-center rounded-full bg-white/95 text-[#B42318] shadow">
            <Trash2 size={14} aria-hidden="true" />
          </button>
        </div>
      ) : null}
      <div>
        <button
          type="button"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
          className="inline-flex h-9 items-center gap-1.5 rounded-full border-[1.5px] border-wha-navy px-3 text-[13px] font-semibold text-wha-navy disabled:opacity-50">
          {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Upload size={14} aria-hidden="true" />}
          {busy ? "Uploading video…" : value ? "Replace video" : "Upload video"}
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="video/mp4,video/webm"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          const [url] = await run([file], "video");
          if (url) onChange(url);
        }}
      />
    </Field>
  );
}

type QA = { q: string; a: string };

export function QaInput({ label, value, onChange, max, words }: {
  label: string;
  value: QA[];
  onChange: (v: QA[]) => void;
  max: number;
  /** What to call an item and its two parts; defaults to question and answer. */
  words?: { item: string; q: string; a: string };
}) {
  const w = words ?? { item: "Question", q: "Question", a: "Answer" };
  const set = (i: number, patch: Partial<QA>) => onChange(value.map((item, x) => (x === i ? { ...item, ...patch } : item)));
  const move = (i: number, d: -1 | 1) => {
    const next = [...value];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  return (
    <Field label={label}>
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {value.map((item, i) => (
          <li key={i} className="flex flex-col gap-2 rounded-xl border border-wha-line p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-wha-muted">{w.item} {i + 1}</span>
              <span className="flex gap-1">
                <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="grid size-7 place-items-center rounded-full text-wha-navy hover:bg-[#F1F4FA] disabled:opacity-40">
                  <ArrowUp size={14} aria-hidden="true" />
                </button>
                <button type="button" aria-label="Move down" disabled={i === value.length - 1} onClick={() => move(i, 1)} className="grid size-7 place-items-center rounded-full text-wha-navy hover:bg-[#F1F4FA] disabled:opacity-40">
                  <ArrowDown size={14} aria-hidden="true" />
                </button>
                <button type="button" aria-label={`Remove ${w.item.toLowerCase()} ${i + 1}`} onClick={() => onChange(value.filter((_, x) => x !== i))} className="grid size-7 place-items-center rounded-full text-[#B42318] hover:bg-[#FDECEC]">
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </span>
            </div>
            <input aria-label={`${w.q} ${i + 1}`} value={item.q} maxLength={200} placeholder={w.q} onChange={(e) => set(i, { q: e.target.value })} className={inputClass} />
            <textarea
              aria-label={`${w.a} ${i + 1}`}
              value={item.a}
              maxLength={1200}
              rows={3}
              placeholder={w.a}
              onChange={(e) => set(i, { a: e.target.value })}
              className="resize-y rounded-xl border-[1.5px] border-wha-line px-3 py-2 text-sm text-wha-navy outline-none focus:border-wha-navy"
            />
          </li>
        ))}
      </ol>
      {value.length < max ? (
        <button
          type="button"
          onClick={() => onChange([...value, { q: "", a: "" }])}
          className="inline-flex h-9 items-center gap-1.5 self-start rounded-full border-[1.5px] border-wha-navy px-3 text-[13px] font-semibold text-wha-navy">
          <Plus size={14} aria-hidden="true" /> Add {/^[aeiou]/i.test(w.item) ? "an" : "a"} {w.item.toLowerCase()}
        </button>
      ) : null}
    </Field>
  );
}
