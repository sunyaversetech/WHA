"use client";
// Editing one section: its layout, its fields (built from lib/site/sections.ts)
// and its own styling.
import { SECTIONS, type FieldDef, type Section, type SectionStyle } from "@/lib/site/sections";
import { Chips, ImagesInput, QaInput, SelectInput, Slider, TextInput, Toggle, VideoInput } from "./fields";

function FieldControl({ def, value, onChange, photos }: { def: FieldDef; value: unknown; onChange: (v: unknown) => void; photos: string[] }) {
  switch (def.kind) {
    case "text":
      return <TextInput label={def.label} value={typeof value === "string" ? value : ""} max={def.max} placeholder={def.placeholder} onChange={onChange} />;
    case "textarea":
      return <TextInput multiline label={def.label} value={typeof value === "string" ? value : ""} max={def.max} placeholder={def.placeholder} onChange={onChange} />;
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
      return <QaInput label={def.label} value={Array.isArray(value) ? (value as { q: string; a: string }[]) : []} max={def.max} onChange={onChange} />;
  }
}

export default function SectionPanel({ section, onChange, photos }: { section: Section; onChange: (s: Section) => void; photos: string[] }) {
  const def = SECTIONS[section.type];
  const shown = def.fields.filter((f) => !def.onlyFor?.[f.key] || def.onlyFor[f.key].includes(section.variant));
  const setProp = (key: string, value: unknown) => onChange({ ...section, props: { ...section.props, [key]: value } });
  const setStyle = (patch: Partial<SectionStyle>) => onChange({ ...section, style: { ...section.style, ...patch } });

  return (
    <div className="flex flex-col gap-6">
      <p className="m-0 text-sm leading-6 text-wha-muted">{def.description}</p>

      <Chips label="Layout" value={section.variant} options={def.variants} onChange={(variant) => onChange({ ...section, variant })} />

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
          ]}
          onChange={(background) => setStyle({ background })}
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
