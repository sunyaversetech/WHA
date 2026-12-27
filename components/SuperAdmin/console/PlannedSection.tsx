"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { PLANNED } from "./planned";
import { FilterTabs, PageHeader, Panel, SectionLabel, TableCard, Table, THead, Th } from "./ui";

/**
 * A console section from the design that has no backend yet: the design's
 * tabs, tiles and table columns with no data in them, what it will do and
 * what it needs. It never shows sample numbers or rows.
 */
export default function PlannedSection({ id }: { id: keyof typeof PLANNED }) {
  const spec = PLANNED[id];
  const [tab, setTab] = useState(spec.tabs[0]?.label ?? "");
  const current = spec.tabs.find((t) => t.label === tab) ?? spec.tabs[0];

  return (
    <>
      <PageHeader title={spec.title} sub={spec.sub} />

      <div
        role="status"
        className="flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-wha-line-2 bg-white px-5 py-4">
        <span className="inline-flex h-[26px] items-center rounded-full bg-wha-navy px-2.5 text-xs font-bold text-white">
          Coming soon — needs backend
        </span>
        <span className="text-sm text-wha-ink-2">
          This section is designed but not connected yet. Nothing below is real data.
        </span>
      </div>

      {spec.tabs.length > 1 ? (
        <FilterTabs
          label={`${spec.title} views`}
          tabs={spec.tabs.map((t) => ({ key: t.label, label: t.label }))}
          value={tab}
          onChange={setTab}
        />
      ) : null}

      {spec.tiles?.length ? (
        <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
          {spec.tiles.map((t) => (
            <div key={t} className="flex flex-col gap-1.5 rounded-2xl border border-[#E8EDF5] bg-white p-4">
              <span className="text-[13px] text-wha-muted">{t}</span>
              <span className="font-display text-[22px] font-bold text-[#A9BAD3]" aria-label="No data yet">
                —
              </span>
              <span className="text-xs text-wha-muted">No data yet</span>
            </div>
          ))}
        </div>
      ) : null}

      {current ? (
        <TableCard label={`${spec.title}: ${current.label}`}>
          <Table>
            <THead>
              {current.columns.map((c, i) => (
                <Th key={c} first={i === 0}>
                  {c}
                </Th>
              ))}
            </THead>
          </Table>
          <p className="m-0 p-10 text-center text-sm text-wha-muted">
            No data yet. This list fills in once the backend for {spec.title.toLowerCase()} exists.
          </p>
        </TableCard>
      ) : null}

      <Panel className="max-w-[900px]" bodyClassName="flex flex-col gap-4 p-7">
        <h2 className="m-0 font-display text-xl font-bold">What this section will do</h2>
        <ul className="m-0 grid list-none gap-x-7 gap-y-2.5 p-0 md:grid-cols-2">
          {spec.will.map((w) => (
            <li key={w} className="flex items-start gap-2.5 text-sm leading-[21px] text-wha-ink-2">
              <Check aria-hidden="true" size={14} strokeWidth={3} className="mt-[3px] shrink-0 text-wha-blue-dark" />
              {w}
            </li>
          ))}
        </ul>
        <SectionLabel>Backend it needs</SectionLabel>
        <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5 text-sm leading-[21px] text-wha-ink-2">
          {spec.needs.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
        <span className="text-[13px] text-wha-muted">
          {spec.superOnly
            ? "Only superadmins will be able to open this section."
            : "Superadmins and admins will be able to open this section."}
        </span>
      </Panel>
    </>
  );
}
