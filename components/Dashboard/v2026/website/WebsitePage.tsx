"use client";
// Website builder: the business's own website, edited in a side panel with a
// live preview. The preview is the real site (/site/:slug?preview=1) in a
// frame; the unsaved document is posted to it on every change (see
// components/Site/PreviewHost.tsx). Data: /api/mobile/v1/businesses/:id/site.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  Loader2,
  Maximize2,
  Monitor,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Redo2,
  Smartphone,
  Tablet,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { SiteDoc } from "@/lib/site/doc";
import { SECTIONS, SECTION_TYPES, newSection, newSectionId, type Section, type SectionType } from "@/lib/site/sections";
import { docFromTemplate } from "@/lib/site/templates";
import { PREVIEW_MESSAGES } from "@/components/Site/PreviewHost";
import { plain } from "@/components/Site/rich";
import { Btn, Notice, PageHeader, Tabs } from "../ui";
import { useBusinessDetail, usePublishSite, useSaveSite, useSite } from "../api";
import SectionPanel from "./SectionPanel";
import ThemePanel from "./ThemePanel";
import TemplatesPanel from "./TemplatesPanel";
import PublishPanel from "./PublishPanel";

type Tab = "edit" | "templates" | "publish";
type Device = "desktop" | "tablet" | "phone";
// The width each preview is drawn at. When there's less room than that it is
// scaled down, so "Desktop" shows the desktop layout on a small laptop too.
// Desktop grows past this when there's more room.
const DEVICE_WIDTH: Record<Device, number> = { desktop: 1280, tablet: 820, phone: 390 };
const DEVICES = [
  ["desktop", Monitor, "Desktop"],
  ["tablet", Tablet, "Tablet"],
  ["phone", Smartphone, "Phone"],
] as const;
const HISTORY_LIMIT = 60;

// On a phone the preview starts at phone size.
const PHONE = "(max-width: 639px)";
const watchPhone = (onChange: () => void) => {
  const mq = window.matchMedia(PHONE);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
};

const sectionTitle = (s: Section) => {
  const t = typeof s.props.title === "string" && s.props.title ? s.props.title : typeof s.props.headline === "string" ? s.props.headline : "";
  return plain(t).replace(/\{\{\s*(name|city|category)\s*\}\}/g, (_, k) => ({ name: "your name", city: "your city", category: "your trade" })[k as string] ?? k);
};

