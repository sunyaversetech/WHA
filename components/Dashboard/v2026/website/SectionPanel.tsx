"use client";
// Editing one section: its layout, its fields (built from lib/site/sections.ts)
// and its own styling.
import { SECTIONS, STYLE_OPTIONS, type FieldDef, type Section, type SectionStyle } from "@/lib/site/sections";
import { FONT_KEYS, FONTS, type FontKey } from "@/lib/site/theme";
import { Chips, ImagesInput, QaInput, SelectInput, Slider, TextInput, Toggle, VideoInput } from "./fields";

const applies = (option: keyof typeof STYLE_OPTIONS, section: Section) => STYLE_OPTIONS[option][section.type]?.includes(section.variant) ?? false;

/** Fields the website draws with bold, italic and highlighted words. */
const FORMATTED = new Set(["headline", "subheadline", "title", "body", "intro"]);

function FieldControl({ def, value, onChange, photos }: { def: FieldDef; value: unknown; onChange: (v: unknown) => void; photos: string[] }) {
  switch (def.kind) {
    case "text":
      return <TextInput format={FORMATTED.has(def.key)} label={def.label} value={typeof value === "string" ? value : ""} max={def.max} placeholder={def.placeholder} onChange={onChange} />;
    case "textarea":
      return <TextInput multiline format={FORMATTED.has(def.key)} label={def.label} value={typeof value === "string" ? value : ""} max={def.max} placeholder={def.placeholder} onChange={onChange} />;
    case "toggle":
      return <Toggle label={def.label} checked={value === true} onChange={onChange} />;
    case "select":
      return def.options.length <= 4 ? (
        <Chips label={def.label} value={String(value ?? def.options[0].value)} options={def.options} onChange={onChange} />
      ) : (
        <SelectInput label={def.label} value={String(value ?? def.options[0].value)} options={def.options} onChange={onChange} />
      );
    case "number":
      return <Slider label={def.label} value={typeof value === "number" ? value : def.min} min={def.min} max={def.max} step={def.step} onChange={onChange} />;
    case "images":
      return <ImagesInput label={def.label} hint={def.hint} value={Array.isArray(value) ? (value as string[]) : []} max={def.max} onChange={onChange} photos={photos} />;
    case "video":
      return <VideoInput label={def.label} hint={def.hint} value={typeof value === "string" ? value : ""} onChange={onChange} />;
    case "url":
      return <TextInput label={def.label} value={typeof value === "string" ? value : ""} max={500} placeholder={def.placeholder} onChange={onChange} />;
    case "qa":
      return <QaInput label={def.label} value={Array.isArray(value) ? (value as { q: string; a: string }[]) : []} max={def.max} words={def.words} onChange={onChange} />;
  }
}

/** The layouts of a section as a list, so longer names stay readable. */
function LayoutPicker({ value, options, onChange }: { value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-semibold text-wha-ink-2">
        Layout <span className="font-normal text-wha-muted">· {options.length} to choose from</span>
      </span>
      <div role="radiogroup" aria-label="Layout" className="grid grid-cols-2 gap-1.5">
        {options.map((o) => {
          const on = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(o.value)}
              className={`min-h-11 rounded-xl border-[1.5px] px-3 py-2 text-left text-[13px] leading-[17px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wha-blue ${
                on ? "border-wha-navy bg-wha-navy text-white" : "border-wha-line bg-white text-wha-navy hover:border-wha-navy"
              }`}>
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function SectionPanel({ section, onChange, photos }: { section: Section; onChange: (s: Section) => void; photos: string[] }) {
  const def = SECTIONS[section.type];
  const shown = def.fields.filter((f) => !def.onlyFor?.[f.key] || def.onlyFor[f.key].includes(section.variant));
  const setProp = (key: string, value: unknown) => onChange({ ...section, props: { ...section.props, [key]: value } });
  const setStyle = (patch: Partial<SectionStyle>) => onChange({ ...section, style: { ...section.style, ...patch } });

  return (
    <div className="flex flex-col gap-6">
      <p className="m-0 text-sm leading-6 text-wha-muted">{def.description}</p>

      <LayoutPicker value={section.variant} options={def.variants} onChange={(variant) => onChange({ ...section, variant })} />

      {applies("columns", section) || applies("flip", section) || applies("imageShape", section) ? (
        <div className="flex flex-col gap-4">
          {applies("columns", section) ? (
            <Chips
              label="Cards per row"
              value={section.style.columns}
              options={[
                { value: "", label: "Auto" },
                { value: "2", label: "2" },
                { value: "3", label: "3" },
                { value: "4", label: "4" },
              ]}
              onChange={(columns) => setStyle({ columns })}
            />
          ) : null}
          {applies("imageShape", section) ? (
            <Chips
              label="Picture shape"
              value={section.style.imageShape}
              options={[
                { value: "", label: "Auto" },
                { value: "landscape", label: "Wide" },
                { value: "square", label: "Square" },
                { value: "portrait", label: "Tall" },
              ]}
              onChange={(imageShape) => setStyle({ imageShape })}
            />
          ) : null}
          {applies("flip", section) ? <Toggle label="Swap the two sides" checked={section.style.flip} onChange={(flip) => setStyle({ flip })} /> : null}
        </div>
      ) : null}

      <div className="flex flex-col gap-4">
        {shown.map((f) => (
          <FieldControl key={f.key} def={f} value={section.props[f.key]} onChange={(v) => setProp(f.key, v)} photos={photos} />
        ))}
      </div>

      <fieldset className="m-0 flex flex-col gap-4 border-0 border-t border-[#EDF0F6] p-0 pt-4">
        <legend className="float-left mb-1 w-full p-0 font-display text-[15px] font-bold text-wha-navy">Section style</legend>
        <Chips
          label="Background"
          value={section.style.background}
          options={[
            { value: "page", label: "Page" },
            { value: "alt", label: "Panel" },
            { value: "accent", label: "Brand colour" },
            { value: "inverse", label: "Inverted" },
            { value: "gradient", label: "Gradient" },
          ]}
          onChange={(background) => setStyle({ background })}
        />
        <Chips
          label="Content width"
          value={section.style.width}
          options={[
            { value: "narrow", label: "Narrow" },
            { value: "normal", label: "Normal" },
            { value: "wide", label: "Wide" },
            { value: "full", label: "Edge to edge" },
          ]}
          onChange={(width) => setStyle({ width })}
        />
        <Chips
          label="Space above and below"
          value={section.style.padding}
          options={[
            { value: "compact", label: "Less" },
            { value: "normal", label: "Normal" },
            { value: "spacious", label: "More" },
          ]}
          onChange={(padding) => setStyle({ padding })}
        />
        <Chips
          label="Alignment"
          value={section.style.align}
          options={[
            { value: "left", label: "Left" },
            { value: "center", label: "Centre" },
          ]}
          onChange={(align) => setStyle({ align })}
        />
        <SelectInput
          label="Heading font"
          value={section.style.font}
          options={[{ value: "", label: "Same as the rest of the site" }, ...FONT_KEYS.map((k) => ({ value: k, label: FONTS[k].label, group: FONTS[k].group }))]}
          onChange={(font) => setStyle({ font: font as FontKey | "" })}
        />
        <Slider
          label="Heading size"
          value={section.style.titleScale}
          min={0.8}
          max={1.4}
          step={0.05}
          onChange={(titleScale) => setStyle({ titleScale })}
          format={(v) => `${Math.round(v * 100)}%`}
        />
      </fieldset>
    </div>
  );
}
