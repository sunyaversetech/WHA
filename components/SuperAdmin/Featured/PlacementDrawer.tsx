"use client";

// Add or change a card in the What's On "Featured" carousel
// (/api/super-admin/feed/placements).

import { useState } from "react";
import { toast } from "sonner";
import { DeleteConfirmDialog } from "@/components/ui/DynamicDeleteButton";
import { usePlacementMutations } from "../console/api";
import { Drawer } from "../console/Drawer";
import type { FeedPlacement, PlacementTag } from "../console/types";
import { Avatar, Btn, ChoiceChips, Field, KV, NeedsBackend, Pill, SectionLabel, inputCls } from "../console/ui";
import ItemPicker, { type PickedItem } from "./ItemPicker";
import {
  TAG_LABEL,
  TAG_OPTIONS,
  citiesLabel,
  dateRangeLabel,
  fromDateInput,
  parseCities,
  placementState,
  toDateInput,
} from "./shared";

type Props = {
  /** null: add a new placement. */
  placement: FeedPlacement | null;
  positions: { top: number; end: number };
  /** Place in the carousel order, from 1. */
  rank?: number;
  now: number;
  onMove?: (dir: -1 | 1) => void;
  canMove?: { up: boolean; down: boolean };
  onClose: () => void;
};

export default function PlacementDrawer({ placement, positions, rank, now, onMove, canMove, onClose }: Props) {
  const { create, update, remove } = usePlacementMutations();
  const isNew = !placement;
  const [item, setItem] = useState<PickedItem | null>(null);
  const [tag, setTag] = useState<PlacementTag>(placement?.tag ?? "featured");
  const [pitch, setPitch] = useState(placement?.pitch ?? "");
  const [cities, setCities] = useState((placement?.cities ?? []).join(", "));
  const [starts, setStarts] = useState(toDateInput(placement?.starts_at ?? null));
  const [ends, setEnds] = useState(toDateInput(placement?.ends_at ?? null));
  const [where, setWhere] = useState<"top" | "end">("top");
  const [editing, setEditing] = useState(isNew);

  const body = () => ({
    tag,
    pitch: pitch.trim(),
    cities: parseCities(cities),
    starts_at: fromDateInput(starts),
    ends_at: fromDateInput(ends, true),
  });
  const datesOk = !starts || !ends || ends >= starts;

  const save = () => {
    if (isNew) {
      if (!item) return;
      create.mutate(
        { ...body(), kind: item.kind, item_id: item.id, active: true, position: where === "top" ? positions.top : positions.end },
        {
          onSuccess: () => {
            toast.success(`${item.title} added to Featured`);
            onClose();
          },
          onError: (e) => toast.error(e.message),
        },
      );
    } else {
      update.mutate(
        { id: placement.id, ...body() },
        {
          onSuccess: () => {
            toast.success("Placement saved");
            setEditing(false);
          },
          onError: (e) => toast.error(e.message),
        },
      );
    }
  };

  const setActive = (active: boolean) =>
    placement &&
    update.mutate(
      { id: placement.id, active },
      {
        onSuccess: () => toast.success(active ? "Back in the carousel" : "Turned off. It no longer shows."),
        onError: (e) => toast.error(e.message),
      },
    );

  const form = (
    <div className="flex flex-col gap-4 rounded-[14px] border border-wha-line bg-[#F7F9FE] p-4">
      {isNew ? (
        <>
          <span className="text-[15px] font-bold">What should we feature?</span>
          <ItemPicker value={item} onChange={setItem} />
        </>
      ) : null}
      <ChoiceChips label="Label" options={TAG_OPTIONS} value={tag} onChange={setTag} />
      <Field label="Short line under the title (optional)" hint={`${pitch.length}/80 · e.g. “Free · bring a candle”`}>
        <input value={pitch} maxLength={80} onChange={(e) => setPitch(e.target.value)} className={inputCls} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Starts (optional)">
          <input type="date" value={starts} onChange={(e) => setStarts(e.target.value)} className={inputCls} />
        </Field>
        <Field label="Ends (optional)" hint={datesOk ? undefined : "The end must be after the start."}>
          <input type="date" value={ends} onChange={(e) => setEnds(e.target.value)} className={inputCls} />
        </Field>
      </div>
      <Field label="Cities" hint="Comma separated. Leave empty to show it in every city.">
        <input value={cities} onChange={(e) => setCities(e.target.value)} className={inputCls} placeholder="Canberra, Sydney" />
      </Field>
      {isNew ? (
        <ChoiceChips
          label="Position"
          options={[
            { value: "top", label: "Top of carousel" },
            { value: "end", label: "End of carousel" },
          ]}
          value={where}
          onChange={setWhere}
        />
      ) : null}
      <span className="text-xs leading-[18px] text-wha-muted">
        When fewer cards are active than the carousel holds, the app fills the rest with sponsored events and businesses, new
        businesses and businesses with a live deal.
      </span>
    </div>
  );

  if (isNew) {
    return (
      <Drawer
        open
        onClose={onClose}
        title="Add to Featured"
        badge={<Pill tone="blue">New</Pill>}
        avatar={<Avatar name="+" size={52} />}
        subtitle={<span>Shows in the big carousel at the top of What’s On in the app</span>}
        footer={
          <>
            <Btn onClick={onClose}>Cancel</Btn>
            <Btn variant="primary" onClick={save} disabled={!item || !datesOk} loading={create.isPending}>
              Add
            </Btn>
          </>
        }>
        {form}
      </Drawer>
    );
  }

  const p = placement;
  const st = placementState(p, now);
  const title = p.item?.title ?? "Item no longer exists";

  return (
    <Drawer
      open
      onClose={onClose}
      title={title}
      badge={<Pill tone={st.tone}>{st.label}</Pill>}
      avatar={<Avatar name={p.kind === "event" ? "E V" : "B Z"} square dark size={52} />}
      subtitle={
        <>
          <span>
            {p.kind === "event" ? "Event" : "Business"} · {TAG_LABEL[p.tag]}
          </span>
          <span>
            {dateRangeLabel(p.starts_at, p.ends_at)} · {citiesLabel(p.cities)}
          </span>
        </>
      }
      footer={
        editing ? (
          <>
            <Btn onClick={() => setEditing(false)}>Cancel</Btn>
            <Btn variant="primary" onClick={save} disabled={!datesOk} loading={update.isPending}>
              Save
            </Btn>
          </>
        ) : (
          <>
            <DeleteConfirmDialog
              text={title}
              isPending={remove.isPending}
              onConfirm={() =>
                remove.mutate(p.id, {
                  onSuccess: () => {
                    toast.success("Removed from Featured");
                    onClose();
                  },
                  onError: (e) => toast.error(e.message),
                })
              }
              header={<Btn>Remove from Featured</Btn>}
            />
            <Btn variant="primary" onClick={onClose}>
              Done
            </Btn>
          </>
        )
      }>
      {!p.item ? (
        <div role="status" className="rounded-xl bg-[#FFF4E0] px-3.5 py-3 text-sm font-semibold text-[#6B3F00]">
          The {p.kind === "event" ? "event" : "business"} this card points at was deleted. Remove the card.
        </div>
      ) : null}

      {editing ? (
        form
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <SectionLabel>Placement</SectionLabel>
            <KV k="Label shown">{TAG_LABEL[p.tag]}</KV>
            <KV k="Short line">{p.pitch || "—"}</KV>
            <KV k="Dates">{dateRangeLabel(p.starts_at, p.ends_at)}</KV>
            <KV k="Where">What’s On carousel · {citiesLabel(p.cities)}</KV>
            <KV k="Position">{rank ? `#${rank} in the carousel` : "—"}</KV>
          </div>
          <div className="flex flex-col gap-2">
            <SectionLabel>Admin tools</SectionLabel>
            <div className="flex flex-wrap gap-2">
              <Btn size="sm" onClick={() => onMove?.(-1)} disabled={!canMove?.up || update.isPending}>
                Move up
              </Btn>
              <Btn size="sm" onClick={() => onMove?.(1)} disabled={!canMove?.down || update.isPending}>
                Move down
              </Btn>
              <Btn size="sm" onClick={() => setEditing(true)}>
                Change label, dates or cities
              </Btn>
              <Btn size="sm" onClick={() => setActive(!p.active)} loading={update.isPending}>
                {p.active ? "Turn off" : "Turn on"}
              </Btn>
            </div>
          </div>
          <NeedsBackend>Views, tap rate and bookings from this card are in the design but aren’t tracked yet.</NeedsBackend>
        </>
      )}
    </Drawer>
  );
}
