"use client";
// Site-wide styles: colours, fonts, sizes and weights, shapes, header and footer.
import { AlertTriangle } from "lucide-react";
import type { SiteDoc } from "@/lib/site/doc";
import { DARK, FONTS, FONT_KEYS, LIGHT, THEME_LIMITS, contrast, type FontKey, type SiteColors, type SiteTheme } from "@/lib/site/theme";
import { Chips, ColorInput, SelectInput, Slider, TextInput, Toggle } from "./fields";

const WEIGHT_NAMES: Record<number, string> = {
  300: "Light",
  400: "Regular",
  500: "Medium",
  600: "Semibold",
  700: "Bold",
  800: "Extra bold",
  900: "Black",
};

const PALETTES: { name: string; mode: "light" | "dark"; colors: Partial<SiteColors> }[] = [
  { name: "Navy", mode: "light", colors: { accent: "#0b2545", surface: "#f1f4f9" } },
  { name: "Forest", mode: "light", colors: { accent: "#1f5f3f", surface: "#eef5f0" } },
  { name: "Wine", mode: "light", colors: { accent: "#8a1f2d", surface: "#f6f0f0" } },
  { name: "Ocean", mode: "light", colors: { accent: "#0e7490", surface: "#ecf7f9" } },
  { name: "Sunset", mode: "light", colors: { accent: "#c2410c", surface: "#f8f1ec" } },
  { name: "Mono", mode: "light", colors: { accent: "#111111", surface: "#f4f4f4" } },
  { name: "Night", mode: "dark", colors: { accent: "#f59e0b" } },
  { name: "Midnight", mode: "dark", colors: { accent: "#8ab4ff", background: "#0c1222", surface: "#151d33" } },
];

const COLOR_LABELS: Record<keyof SiteColors, string> = {
  background: "Page background",
  surface: "Panels and alternate sections",
  text: "Text",
  muted: "Secondary text",
  line: "Lines and borders",
  accent: "Buttons and highlights",
};

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="m-0 flex flex-col gap-4 border-0 border-t border-[#EDF0F6] p-0 pt-4 first:border-t-0 first:pt-0">
      <legend className="float-left mb-1 w-full p-0 font-display text-[15px] font-bold text-wha-navy">{title}</legend>
      {children}
    </fieldset>
  );
}

const nearest = (weights: number[], w: number) => weights.reduce((best, x) => (Math.abs(x - w) < Math.abs(best - w) ? x : best), weights[0]);

