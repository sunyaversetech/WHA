"use client";
// Choosing a starting template. Previewing one shows it in the preview with
// the business's own photos, services and reviews; using one replaces the
// draft (undo brings it back until the next save).
import { useState } from "react";
import { Check, Eye, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { FAMILIES, TEMPLATES, type FamilyKey } from "@/lib/site/templates";
import { FONTS } from "@/lib/site/theme";

export default function TemplatesPanel({
  family,
  current,
  previewing,
  onPreview,
  onUse,
}: {
  family: string;
  current: string | null;
  previewing: string | null;
  onPreview: (id: string | null) => void;
  onUse: (id: string) => void;
}) {
  const [shown, setShown] = useState<FamilyKey | "all">((family in FAMILIES ? family : "all") as FamilyKey | "all");
  const [confirming, setConfirming] = useState<string | null>(null);
  const [tier, setTier] = useState<"all" | "premium" | "standard">("all");
  const inFamily = shown === "all" ? TEMPLATES : TEMPLATES.filter((t) => t.family === shown);
  // Premium designs first, then the standard ones.
  const list = [...inFamily.filter((t) => t.tier === "premium"), ...inFamily.filter((t) => t.tier !== "premium")].filter(
    (t) => tier === "all" || (tier === "premium") === (t.tier === "premium"),
  );
  const premiumCount = inFamily.filter((t) => t.tier === "premium").length;

  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 text-sm leading-6 text-wha-muted">
        Every template uses your own photos, services, hours and reviews. After choosing one you can change anything: sections, layouts, colours and fonts.
      </p>
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-semibold text-wha-ink-2">Show templates for</span>
        <select
          value={shown}
          onChange={(e) => setShown(e.target.value as FamilyKey | "all")}
          className="h-10 rounded-xl border-[1.5px] border-wha-line bg-white px-3 text-sm text-wha-navy outline-none focus:border-wha-navy">
          {(Object.keys(FAMILIES) as FamilyKey[]).map((k) => (
            <option key={k} value={k}>
              {FAMILIES[k].label}
              {k === family ? " (your category)" : ""}
            </option>
          ))}
          <option value="all">All templates</option>
        </select>
      </label>

      <div role="radiogroup" aria-label="Kind of template" className="flex gap-1.5">
        {(
          [
            ["all", `All (${inFamily.length})`],
            ["premium", `Premium (${premiumCount})`],
            ["standard", `Standard (${inFamily.length - premiumCount})`],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={tier === value}
            onClick={() => setTier(value)}
            className={cn(
              "min-h-8 rounded-full border-[1.5px] px-3 text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wha-blue",
              tier === value ? "border-wha-navy bg-wha-navy text-white" : "border-wha-line bg-white text-wha-navy hover:border-wha-navy",
            )}>
            {label}
          </button>
        ))}
      </div>

      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {list.map((t) => {
          const c = t.theme.colors;
          const isCurrent = current === t.id;
          const isPreviewing = previewing === t.id;
          return (
            <li key={t.id} className={cn("rounded-2xl border p-3", isPreviewing ? "border-wha-navy ring-2 ring-wha-navy/15" : "border-[#E8EDF5]")}>
              <div className="flex gap-3">
                <div
                  aria-hidden="true"
                  className="flex h-[72px] w-[88px] shrink-0 flex-col justify-between overflow-hidden rounded-xl border border-black/10 p-2"
                  style={{ background: c.background, color: c.text }}>
                  <span className="truncate text-[13px] leading-tight" style={{ fontFamily: `var(${FONTS[t.theme.headingFont].cssVar}), serif`, fontWeight: t.theme.headingWeight, textTransform: t.theme.headingCase }}>
                    {t.name}
                  </span>
                  <span className="flex gap-1">
                    <span className="h-2.5 w-8 rounded-full" style={{ background: c.accent }} />
                    <span className="h-2.5 w-4 rounded-full" style={{ background: c.surface, border: `1px solid ${c.line}` }} />
                  </span>
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-2 font-semibold text-wha-navy">
                    {t.name}
                    {t.tier === "premium" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF3D6] px-2 py-0.5 text-[11px] font-semibold text-[#7A4B00]">
                        <Sparkles size={11} aria-hidden="true" /> Premium
                      </span>
                    ) : null}
                    {isCurrent ? <span className="rounded-full bg-[#EAF6EE] px-2 py-0.5 text-[11px] font-semibold text-[#146C3C]">Your page</span> : null}
                  </span>
                  <span className="text-xs leading-[18px] text-wha-muted">{t.description}</span>
                  <span className="text-[11px] text-wha-muted">
                    {FONTS[t.theme.headingFont].label} · {FAMILIES[t.family].label}
                  </span>
                </div>
              </div>
              {confirming === t.id ? (
                <div className="mt-3 flex flex-col gap-2 rounded-xl bg-[#FFF6E5] p-3 text-xs leading-5 text-[#7A4B00]">
                  This replaces your page&apos;s sections and styles. Your business details stay the same, and Undo brings your page back until you save.
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onUse(t.id);
                        setConfirming(null);
                      }}
                      className="h-8 rounded-full bg-wha-navy px-3 text-[13px] font-semibold text-white">
                      Use {t.name}
                    </button>
                    <button type="button" onClick={() => setConfirming(null)} className="h-8 rounded-full border-[1.5px] border-wha-line bg-white px-3 text-[13px] font-semibold text-wha-navy">
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    aria-pressed={isPreviewing}
                    onClick={() => onPreview(isPreviewing ? null : t.id)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border-[1.5px] border-wha-line px-3 text-[13px] font-semibold text-wha-navy hover:border-wha-navy">
                    <Eye size={14} aria-hidden="true" /> {isPreviewing ? "Back to my page" : "Preview"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirming(t.id)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full bg-wha-navy px-3 text-[13px] font-semibold text-white">
                    <Check size={14} aria-hidden="true" /> Use this template
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
