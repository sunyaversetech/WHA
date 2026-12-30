"use client";
// Website builder: the business's own website, edited in a side panel with a
// live preview. The preview is the real site (/site/:slug?preview=1) in a
// frame; the unsaved document is posted to it on every change (see
// components/Site/PreviewHost.tsx). Data: /api/mobile/v1/businesses/:id/site.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  Laptop,
  Loader2,
  Monitor,
  Palette,
  Plus,
  Redo2,
  Smartphone,
  Trash2,
  Undo2,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { SiteDoc } from "@/lib/site/doc";
import { SECTIONS, SECTION_TYPES, newSection, newSectionId, type Section, type SectionType } from "@/lib/site/sections";
import { docFromTemplate } from "@/lib/site/templates";
import { PREVIEW_MESSAGES } from "@/components/Site/PreviewHost";
import { Btn, Notice, PageHeader, Tabs } from "../ui";
import { useBusinessDetail, usePublishSite, useSaveSite, useSite } from "../api";
import SectionPanel from "./SectionPanel";
import ThemePanel from "./ThemePanel";
import TemplatesPanel from "./TemplatesPanel";
import PublishPanel from "./PublishPanel";

type Tab = "edit" | "templates" | "publish";
type Device = "desktop" | "tablet" | "phone";
const DEVICE_WIDTH: Record<Device, string> = { desktop: "100%", tablet: "820px", phone: "390px" };
const HISTORY_LIMIT = 60;

const sectionTitle = (s: Section) => {
  const t = typeof s.props.title === "string" && s.props.title ? s.props.title : typeof s.props.headline === "string" ? s.props.headline : "";
  return t.replace(/\{\{\s*(name|city|category)\s*\}\}/g, (_, k) => ({ name: "your name", city: "your city", category: "your trade" })[k as string] ?? k);
};