export default function ThemePanel({ doc, onChange }: { doc: SiteDoc; onChange: (doc: SiteDoc) => void }) {
  const theme = doc.theme;
  const setTheme = (patch: Partial<SiteTheme>) => onChange({ ...doc, theme: { ...theme, ...patch } });
  const setColors = (patch: Partial<SiteColors>) => setTheme({ colors: { ...theme.colors, ...patch } });

  const fontOptions = FONT_KEYS.map((k) => ({ value: k, label: FONTS[k].label, group: FONTS[k].group }));
  const headingWeights = FONTS[theme.headingFont].weights;
  const bodyWeights = FONTS[theme.bodyFont].weights.filter((w) => w <= 600);
  const textContrast = contrast(theme.colors.text, theme.colors.background);
  const mutedContrast = contrast(theme.colors.muted, theme.colors.background);

  return (
    <div className="flex flex-col gap-6">
      <Group title="Colours">
        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-semibold text-wha-ink-2">Start from a palette</span>
          <div className="grid grid-cols-4 gap-2">
            {PALETTES.map((p) => {
              const base = p.mode === "dark" ? DARK : LIGHT;
              const c = { ...base, ...p.colors };
              return (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => setTheme({ mode: p.mode, colors: c })}
                  className="flex flex-col items-center gap-1 rounded-xl border border-wha-line p-2 text-[11px] font-semibold text-wha-navy hover:border-wha-navy focus-visible:outline-2 focus-visible:outline-wha-blue">
                  <span className="flex h-7 w-full overflow-hidden rounded-md border border-black/10" aria-hidden="true">
                    <span className="flex-1" style={{ background: c.background }} />
                    <span className="flex-1" style={{ background: c.surface }} />
                    <span className="flex-1" style={{ background: c.accent }} />
                    <span className="flex-1" style={{ background: c.text }} />
                  </span>
                  {p.name}
                </button>
              );
            })}
          </div>
        </div>
        <Chips
          label="Light or dark"
          value={theme.mode}
          options={[
            { value: "light", label: "Light" },
            { value: "dark", label: "Dark" },
          ]}
          onChange={(mode) => setTheme({ mode, colors: { ...(mode === "dark" ? DARK : LIGHT), accent: mode === theme.mode ? theme.colors.accent : (mode === "dark" ? DARK : LIGHT).accent } })}
        />
        <div className="flex flex-col gap-2">
          {(Object.keys(COLOR_LABELS) as (keyof SiteColors)[]).map((k) => (
            <ColorInput key={k} label={COLOR_LABELS[k]} value={theme.colors[k]} onChange={(v) => setColors({ [k]: v })} />
          ))}
        </div>
        {textContrast < 4.5 || mutedContrast < 4.5 ? (
          <p className="m-0 flex gap-2 rounded-xl bg-[#FFF6E5] p-3 text-xs leading-5 text-[#7A4B00]">
            <AlertTriangle size={16} className="shrink-0" aria-hidden="true" />
            {textContrast < 4.5 ? "Your text colour is hard to read on the page background." : "Your secondary text is hard to read on the page background."} Pick a darker or lighter colour so everyone can read it.
          </p>
        ) : null}
      </Group>

      <Group title="Fonts">
        <SelectInput
          label="Headings"
          value={theme.headingFont}
          options={fontOptions}
          onChange={(v) => {
            const key = v as FontKey;
            setTheme({ headingFont: key, headingWeight: nearest(FONTS[key].weights, theme.headingWeight) });
          }}
        />
        <SelectInput
          label="Heading weight"
          value={String(nearest(headingWeights, theme.headingWeight))}
          options={headingWeights.map((w) => ({ value: String(w), label: `${WEIGHT_NAMES[w] ?? w} (${w})` }))}
          onChange={(v) => setTheme({ headingWeight: Number(v) })}
        />
        <SelectInput
          label="Body text"
          value={theme.bodyFont}
          options={fontOptions.filter((o) => o.group !== "Display")}
          onChange={(v) => {
            const key = v as FontKey;
            setTheme({ bodyFont: key, bodyWeight: nearest(FONTS[key].weights.filter((w) => w <= 600), theme.bodyWeight) });
          }}
        />
        <SelectInput
          label="Body weight"
          value={String(nearest(bodyWeights, theme.bodyWeight))}
          options={bodyWeights.map((w) => ({ value: String(w), label: `${WEIGHT_NAMES[w] ?? w} (${w})` }))}
          onChange={(v) => setTheme({ bodyWeight: Number(v) })}
        />
      </Group>

      <Group title="Text size and spacing">
        <Slider label="Text size" value={theme.baseSize} min={THEME_LIMITS.baseSize[0]} max={THEME_LIMITS.baseSize[1]} onChange={(v) => setTheme({ baseSize: v })} format={(v) => `${v}px`} />
        <Slider
          label="Heading size"
          value={theme.headingScale}
          min={THEME_LIMITS.headingScale[0]}
          max={THEME_LIMITS.headingScale[1]}
          step={0.01}
          onChange={(v) => setTheme({ headingScale: v })}
          format={(v) => `×${v.toFixed(2)}`}
        />
        <Slider label="Line spacing" value={theme.lineHeight} min={THEME_LIMITS.lineHeight[0]} max={THEME_LIMITS.lineHeight[1]} step={0.05} onChange={(v) => setTheme({ lineHeight: v })} format={(v) => v.toFixed(2)} />
        <Slider
          label="Heading letter spacing"
          value={theme.headingTracking}
          min={THEME_LIMITS.headingTracking[0]}
          max={THEME_LIMITS.headingTracking[1]}
          step={0.01}
          onChange={(v) => setTheme({ headingTracking: v })}
          format={(v) => `${v > 0 ? "+" : ""}${v.toFixed(2)}`}
        />
        <Chips
          label="Heading capitals"
          value={theme.headingCase}
          options={[
            { value: "none", label: "As typed" },
            { value: "uppercase", label: "ALL CAPS" },
          ]}
          onChange={(headingCase) => setTheme({ headingCase })}
        />
      </Group>

      <Group title="Shapes and layout">
        <Slider label="Corner rounding" value={theme.radius} min={THEME_LIMITS.radius[0]} max={THEME_LIMITS.radius[1]} onChange={(v) => setTheme({ radius: v })} format={(v) => `${v}px`} />
        <Chips
          label="Buttons"
          value={theme.buttonShape}
          options={[
            { value: "pill", label: "Pill" },
            { value: "rounded", label: "Rounded" },
            { value: "square", label: "Square" },
          ]}
          onChange={(buttonShape) => setTheme({ buttonShape })}
        />
        <Chips
          label="Space between sections"
          value={theme.spacing}
          options={[
            { value: "compact", label: "Compact" },
            { value: "comfortable", label: "Comfortable" },
            { value: "airy", label: "Airy" },
          ]}
          onChange={(spacing) => setTheme({ spacing })}
        />
        <Chips
          label="Page width"
          value={theme.width}
          options={[
            { value: "narrow", label: "Narrow" },
            { value: "normal", label: "Normal" },
            { value: "wide", label: "Wide" },
          ]}
          onChange={(width) => setTheme({ width })}
        />
      </Group>

      <Group title="Finishing touches">
        <Chips
          label="Cards"
          value={theme.cardStyle}
          options={[
            { value: "outline", label: "Outlined" },
            { value: "soft", label: "Flat" },
            { value: "elevated", label: "Shadow" },
          ]}
          onChange={(cardStyle) => setTheme({ cardStyle })}
        />
        <Chips
          label="Highlighted words"
          value={theme.markStyle}
          options={[
            { value: "color", label: "Brand colour" },
            { value: "italic", label: "Italic" },
            { value: "underline", label: "Underline" },
            { value: "highlight", label: "Marker" },
          ]}
          onChange={(markStyle) => setTheme({ markStyle })}
        />
        <Toggle label="Sections rise in as visitors scroll" checked={theme.motion === "reveal"} onChange={(on) => setTheme({ motion: on ? "reveal" : "none" })} />
        <Toggle label="Soft colour glow behind the top section" checked={theme.glow} onChange={(glow) => setTheme({ glow })} />
        <p className="m-0 text-xs leading-[18px] text-wha-muted">
          To highlight words, select them in a heading or paragraph and press the A button. The scroll effect shows on your live site, not in this preview, and is skipped for visitors who turn motion off.
        </p>
      </Group>

      <Group title="Header">
        <Chips
          label="Layout"
          value={doc.header.variant}
          options={[
            { value: "simple", label: "Name left, links right" },
            { value: "centered", label: "Centred" },
            { value: "minimal", label: "Name and button only" },
          ]}
          onChange={(variant) => onChange({ ...doc, header: { ...doc.header, variant } })}
        />
        <Toggle label="Show links to sections" checked={doc.header.showLinks} onChange={(showLinks) => onChange({ ...doc, header: { ...doc.header, showLinks } })} />
        <Toggle label="Stay at the top while scrolling" checked={doc.header.sticky} onChange={(sticky) => onChange({ ...doc, header: { ...doc.header, sticky } })} />
        <TextInput label="Button text" value={doc.header.ctaLabel} max={30} placeholder="Leave empty for no button" onChange={(ctaLabel) => onChange({ ...doc, header: { ...doc.header, ctaLabel } })} />
      </Group>

      <Group title="Footer">
        <TextInput
          label="Footer note"
          value={doc.footer.note}
          max={200}
          placeholder="ABN 12 345 678 901"
          onChange={(note) => onChange({ ...doc, footer: { note } })}
        />
      </Group>
    </div>
  );
}
