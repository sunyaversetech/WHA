"use client";

// Platform settings (design: "settings"): feature switches, app versions,
// legal document versions and the company details used on invoices. Every
// setting is listed in lib/platform-settings.ts; this screen reads and saves
// them through /api/super-admin/settings. Each save is written to the audit
// log.

import { useState } from "react";
import {
  LEGAL_BUILT_IN_DATE,
  LEGAL_DOC_KEYS,
  SETTINGS,
  checkSetting,
  formatAbn,
  isValidAbn,
  longDate,
  settingDef,
  type LegalDocKey,
  type LegalDocValue,
  type SettingDef,
  type SettingKey,
  type SettingTab,
  type SettingValues,
} from "@/lib/platform-settings";
import { cn } from "@/lib/utils";
import { shortDate } from "../console/format";
import {
  Btn,
  EmptyState,
  ErrorState,
  Field,
  FilterTabs,
  LoadingState,
  Notice,
  PageHeader,
  Panel,
  Pill,
  Table,
  TableCard,
  Td,
  Th,
  THead,
  Tr,
  focusRing,
  inputCls,
} from "../console/ui";
import { useSaveSettings, useSettings, type SettingsData } from "./api";

const TABS: { key: SettingTab; label: string }[] = [
  { key: "switches", label: "Feature switches" },
  { key: "app", label: "App" },
  { key: "legal", label: "Legal" },
  { key: "company", label: "Company" },
];

const DOC_LABEL: Record<LegalDocKey, string> = {
  "legal.terms": "Terms and Conditions",
  "legal.terms_of_service": "Terms of Service",
  "legal.privacy": "Privacy Policy",
};

const DOC_PATH: Record<LegalDocKey, string> = {
  "legal.terms": "/terms-and-conditions",
  "legal.terms_of_service": "/terms-of-service",
  "legal.privacy": "/privacy-policy",
};

const defsOf = (tab: SettingTab) => (SETTINGS as readonly SettingDef[]).filter((s) => s.tab === tab);

export default function SettingsAdmin() {
  const [tab, setTab] = useState<SettingTab>("switches");
  const settings = useSettings();

  return (
    <>
      <PageHeader title="Platform settings" sub="Feature switches, app versions, legal documents and company details" />
      <FilterTabs label="Settings section" tabs={TABS} value={tab} onChange={setTab} />

      {settings.isPending ? (
        <Panel>
          <LoadingState label="Loading settings" />
        </Panel>
      ) : settings.isError ? (
        <Panel>
          <ErrorState onRetry={() => settings.refetch()} what="the settings" />
        </Panel>
      ) : tab === "legal" ? (
        <LegalTab data={settings.data} />
      ) : (
        // A new form per tab, so unsaved edits on one tab never leak to another.
        <SettingsForm key={tab} tab={tab} values={settings.data.values} />
      )}
    </>
  );
}

// ---- Switches, App and Company: one form per tab ----

const INTRO: Record<Exclude<SettingTab, "legal">, React.ReactNode> = {
  switches: "Each switch is checked on the server every time, on the website and in the app. A change can take up to a minute to reach every visitor.",
  app: (
    <>
      The mobile app gets these from <code className="font-mono text-[13px]">GET /api/mobile/v1/config</code>. They take effect once the app reads
      this. The app’s code isn’t part of this website, so this page can’t tell you whether the installed app does.
    </>
  ),
  company: "These details are printed on the invoices WHA issues to businesses for its fees (Fees & plans → Tax invoices). Invoices already issued keep the details they were issued with.",
};