export default function WebsitePage() {
  const { data: biz } = useBusinessDetail();
  const site = useSite();
  const save = useSaveSite();
  const publish = usePublishSite();
  const view = site.data;

  // The document being edited: the saved draft until the first change.
  const [edited, setEdited] = useState<SiteDoc | null>(null);
  const [savedJson, setSavedJson] = useState<string | null>(null);
  const doc = edited ?? view?.draft ?? null;
  const saved = savedJson ?? (view ? JSON.stringify(view.draft) : "");
  const [past, setPast] = useState<SiteDoc[]>([]);
  const [future, setFuture] = useState<SiteDoc[]>([]);
  const [tab, setTab] = useState<Tab>("edit");
  const [selected, setSelected] = useState<string | null>(null); // a section id, "theme", or null (the list)
  const [adding, setAdding] = useState(false);
  const [device, setDevice] = useState<Device>("desktop");
  const [previewTemplate, setPreviewTemplate] = useState<string | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const scrollTo = useRef(false);

  const dirty = doc !== null && JSON.stringify(doc) !== saved;

  /** Every edit goes through here so it can be undone. */
  const change = useCallback(
    (next: SiteDoc) => {
      if (doc) setPast((p) => [...p.slice(-HISTORY_LIMIT + 1), doc]);
      setEdited(next);
      setFuture([]);
    },
    [doc],
  );

  const undo = useCallback(() => {
    setPast((p) => {
      if (!p.length || !doc) return p;
      setFuture((f) => [doc, ...f].slice(0, HISTORY_LIMIT));
      setEdited(p[p.length - 1]);
      return p.slice(0, -1);
    });
  }, [doc]);

  const redo = useCallback(() => {
    setFuture((f) => {
      if (!f.length || !doc) return f;
      setPast((p) => [...p, doc].slice(-HISTORY_LIMIT));
      setEdited(f[0]);
      return f.slice(1);
    });
  }, [doc]);

  // Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z, except while typing in a field (the field undoes its own text).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  // Unsaved work: ask before leaving the page.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  // ---- the live preview
  const previewUrl = useMemo(() => {
    if (!view) return null;
    const q = new URLSearchParams({ preview: "1" });
    if (previewTemplate) q.set("template", previewTemplate);
    return `/site/${encodeURIComponent(view.slug)}?${q}`;
  }, [view, previewTemplate]);

  const postDraft = useCallback(() => {
    const win = frame.current?.contentWindow;
    if (!win || !doc || previewTemplate) return;
    const sectionId = selected && selected !== "theme" ? selected : null;
    win.postMessage({ type: PREVIEW_MESSAGES.draft, doc, selected: sectionId, scroll: scrollTo.current }, window.location.origin);
    scrollTo.current = false;
  }, [doc, selected, previewTemplate]);

  useEffect(() => {
    const t = window.setTimeout(postDraft, 120);
    return () => window.clearTimeout(t);
  }, [postDraft]);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      if (e.data?.type === PREVIEW_MESSAGES.ready) postDraft();
      if (e.data?.type === PREVIEW_MESSAGES.select && typeof e.data.id === "string") {
        setTab("edit");
        setAdding(false);
        setSelected(e.data.id);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [postDraft]);

  // ---- section list actions
  const sections = doc?.sections ?? [];
  const setSections = (next: Section[]) => doc && change({ ...doc, sections: next });
  const move = (from: number, to: number) => {
    if (to < 0 || to >= sections.length || from === to) return;
    const next = [...sections];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    setSections(next);
  };
  const open = (id: string) => {
    scrollTo.current = true;
    setSelected(id);
  };
  const addSection = (type: SectionType) => {
    const s = newSection(type);
    const at = selected ? sections.findIndex((x) => x.id === selected) : -1;
    const next = [...sections];
    next.splice(at >= 0 ? at + 1 : next.length, 0, s);
    setSections(next);
    setAdding(false);
    open(s.id);
  };
  const duplicate = (i: number) => {
    const copy: Section = { ...structuredClone(sections[i]), id: newSectionId(sections[i].type) };
    const next = [...sections];
    next.splice(i + 1, 0, copy);
    setSections(next);
    open(copy.id);
  };

  // ---- saving and publishing
  const doSave = async (): Promise<boolean> => {
    if (!doc) return false;
    try {
      const v = await save.mutateAsync(doc);
      setEdited(v.draft);
      setSavedJson(JSON.stringify(v.draft));
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    }
  };
  const doPublish = async (published: boolean) => {
    if (published && dirty && !(await doSave())) return;
    publish.mutate(published, {
      onSuccess: () => toast.success(published ? "Your website is online" : "Your website is offline"),
      onError: (e: Error) => toast.error(e.message),
    });
  };

  const staff = biz ? biz.role !== "owner" && biz.role !== "admin" : false;
  if (staff) {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader title="Website" sub="Your business's own website" />
        <Notice tone="amber">The website is edited by owners and admins of this business.</Notice>
      </div>
    );
  }

  const current = selected && selected !== "theme" ? sections.find((s) => s.id === selected) ?? null : null;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Website"
        sub="Your own website, with online booking built in. Change anything, then publish."
        actions={
          <>
            <Btn variant="ghost" size="sm" onClick={undo} disabled={!past.length} aria-label="Undo">
              <Undo2 size={15} aria-hidden="true" />
            </Btn>
            <Btn variant="ghost" size="sm" onClick={redo} disabled={!future.length} aria-label="Redo">
              <Redo2 size={15} aria-hidden="true" />
            </Btn>
            <Btn variant="outline" onClick={() => void doSave()} disabled={!dirty || save.isPending}>
              {save.isPending ? "Saving…" : dirty ? "Save" : "Saved"}
            </Btn>
            <Btn variant="primary" onClick={() => void doPublish(true)} disabled={!view?.live || publish.isPending || save.isPending}>
              {publish.isPending ? "Publishing…" : view?.published ? "Publish changes" : "Publish"}
            </Btn>
          </>
        }
      />

      {site.isError ? <Notice tone="red">{(site.error as Error).message}</Notice> : null}

      <div className="grid min-h-[70vh] gap-4 lg:grid-cols-[380px_minmax(0,1fr)]">
        {/* ---- side panel */}
        <div className="flex min-w-0 flex-col gap-4 rounded-2xl border border-[#E8EDF5] bg-white p-4 lg:max-h-[calc(100vh-180px)] lg:overflow-y-auto">
          <Tabs<Tab>
            label="Website editor"
            value={tab}
            onSelect={(t) => {
              setTab(t);
              if (t !== "templates") setPreviewTemplate(null);
            }}
            items={[
              { value: "edit", label: "Edit" },
              { value: "templates", label: "Templates" },
              { value: "publish", label: "Publish & domain" },
            ]}
          />

          {!doc || !view ? (
            <div className="flex flex-col gap-2">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-xl bg-[#F1F4FA]" />
              ))}
            </div>
          ) : tab === "templates" ? (
            <TemplatesPanel
              family={view.family}
              current={doc.template}
              previewing={previewTemplate}
              onPreview={setPreviewTemplate}
              onUse={(id) => {
                const next = docFromTemplate(id);
                if (!next) return;
                change(next);
                setPreviewTemplate(null);
                setSelected(null);
                setTab("edit");
                toast.success("Template applied. Save to keep it.");
              }}
            />
          ) : tab === "publish" ? (
            <PublishPanel view={view} dirty={dirty} publishing={publish.isPending || save.isPending} onPublish={() => void doPublish(true)} onUnpublish={() => void doPublish(false)} />
          ) : selected === "theme" ? (
            <div className="flex flex-col gap-4">
              <button type="button" onClick={() => setSelected(null)} className="inline-flex items-center gap-1.5 self-start text-[13px] font-semibold text-wha-navy">
                <ArrowLeft size={15} aria-hidden="true" /> All sections
              </button>
              <h2 className="m-0 font-display text-lg font-bold text-wha-navy">Site style</h2>
              <ThemePanel doc={doc} onChange={change} />
            </div>
          ) : current ? (
            <div className="flex flex-col gap-4">
              <button type="button" onClick={() => setSelected(null)} className="inline-flex items-center gap-1.5 self-start text-[13px] font-semibold text-wha-navy">
                <ArrowLeft size={15} aria-hidden="true" /> All sections
              </button>
              <h2 className="m-0 font-display text-lg font-bold text-wha-navy">{SECTIONS[current.type].label}</h2>
              <SectionPanel
                section={current}
                photos={view.photos}
                onChange={(s) => setSections(sections.map((x) => (x.id === s.id ? s : x)))}
              />
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={() => setSelected("theme")}
                className="flex items-center gap-3 rounded-xl border-[1.5px] border-wha-line px-3 py-3 text-left hover:border-wha-navy focus-visible:outline-2 focus-visible:outline-wha-blue">
                <Palette size={18} className="text-wha-navy" aria-hidden="true" />
                <span className="flex flex-col">
                  <span className="text-sm font-semibold text-wha-navy">Site style</span>
                  <span className="text-xs text-wha-muted">Colours, fonts, sizes, header and footer</span>
                </span>
              </button>

              <div className="flex items-center justify-between">
                <h2 className="m-0 font-display text-[15px] font-bold text-wha-navy">Sections</h2>
                <span className="text-xs text-wha-muted">Drag to reorder</span>
              </div>
              <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
                {sections.map((s, i) => (
                  <li
                    key={s.id}
                    draggable
                    onDragStart={(e) => {
                      setDragging(i);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragging !== null) move(dragging, i);
                      setDragging(null);
                    }}
                    onDragEnd={() => setDragging(null)}
                    className={cn(
                      "group flex items-center gap-1 rounded-xl border border-[#E8EDF5] bg-white pr-1",
                      dragging === i && "opacity-50",
                      s.hidden && "bg-[#F7F9FE]",
                    )}>
                    <span className="grid h-11 w-7 cursor-grab place-items-center text-wha-muted" aria-hidden="true">
                      <GripVertical size={15} />
                    </span>
                    <button type="button" onClick={() => open(s.id)} className="flex min-w-0 flex-1 flex-col py-2 text-left focus-visible:outline-2 focus-visible:outline-wha-blue">
                      <span className={cn("text-sm font-semibold", s.hidden ? "text-wha-muted line-through" : "text-wha-navy")}>{SECTIONS[s.type].label}</span>
                      <span className="truncate text-xs text-wha-muted">
                        {SECTIONS[s.type].variants.find((v) => v.value === s.variant)?.label}
                        {sectionTitle(s) ? ` · ${sectionTitle(s)}` : ""}
                      </span>
                    </button>
                    <span className="flex items-center opacity-100 lg:opacity-60 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100">
                      <button type="button" aria-label={`Move ${SECTIONS[s.type].label} up`} disabled={i === 0} onClick={() => move(i, i - 1)} className="grid size-8 place-items-center rounded-full text-wha-navy hover:bg-[#F1F4FA] disabled:opacity-30">
                        <ArrowUp size={14} aria-hidden="true" />
                      </button>
                      <button type="button" aria-label={`Move ${SECTIONS[s.type].label} down`} disabled={i === sections.length - 1} onClick={() => move(i, i + 1)} className="grid size-8 place-items-center rounded-full text-wha-navy hover:bg-[#F1F4FA] disabled:opacity-30">
                        <ArrowDown size={14} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={s.hidden ? `Show ${SECTIONS[s.type].label}` : `Hide ${SECTIONS[s.type].label}`}
                        aria-pressed={!!s.hidden}
                        onClick={() => setSections(sections.map((x) => (x.id === s.id ? { ...x, hidden: !x.hidden || undefined } : x)))}
                        className="grid size-8 place-items-center rounded-full text-wha-navy hover:bg-[#F1F4FA]">
                        {s.hidden ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
                      </button>
                      <button type="button" aria-label={`Duplicate ${SECTIONS[s.type].label}`} onClick={() => duplicate(i)} className="grid size-8 place-items-center rounded-full text-wha-navy hover:bg-[#F1F4FA]">
                        <Copy size={14} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${SECTIONS[s.type].label}`}
                        onClick={() => {
                          setSections(sections.filter((x) => x.id !== s.id));
                          toast(`${SECTIONS[s.type].label} removed`, { action: { label: "Undo", onClick: undo } });
                        }}
                        className="grid size-8 place-items-center rounded-full text-[#B42318] hover:bg-[#FDECEC]">
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </span>
                  </li>
                ))}
              </ol>

              {adding ? (
                <div className="flex flex-col gap-2 rounded-xl border border-wha-line p-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[13px] font-semibold text-wha-ink-2">Add a section</span>
                    <button type="button" onClick={() => setAdding(false)} className="text-[13px] font-semibold text-wha-navy">
                      Cancel
                    </button>
                  </div>
                  <ul className="m-0 flex list-none flex-col gap-1 p-0">
                    {SECTION_TYPES.map((type) => (
                      <li key={type}>
                        <button type="button" onClick={() => addSection(type)} className="flex w-full flex-col rounded-lg px-2 py-2 text-left hover:bg-[#F1F4FA] focus-visible:outline-2 focus-visible:outline-wha-blue">
                          <span className="text-sm font-semibold text-wha-navy">{SECTIONS[type].label}</span>
                          <span className="text-xs leading-[18px] text-wha-muted">{SECTIONS[type].description}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <Btn variant="outline" onClick={() => setAdding(true)} disabled={sections.length >= 24}>
                  <Plus size={16} aria-hidden="true" /> Add a section
                </Btn>
              )}
            </div>
          )}
        </div>

        {/* ---- live preview */}
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[13px] text-wha-muted">
              {previewTemplate ? "Previewing a template with your details" : "Live preview. Click a section to edit it."}
            </span>
            <div role="radiogroup" aria-label="Preview size" className="flex gap-1">
              {(
                [
                  ["desktop", Monitor, "Desktop"],
                  ["tablet", Laptop, "Tablet"],
                  ["phone", Smartphone, "Phone"],
                ] as const
              ).map(([d, Icon, label]) => (
                <button
                  key={d}
                  type="button"
                  role="radio"
                  aria-checked={device === d}
                  aria-label={label}
                  onClick={() => setDevice(d)}
                  className={cn("grid size-9 place-items-center rounded-full", device === d ? "bg-wha-navy text-white" : "text-wha-navy hover:bg-[#F1F4FA]")}>
                  <Icon size={16} aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
          <div className="flex min-h-[70vh] flex-1 justify-center overflow-hidden rounded-2xl border border-[#E8EDF5] bg-[#E9EDF4] p-0 lg:p-3">
            {previewUrl ? (
              <iframe
                ref={frame}
                key={previewUrl}
                src={previewUrl}
                title="Website preview"
                style={{ width: DEVICE_WIDTH[device] }}
                className="h-[calc(100vh-220px)] min-h-[560px] max-w-full rounded-none border-0 bg-white shadow-sm transition-[width] duration-300 lg:rounded-xl"
              />
            ) : (
              <div className="grid w-full place-items-center">
                <Loader2 className="animate-spin text-wha-muted" aria-label="Loading preview" />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

