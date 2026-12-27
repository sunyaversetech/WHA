"use client";

// Create or change a What's On collection (/api/super-admin/feed/collections):
// either a rule worked out near each viewer, or a hand-picked list.

import { useState } from "react";
import { toast } from "sonner";
import { X } from "lucide-react";
import { DeleteConfirmDialog } from "@/components/ui/DynamicDeleteButton";
import { FEED_CATEGORIES } from "@/server/lib/feedCategories";
import { useCollectionMutations } from "../console/api";
import { Drawer } from "../console/Drawer";
import type { CollectionSort, FeedCollection, PlacementKind } from "../console/types";
import { Avatar, Btn, ChoiceChips, Field, KV, NeedsBackend, Pill, SectionLabel, focusRing, inputCls } from "../console/ui";
import ItemPicker, { type PickedItem, useItemTitles } from "./ItemPicker";
import { citiesLabel, parseCities } from "./shared";
import { cn } from "@/lib/utils";

export const SORT_LABEL: Record<CollectionSort, string> = {
  soon: "Happening soonest",
  rating: "Highest rated",
  near: "Nearest",
  new: "Newest",
  popular: "Most popular",
};

const CATEGORY_LABEL = new Map<string, string>(FEED_CATEGORIES.map((c) => [c.key, c.label]));

export function howChosen(c: FeedCollection): string {
  if (c.kind === "manual") return `Hand-picked · ${c.items.length} item${c.items.length === 1 ? "" : "s"}`;
  const r = c.rule ?? {};
  const bits = [
    `Automatic: ${SORT_LABEL[r.sort ?? "soon"].toLowerCase()}`,
    r.kinds?.length === 1 ? (r.kinds[0] === "event" ? "events" : "businesses") : null,
    r.free_only ? "free only" : null,
    r.in_app_only ? "bookable in the app" : null,
    r.categories?.length ? r.categories.map((k) => CATEGORY_LABEL.get(k) ?? k).join(", ") : null,
  ];
  return bits.filter(Boolean).join(" · ");
}

const slugify = (v: string) =>
  v
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