function SettingsForm({ tab, values }: { tab: Exclude<SettingTab, "legal">; values: SettingValues }) {
  const defs = defsOf(tab);
  const [draft, setDraft] = useState<Partial<Record<SettingKey, unknown>>>({});
  const [saved, setSaved] = useState<string | null>(null);
  const save = useSaveSettings();

  const valueOf = (key: SettingKey) => (key in draft ? draft[key] : values[key]);
  const set = (key: SettingKey, value: unknown) => {
    setSaved(null);
    save.reset();
    setDraft((d) => ({ ...d, [key]: value }));
  };

  // What would be saved: edited values that differ from what is stored.
  const changes: [SettingKey, unknown][] = [];
  const problems: string[] = [];
  for (const d of defs) {
    if (!(d.key in draft)) continue;
    const checked = checkSetting(d.key, draft[d.key]);
    if (!checked.ok) problems.push(checked.message);
    else if (JSON.stringify(checked.value) !== JSON.stringify(values[d.key])) changes.push([d.key, checked.value]);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!changes.length || problems.length || save.isPending) return;
    save.mutate(Object.fromEntries(changes) as Partial<SettingValues>, {
      onSuccess: (res) => {
        setDraft({});
        const names = res.data.changed.map((k) => settingDef(k)?.label ?? k);
        setSaved(names.length ? `Saved: ${names.join(", ")}.` : "Nothing changed.");
      },
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Notice>{INTRO[tab]}</Notice>
      <Panel>
        <div className="flex flex-col">
          {defs.map((d) => (
            <SettingRow key={d.key} def={d} value={valueOf(d.key)} stored={values[d.key]} onChange={(v) => set(d.key, v)} />
          ))}
        </div>
      </Panel>

      {problems.length ? (
        <p role="alert" className="m-0 text-[13px] font-semibold text-[#B42318]">
          {problems.join(" · ")}
        </p>
      ) : null}
      {save.isError ? (
        <p role="alert" className="m-0 text-[13px] font-semibold text-[#B42318]">
          {save.error instanceof Error ? save.error.message : "The settings weren’t saved."}
        </p>
      ) : null}
      {saved ? <Notice tone="green">{saved}</Notice> : null}

      <div className="flex flex-wrap items-center gap-3">
        <Btn type="submit" variant="primary" loading={save.isPending} disabled={!changes.length || problems.length > 0}>
          Save changes
        </Btn>
        {Object.keys(draft).length ? (
          <Btn
            variant="ghost"
            disabled={save.isPending}
            onClick={() => {
              setDraft({});
              save.reset();
            }}>
            Undo edits
          </Btn>
        ) : null}
        <span className="text-[13px] text-wha-muted">
          {changes.length ? `${changes.length} change${changes.length === 1 ? "" : "s"} not saved yet.` : "Saves are recorded in the audit log."}
        </span>
      </div>
    </form>
  );
}

function SettingRow({ def, value, stored, onChange }: { def: SettingDef; value: unknown; stored: unknown; onChange: (v: unknown) => void }) {
  const id = `setting-${def.key}`;
  const text = typeof value === "string" ? value : "";

  if (def.type === "boolean") {
    const on = value === true;
    return (
      <div className="flex items-start gap-4 border-b border-[#F0F3F8] px-5 py-4 last:border-0">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span id={`${id}-label`} className="text-sm font-semibold text-wha-navy">
            {def.label}
          </span>
          <span className="text-[13px] leading-5 text-wha-muted">{def.description}</span>
        </div>
        <span className="flex shrink-0 items-center gap-2.5 pt-0.5">
          <Pill tone={stored === true ? "green" : "grey"}>{stored === true ? "On" : "Off"}</Pill>
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-labelledby={`${id}-label`}
            onClick={() => onChange(!on)}
            className={cn("relative h-7 w-12 shrink-0 rounded-full transition-colors", on ? "bg-[#1C7A45]" : "bg-[#C9D3E3]", focusRing)}>
            <span
              aria-hidden="true"
              className={cn("absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-[left]", on ? "left-[22px]" : "left-0.5")}
            />
          </button>
        </span>
      </div>
    );
  }

  let hint: React.ReactNode = def.description;
  if (def.type === "abn" && text.trim()) {
    hint = isValidAbn(text) ? `${def.description} Reads as ${formatAbn(text)}.` : "That isn’t a valid ABN yet. An ABN has 11 digits.";
  }
  if ((def.type === "text" || def.type === "longtext") && def.max) hint = `${def.description} Up to ${def.max} characters (${text.trim().length} used).`;

  return (
    <div className="border-b border-[#F0F3F8] px-5 py-4 last:border-0">
      <Field label={def.label} hint={hint}>
        {def.type === "choice" ? (
          <select id={id} value={text} onChange={(e) => onChange(e.target.value)} className={cn(inputCls, "max-w-[320px]")}>
            {(def.options ?? []).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        ) : def.type === "longtext" ? (
          <textarea id={id} rows={3} value={text} maxLength={def.max} onChange={(e) => onChange(e.target.value)} className={cn(inputCls, "max-w-[560px]")} />
        ) : (
          <input
            id={id}
            type={def.type === "email" ? "email" : "text"}
            inputMode={def.type === "abn" ? "numeric" : undefined}
            autoComplete="off"
            value={text}
            maxLength={def.max}
            placeholder={def.type === "semver" ? "No minimum" : undefined}
            onChange={(e) => onChange(e.target.value)}
            className={cn(inputCls, def.type === "semver" || def.type === "abn" ? "max-w-[240px]" : "max-w-[560px]")}
          />
        )}
      </Field>
    </div>
  );
}

// ---- Legal ----

function LegalTab({ data }: { data: SettingsData }) {
  return (
    <div className="flex flex-col gap-4">
      <Notice>
        The wording of each document is part of the website’s code, so it can’t be edited here. Publishing a version records its label and date,
        and changes the “Effective date” line on the public page (within about five minutes). Change the wording in code first, then publish the
        version here.
      </Notice>

      <div className="grid gap-4 xl:grid-cols-3">
        {LEGAL_DOC_KEYS.map((key) => (
          <LegalDocCard key={key} docKey={key} current={data.values[key]} />
        ))}
      </div>

      <TableCard label="Version history">
        <div className="px-5 pb-1 pt-5">
          <h2 className="m-0 font-display text-lg font-bold text-wha-navy">Version history</h2>
        </div>
        {data.legal_history.length === 0 ? (
          <EmptyState>No versions have been published from here yet.</EmptyState>
        ) : (
          <Table>
            <THead>
              <Th first>Document</Th>
              <Th>Version</Th>
              <Th>Effective</Th>
              <Th>Note</Th>
              <Th>Published by</Th>
              <Th>Published</Th>
            </THead>
            <tbody>
              {data.legal_history.map((h, i) => (
                <Tr key={`${h.doc}-${h.published_at}-${i}`}>
                  <Td first className="font-semibold text-wha-navy">
                    {DOC_LABEL[h.doc] ?? h.doc}
                  </Td>
                  <Td>{h.version}</Td>
                  <Td>{longDate(h.effective_date)}</Td>
                  <Td>
                    <span className="block max-w-[320px] truncate" title={h.note || undefined}>
                      {h.note || "—"}
                    </span>
                  </Td>
                  <Td>{h.published_by_name || "An admin"}</Td>
                  <Td last>{shortDate(h.published_at)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </TableCard>
    </div>
  );
}

function LegalDocCard({ docKey, current }: { docKey: LegalDocKey; current: LegalDocValue }) {
  const [version, setVersion] = useState("");
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState(false);
  const save = useSaveSettings();

  const recorded = !!current?.version;
  const next: LegalDocValue = { version: version.trim(), effective_date: date, note: note.trim() };
  const checked = checkSetting(docKey, next);
  const touched = !!(version || date || note);
  const same = recorded && checked.ok && JSON.stringify(checked.value) === JSON.stringify(current);

  function publish() {
    if (!checked.ok || same) return;
    save.mutate({ [docKey]: checked.value } as Partial<SettingValues>, {
      onSuccess: () => {
        setVersion("");
        setDate("");
        setNote("");
        setConfirming(false);
        setDone(true);
      },
      onError: () => setConfirming(false),
    });
  }

  return (
    <Panel title={DOC_LABEL[docKey]} aside={<Pill tone={recorded ? "green" : "grey"}>{recorded ? `Version ${current.version}` : "No version recorded"}</Pill>}>
      <div className="flex flex-col gap-3.5">
        <p className="m-0 text-[13px] leading-5 text-wha-ink-2">
          {recorded ? (
            <>
              Effective {longDate(current.effective_date)}.{current.note ? ` ${current.note}` : ""}
            </>
          ) : (
            <>The public page shows the date written in its code: {longDate(LEGAL_BUILT_IN_DATE[docKey])}.</>
          )}{" "}
          <a href={DOC_PATH[docKey]} target="_blank" rel="noreferrer" className="font-semibold text-wha-blue-dark underline">
            Open the page
          </a>
        </p>

        {done ? <Notice tone="green">Version published.</Notice> : null}

        {confirming && checked.ok ? (
          <>
            <Notice tone="amber">
              Publish version {next.version} of the {DOC_LABEL[docKey]}, effective {longDate(next.effective_date)}? The public page will show this
              date. This is recorded under your name.
            </Notice>
            <div className="flex flex-wrap gap-2.5">
              <Btn onClick={() => setConfirming(false)} disabled={save.isPending}>
                Back
              </Btn>
              <Btn variant="primary" loading={save.isPending} onClick={publish}>
                Publish
              </Btn>
            </div>
          </>
        ) : (
          <>
            <Field label="New version label" hint="For example 2026.2">
              <input
                value={version}
                maxLength={30}
                autoComplete="off"
                onChange={(e) => {
                  setVersion(e.target.value);
                  setDone(false);
                }}
                className={inputCls}
              />
            </Field>
            <Field label="Effective date">
              <input
                type="date"
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  setDone(false);
                }}
                className={inputCls}
              />
            </Field>
            <Field label="What changed (optional)">
              <textarea rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} />
            </Field>
            {touched && !checked.ok ? <p className="m-0 text-[13px] text-wha-ink-2">{checked.message.replace(/^[^:]+: /, "").replace(/^./, (c) => c.toUpperCase())}.</p> : null}
            {same ? <p className="m-0 text-[13px] text-wha-ink-2">That is the version already published.</p> : null}
            {save.isError ? (
              <p role="alert" className="m-0 text-[13px] font-semibold text-[#B42318]">
                {save.error instanceof Error ? save.error.message : "The version wasn’t published."}
              </p>
            ) : null}
            <div>
              <Btn variant="primary" disabled={!checked.ok || same} onClick={() => setConfirming(true)}>
                Review and publish
              </Btn>
            </div>
          </>
        )}
      </div>
    </Panel>
  );
}