function DevicePicker({ value, onChange }: { value: Device; onChange: (d: Device) => void }) {
  return (
    <div role="radiogroup" aria-label="Preview size" className="flex gap-1">
      {DEVICES.map(([d, Icon, label]) => (
        <button
          key={d}
          type="button"
          role="radio"
          aria-checked={value === d}
          aria-label={label}
          title={label}
          onClick={() => onChange(d)}
          className={cn(
            "grid size-9 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wha-blue",
            value === d ? "bg-wha-navy text-white" : "text-wha-navy hover:bg-[#F1F4FA]",
          )}>
          <Icon size={16} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

/** The "Add a section" list opens at the end of a long list: bring it into view. */
const reveal = (el: HTMLElement | null) => {
  el?.focus({ preventScroll: true });
  el?.scrollIntoView({ block: "start" });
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
  const isPhone = useSyncExternalStore(watchPhone, () => window.matchMedia(PHONE).matches, () => false);
  const [chosenDevice, setDevice] = useState<Device | null>(null);
  const device = chosenDevice ?? (isPhone ? "phone" : "desktop");
  const [panelOpen, setPanelOpen] = useState(true);
  const [fullScreen, setFullScreen] = useState(false);
  const [room, setRoom] = useState({ width: 0, height: 0 }); // space for the preview, in pixels
  const [previewTemplate, setPreviewTemplate] = useState<string | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const scrollTo = useRef(false);
  const fullScreenButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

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

  /** In full screen the preview behaves like the site itself: no section outlines, and menu links work. */
  const postMode = useCallback(() => {
    frame.current?.contentWindow?.postMessage({ type: PREVIEW_MESSAGES.mode, viewing: fullScreen }, window.location.origin);
  }, [fullScreen]);
  useEffect(postMode, [postMode]);

  useEffect(() => {
    const t = window.setTimeout(postDraft, 120);
    return () => window.clearTimeout(t);
  }, [postDraft]);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      if (e.data?.type === PREVIEW_MESSAGES.ready) {
        postMode();
        postDraft();
      }
      if (e.data?.type === PREVIEW_MESSAGES.escape) setFullScreen(false);
      // A template being tried out isn't the page being edited, so its sections can't be opened.
      if (e.data?.type === PREVIEW_MESSAGES.select && typeof e.data.id === "string" && !fullScreen && !previewTemplate) {
        setPanelOpen(true);
        setTab("edit");
        setAdding(false);
        setSelected(e.data.id);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [postDraft, postMode, fullScreen, previewTemplate]);

  // Full screen covers the page with the same frame (it isn't reloaded), so
  // the scroll position, unsaved edits and undo history all carry on.
  useEffect(() => {
    if (!fullScreen) return;
    const root = document.documentElement;
    const opener = fullScreenButton.current;
    const overflow = root.style.overflow;
    root.style.overflow = "hidden";
    closeButton.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFullScreen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      root.style.overflow = overflow;
      opener?.focus();
    };
  }, [fullScreen]);

  // Measure the space the preview has, to scale it to fit.
  const measure = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setRoom({ width: entry.contentRect.width, height: entry.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const frameWidth = device === "desktop" ? Math.max(DEVICE_WIDTH.desktop, room.width) : DEVICE_WIDTH[device];
  const scale = room.width ? Math.min(1, room.width / frameWidth) : 1;

  // Each view of the panel starts at its top. The panel's own scrolling resets
  // because it is keyed by view; on small screens the page is what scrolls.
  const panelView = tab === "edit" ? selected ?? "list" : tab;
  const panel = useRef<HTMLDivElement>(null);
  const shownView = useRef(panelView);
  useEffect(() => {
    if (shownView.current === panelView) return;
    shownView.current = panelView;
    if (window.matchMedia("(max-width: 1023px)").matches) panel.current?.scrollIntoView({ block: "start" });
  }, [panelView]);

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
      {/* On phones the buttons take their own row: there is no room for them beside the title. */}
      <div className="max-sm:[&>div>div:first-child]:basis-full">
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
      </div>

      {site.isError ? <Notice tone="red">{(site.error as Error).message}</Notice> : null}

      {/* On large screens the editor is exactly as tall as the window has room for, and the panel scrolls inside it. */}
      <div
        className={cn(
          "grid gap-x-4 gap-y-3 lg:h-[calc(100dvh-182px)] lg:min-h-[460px] lg:grid-rows-[auto_minmax(0,1fr)] lg:gap-y-2",
          panelOpen && "lg:grid-cols-[340px_minmax(0,1fr)] xl:grid-cols-[380px_minmax(0,1fr)]",
        )}>
        {/* ---- preview toolbar: first, so the panel can always be brought back */}
        <div className={cn("flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2", panelOpen && "lg:col-start-2")}>
          <Btn
            variant={panelOpen ? "ghost" : "primary"}
            size="sm"
            aria-expanded={panelOpen}
            aria-controls="website-editor-panel"
            onClick={() => setPanelOpen((o) => !o)}>
            {panelOpen ? <PanelLeftClose size={15} aria-hidden="true" /> : <PanelLeftOpen size={15} aria-hidden="true" />}
            {panelOpen ? "Hide editor" : "Show editor"}
          </Btn>
          <span className="hidden min-w-0 flex-1 truncate text-[13px] text-wha-muted xl:block">
            {previewTemplate ? "Previewing a template with your details" : "Live preview. Click a section to edit it."}
          </span>
          <div className="ml-auto flex items-center gap-2">
            <DevicePicker value={device} onChange={setDevice} />
            <Btn ref={fullScreenButton} variant="ghost" size="sm" onClick={() => setFullScreen(true)} disabled={!previewUrl}>
              <Maximize2 size={14} aria-hidden="true" /> Full screen
            </Btn>
          </div>
        </div>

        {/* ---- side panel: the tabs stay put, everything below them scrolls */}
        <div
          ref={panel}
          id="website-editor-panel"
          className={cn(
            "flex scroll-mt-[72px] min-w-0 flex-col rounded-2xl border border-[#E8EDF5] bg-white lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:min-h-0 lg:overflow-hidden",
            !panelOpen && "hidden",
          )}>
          <div className="sticky top-[60px] z-20 shrink-0 rounded-t-2xl border-b border-[#EDF0F6] bg-white px-3 pb-2 pt-3 max-[400px]:[&_[role=tab]]:pl-2.5 sm:px-4 lg:static">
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
          </div>

          <div key={panelView} className="p-4 [scrollbar-color:#CBD5E1_transparent] [scrollbar-width:thin] lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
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
                  <div ref={reveal} tabIndex={-1} role="group" aria-label="Add a section" className="flex scroll-mt-32 flex-col gap-2 rounded-xl border border-wha-line p-2 outline-none lg:scroll-mt-2">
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
                ) : null}
              </div>
            )}
          </div>

          {/* Below the scrolling list, so it is always in reach. */}
          {doc && view && tab === "edit" && !current && selected !== "theme" && !adding ? (
            <div className="shrink-0 px-4 pb-4 lg:border-t lg:border-[#EDF0F6] lg:py-3">
              <Btn variant="outline" className="w-full" onClick={() => setAdding(true)} disabled={sections.length >= 24}>
                <Plus size={16} aria-hidden="true" /> Add a section
              </Btn>
            </div>
          ) : null}
        </div>

        {/* ---- live preview. Full screen restyles this box and leaves the frame where it is, so it never reloads. */}
        <div
          {...(fullScreen ? { role: "dialog", "aria-modal": true, "aria-label": "Full screen preview" } : {})}
          className={cn("flex min-w-0 flex-col", fullScreen ? "fixed inset-0 z-[80] bg-[#E9EDF4]" : "h-[75vh] lg:h-auto lg:min-h-0")}>
          {/* Tabbing past either end stays inside the full screen view. */}
          {fullScreen ? <span tabIndex={0} onFocus={() => frame.current?.focus()} /> : null}
          {fullScreen ? (
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#E8EDF5] bg-white px-3 py-2 sm:px-5">
              <span className="hidden min-w-0 flex-1 truncate text-sm font-semibold text-wha-navy sm:block">
                {previewTemplate ? "Template preview" : dirty ? "Preview with your unsaved changes" : "Website preview"}
              </span>
              <DevicePicker value={device} onChange={setDevice} />
              <div className="flex justify-end sm:flex-1">
                <Btn ref={closeButton} variant="primary" onClick={() => setFullScreen(false)} aria-label="Close full screen">
                  <X size={16} aria-hidden="true" /> Close
                </Btn>
              </div>
            </div>
          ) : null}
          <div className={cn("min-h-0 flex-1", !fullScreen && "overflow-hidden rounded-2xl border border-[#E8EDF5] bg-[#E9EDF4] lg:p-3")}>
            <div ref={measure} className="flex h-full justify-center overflow-hidden">
              {previewUrl ? (
                <div className={cn("h-full shrink-0 overflow-hidden bg-white", !fullScreen && "shadow-sm lg:rounded-xl")} style={{ width: frameWidth * scale }}>
                  <iframe
                    ref={frame}
                    key={previewUrl}
                    src={previewUrl}
                    title="Website preview"
                    className="block origin-top-left border-0"
                    style={{ width: frameWidth, height: room.height / scale, transform: scale < 1 ? `scale(${scale})` : undefined }}
                  />
                </div>
              ) : (
                <div className="grid w-full place-items-center">
                  <Loader2 className="animate-spin text-wha-muted" aria-label="Loading preview" />
                </div>
              )}
            </div>
          </div>
          {fullScreen ? <span tabIndex={0} onFocus={() => closeButton.current?.focus()} /> : null}
        </div>
      </div>
    </div>
  );
}