function CheckChips({
  label,
  options,
  values,
  onChange,
}: {
  label: string;
  options: { value: string; label: string }[];
  values: string[];
  onChange: (v: string[]) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[13px] font-semibold text-wha-ink-2">{label}</span>
      <div role="group" aria-label={label} className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = values.includes(o.value);
          return (
            <button
              key={o.value}
              type="button"
              role="checkbox"
              aria-checked={on}
              onClick={() => onChange(on ? values.filter((v) => v !== o.value) : [...values, o.value])}
              className={cn(
                "h-[34px] rounded-full border-[1.5px] px-3 text-[13px] font-semibold transition-colors",
                on ? "border-wha-navy bg-wha-navy text-white" : "border-wha-line bg-white text-wha-navy hover:border-wha-line-2",
                focusRing,
              )}>
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2.5 text-sm text-wha-navy">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-[18px] w-[18px] rounded accent-wha-navy"
      />
      {label}
    </label>
  );
}

export default function CollectionDrawer({
  collection,
  nextPosition,
  onClose,
}: {
  /** null: create a new collection. */
  collection: FeedCollection | null;
  nextPosition: number;
  onClose: () => void;
}) {
  const { create, update, remove } = useCollectionMutations();
  const titles = useItemTitles();
  const isNew = !collection;
  const c = collection;

  const [editing, setEditing] = useState(isNew);
  const [title, setTitle] = useState(c?.title ?? "");
  const [key, setKey] = useState(c?.key ?? "");
  const [keyTouched, setKeyTouched] = useState(!!c);
  const [subtitle, setSubtitle] = useState(c?.subtitle ?? "");
  const [kind, setKind] = useState<"rule" | "manual">(c?.kind ?? "rule");
  const [sort, setSort] = useState<CollectionSort>(c?.rule?.sort ?? "soon");
  const [kinds, setKinds] = useState<string[]>(c?.rule?.kinds ?? ["event", "service"]);
  const [cats, setCats] = useState<string[]>(c?.rule?.categories ?? []);
  const [freeOnly, setFreeOnly] = useState(!!c?.rule?.free_only);
  const [inApp, setInApp] = useState(!!c?.rule?.in_app_only);
  const [limit, setLimit] = useState(String(c?.limit ?? 20));
  const [ranked, setRanked] = useState(!!c?.ranked);
  const [cities, setCities] = useState((c?.cities ?? []).join(", "));
  const [adding, setAdding] = useState<PickedItem | null>(null);

  const effectiveKey = keyTouched ? key : slugify(title);
  const limitNum = Number(limit);
  const valid =
    !!title.trim() &&
    title.length <= 60 &&
    /^[a-z0-9-]{2,40}$/.test(effectiveKey) &&
    Number.isInteger(limitNum) &&
    limitNum >= 1 &&
    limitNum <= 50 &&
    (kind === "manual" || kinds.length > 0);

  const body = () => ({
    key: effectiveKey,
    title: title.trim(),
    subtitle: subtitle.trim(),
    kind,
    ...(kind === "rule"
      ? {
          rule: {
            sort,
            kinds: kinds as PlacementKind[],
            ...(cats.length ? { categories: cats } : {}),
            free_only: freeOnly,
            in_app_only: inApp,
          },
        }
      : {}),
    limit: limitNum,
    ranked,
    cities: parseCities(cities),
  });

  const save = () => {
    if (isNew) {
      create.mutate(
        { ...body(), active: false, position: nextPosition },
        {
          onSuccess: () => {
            toast.success("Collection saved as a draft. Publish it when it’s ready.");
            onClose();
          },
          onError: (e) => toast.error(e.message),
        },
      );
    } else {
      update.mutate(
        { id: c!.id, ...body() },
        {
          onSuccess: () => {
            toast.success("Collection saved");
            setEditing(false);
          },
          onError: (e) => toast.error(e.message),
        },
      );
    }
  };

  const setItems = (items: FeedCollection["items"], msg: string) =>
    c &&
    update.mutate(
      { id: c.id, items: items.map((i) => ({ kind: i.kind, id: i.id, note: i.note })) },
      {
        onSuccess: () => {
          toast.success(msg);
          setAdding(null);
        },
        onError: (e) => toast.error(e.message),
      },
    );

  const form = (
    <div className="flex flex-col gap-4 rounded-[14px] border border-wha-line bg-[#F7F9FE] p-4">
      <Field label="Name" hint={`${title.length}/60 · e.g. “Free things to do”`}>
        <input value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} className={inputCls} />
      </Field>
      <Field label="Key" hint="2–40 lower-case letters, digits or dashes. The app uses it to find the collection.">
        <input
          value={effectiveKey}
          onChange={(e) => {
            setKeyTouched(true);
            setKey(e.target.value);
          }}
          className={cn(inputCls, "font-label")}
        />
      </Field>
      <Field label="Subtitle (optional)" hint={`${subtitle.length}/120`}>
        <input value={subtitle} maxLength={120} onChange={(e) => setSubtitle(e.target.value)} className={inputCls} />
      </Field>
      <ChoiceChips
        label="How items are chosen"
        options={[
          { value: "rule", label: "Automatic" },
          { value: "manual", label: "Hand-picked" },
        ]}
        value={kind}
        onChange={setKind}
      />
      {kind === "rule" ? (
        <>
          <ChoiceChips
            label="Order"
            options={(Object.keys(SORT_LABEL) as CollectionSort[]).map((v) => ({ value: v, label: SORT_LABEL[v] }))}
            value={sort}
            onChange={setSort}
          />
          <CheckChips
            label="Include"
            options={[
              { value: "event", label: "Events" },
              { value: "service", label: "Businesses" },
            ]}
            values={kinds}
            onChange={setKinds}
          />
          <CheckChips
            label="Categories (none = all)"
            options={FEED_CATEGORIES.map((x) => ({ value: x.key, label: x.label }))}
            values={cats}
            onChange={setCats}
          />
          <div className="flex flex-col gap-2">
            <Toggle label="Free only" checked={freeOnly} onChange={setFreeOnly} />
            <Toggle label="Only things you can book or buy in the app" checked={inApp} onChange={setInApp} />
          </div>
        </>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Size" hint="1 to 50 items">
          <input
            type="number"
            min={1}
            max={50}
            value={limit}
            onChange={(e) => setLimit(e.target.value)}
            className={inputCls}
          />
        </Field>
        <div className="flex items-end pb-3">
          <Toggle label="Show as a numbered top list" checked={ranked} onChange={setRanked} />
        </div>
      </div>
      <Field label="Cities" hint="Comma separated. Leave empty to show it in every city.">
        <input value={cities} onChange={(e) => setCities(e.target.value)} className={inputCls} placeholder="Canberra, Sydney" />
      </Field>
      {!isNew && c?.kind === "manual" && kind === "rule" ? (
        <span className="text-xs font-semibold text-[#8A5200]">Switching to automatic drops the hand-picked items.</span>
      ) : null}
    </div>
  );

  if (isNew) {
    return (
      <Drawer
        open
        onClose={onClose}
        title="New collection"
        badge={<Pill tone="grey">Draft</Pill>}
        avatar={<Avatar name="+" size={52} />}
        subtitle={<span>A themed row on What’s On, like “Top 10 places to eat”</span>}
        footer={
          <>
            <Btn onClick={onClose}>Cancel</Btn>
            <Btn variant="primary" onClick={save} disabled={!valid} loading={create.isPending}>
              Create draft
            </Btn>
          </>
        }>
        {form}
        <span className="text-xs text-wha-muted">It saves as a draft. Add items, then publish it.</span>
      </Drawer>
    );
  }

  const col = c!;
  return (
    <Drawer
      open
      onClose={onClose}
      title={col.title}
      badge={col.active ? <Pill tone="green">Live</Pill> : <Pill tone="grey">Draft</Pill>}
      avatar={<Avatar name="C O" size={52} />}
      subtitle={
        <>
          <span>{howChosen(col)}</span>
          <span>
            Shows as a row on What’s On · {citiesLabel(col.cities)}
          </span>
        </>
      }
      footer={
        editing ? (
          <>
            <Btn onClick={() => setEditing(false)}>Cancel</Btn>
            <Btn variant="primary" onClick={save} disabled={!valid} loading={update.isPending}>
              Save
            </Btn>
          </>
        ) : (
          <>
            <DeleteConfirmDialog
              text={col.title}
              isPending={remove.isPending}
              onConfirm={() =>
                remove.mutate(col.id, {
                  onSuccess: () => {
                    toast.success("Collection deleted");
                    onClose();
                  },
                  onError: (e) => toast.error(e.message),
                })
              }
              header={<Btn>Delete</Btn>}
            />
            <Btn
              onClick={() =>
                update.mutate(
                  { id: col.id, active: !col.active },
                  {
                    onSuccess: () =>
                      toast.success(col.active ? "Unpublished. It no longer shows on What’s On." : "Published. It now shows on What’s On."),
                    onError: (e) => toast.error(e.message),
                  },
                )
              }
              loading={update.isPending}>
              {col.active ? "Unpublish" : "Publish"}
            </Btn>
            <Btn variant="primary" onClick={onClose}>
              Done
            </Btn>
          </>
        )
      }>
      {editing ? (
        form
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <SectionLabel>Collection</SectionLabel>
            <KV k="Key">
              <span className="font-label">{col.key}</span>
            </KV>
            <KV k="Subtitle">{col.subtitle || "—"}</KV>
            <KV k="How items are chosen">{howChosen(col)}</KV>
            <KV k="Size">
              Up to {col.limit} items{col.ranked ? " · numbered top list" : ""}
            </KV>
            <KV k="Cities">{citiesLabel(col.cities)}</KV>
          </div>

          {col.kind === "manual" ? (
            <div className="flex flex-col gap-2">
              <SectionLabel>Items</SectionLabel>
              {col.items.length === 0 ? <span className="text-sm text-wha-muted">No items yet.</span> : null}
              {col.items.map((it, i) => (
                <div key={`${it.kind}:${it.id}`} className="flex items-center gap-3 rounded-xl border border-[#EDF0F6] px-3 py-2.5">
                  <span className="w-6 font-display font-bold text-wha-muted">{i + 1}.</span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-semibold">
                      {titles.get(`${it.kind}:${it.id}`) ?? "Unknown item"}
                    </span>
                    <span className="text-xs text-wha-muted">
                      {it.kind === "event" ? "Event" : "Business"}
                      {it.note ? ` · ${it.note}` : ""}
                    </span>
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${titles.get(`${it.kind}:${it.id}`) ?? "item"}`}
                    disabled={update.isPending}
                    onClick={() => setItems(col.items.filter((_, j) => j !== i), "Item removed")}
                    className={cn(
                      "flex h-8 w-8 items-center justify-center rounded-full bg-[#F2F5FA] text-wha-navy hover:bg-wha-ice disabled:opacity-50",
                      focusRing,
                    )}>
                    <X aria-hidden="true" size={15} />
                  </button>
                </div>
              ))}
              {col.items.length < 50 ? (
                <div className="flex flex-col gap-3 rounded-[14px] border border-wha-line bg-[#F7F9FE] p-4">
                  <span className="text-sm font-bold">Add an item</span>
                  <ItemPicker
                    value={adding}
                    onChange={setAdding}
                    exclude={col.items.map((i) => `${i.kind}:${i.id}`)}
                  />
                  <div>
                    <Btn
                      variant="primary"
                      size="sm"
                      disabled={!adding}
                      loading={update.isPending}
                      onClick={() =>
                        adding && setItems([...col.items, { kind: adding.kind, id: adding.id, note: "" }], `${adding.title} added`)
                      }>
                      Add to collection
                    </Btn>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <Btn size="sm" onClick={() => setEditing(true)}>
              Edit collection
            </Btn>
          </div>
          <NeedsBackend>Views, taps and bookings from this collection are in the design but aren’t tracked yet.</NeedsBackend>
        </>
      )}
    </Drawer>
  );
}
