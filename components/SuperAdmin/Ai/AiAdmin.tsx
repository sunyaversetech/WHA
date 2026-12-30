"use client";

// Ask WHA (design: "ai"): how the assistant is doing, from an anonymous log
// of the questions people ask. Ask WHA reads questions with word rules and
// search; it has no AI model today, so the page says plainly which settings
// change nothing yet. "Led to a booking" and "Answer rating" from the design
// are not recorded anywhere, so they are not shown.

import { useState } from "react";
import { ago, num } from "../console/format";
import {
  Btn,
  EmptyState,
  ErrorState,
  FilterTabs,
  KpiTile,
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
} from "../console/ui";
import { cn } from "@/lib/utils";
import RuleDrawer from "./RuleDrawer";
import { useAskOverview, useMarkHandled, useSaveSettings, useUnanswered, type AskSettings, type SafetyRule, type UnansweredGroup } from "./api";

type View = "unanswered" | "rules" | "settings";
const PER_PAGE = 25;

function why(g: UnansweredGroup): string {
  if (g.looked_wider === 0) return "Found nothing";
  if (g.no_results === 0) return "Nothing matched as asked, so it showed what was close";
  return `Found nothing ${num(g.no_results)} time${g.no_results === 1 ? "" : "s"}, showed what was close ${num(g.looked_wider)}`;
}

function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={cn(
        "relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60",
        on ? "bg-wha-navy" : "bg-[#C9D3E3]",
        focusRing,
      )}>
      <span className={cn("absolute top-0.5 h-6 w-6 rounded-full bg-white transition-[left] motion-reduce:transition-none", on ? "left-[22px]" : "left-0.5")} />
    </button>
  );
}

export default function AiAdmin() {
  const [view, setView] = useState<View>("unanswered");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<{ rule: SafetyRule | null; key: number } | null>(null);

  const overview = useAskOverview();
  const unanswered = useUnanswered(page, PER_PAGE);
  const handle = useMarkHandled();
  const saveSettings = useSaveSettings();

  const s = overview.data?.summary;
  const usesModel = overview.data?.uses_model ?? false;
  const rules = overview.data?.rules ?? [];
  const maxRules = overview.data?.max_rules ?? 20;
  const settings = overview.data?.settings;
  const keepDays = overview.data?.log_keep_days ?? 90;
  const tile = (v: number | undefined) => (v === undefined ? "…" : num(v));
  const groups = unanswered.data?.data ?? [];
  const totalPages = unanswered.data?.total_pages ?? 1;

  function openRule(rule: SafetyRule | null) {
    // A new key each time, so the form always starts from this rule.
    setEditing((e) => ({ rule, key: (e?.key ?? 0) + 1 }));
  }

  function change(patch: Partial<AskSettings>) {
    saveSettings.mutate(patch);
  }

  return (
    <>
      <PageHeader title="Ask WHA (AI)" sub="How the assistant is doing and what it’s allowed to do" />

      {!overview.isError ? (
        <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
          <KpiTile label="Questions, last 7 days" value={tile(s?.questions_7d)} sub={s ? `${num(s.questions_30d)} in the last 30 days` : undefined} />
          <KpiTile
            label="Found nothing, last 7 days"
            value={tile(s?.no_results_7d)}
            sub={s && s.errors_7d ? `${num(s.errors_7d)} more failed with an error` : undefined}
            subTone="amber"
          />
          <KpiTile label="Nothing matched as asked" value={tile(s?.looked_wider_7d)} sub="Showed what was close instead · 7 days" />
          {usesModel ? (
            <KpiTile
              label="AI tokens, last 30 days"
              value={s ? num(s.input_tokens_30d + s.output_tokens_30d) : "…"}
              sub={s ? `${num(s.input_tokens_30d)} in · ${num(s.output_tokens_30d)} out · ${num(s.rules_answers_30d)} answered by word rules` : undefined}
            />
          ) : (
            <KpiTile label="AI tokens" value="None" sub="No AI model is used, so nothing is spent" />
          )}
        </div>
      ) : null}

      <Notice>
        {usesModel
          ? "Token totals are shown, not dollars: prices change. "
          : "Ask WHA reads questions with word rules and search, not an AI model. So there are no tokens or AI costs to report. "}
        Bookings that came from a chat and answer ratings are not recorded, so they aren’t shown. Questions are kept for {num(keepDays)}{" "}
        days without who asked, with emails, phone numbers and long numbers removed.
      </Notice>

      <FilterTabs<View>
        label="Ask WHA views"
        tabs={[
          { key: "unanswered", label: "Questions with no good answer", count: unanswered.data?.total },
          { key: "rules", label: "Safety rules", count: overview.data ? rules.length : undefined },
          { key: "settings", label: "Settings" },
        ]}
        value={view}
        onChange={setView}
      />

      {view === "unanswered" ? (
        <TableCard label="Questions with no good answer">
          {unanswered.isPending ? (
            <LoadingState label="Loading questions" />
          ) : unanswered.isError ? (
            <ErrorState onRetry={() => unanswered.refetch()} what="the questions" />
          ) : groups.length === 0 ? (
            <EmptyState>
              {settings && !settings.log_questions
                ? "The question log is turned off, so there is nothing to show. Turn it on under Settings."
                : "No questions came up empty in the last 7 days."}
            </EmptyState>
          ) : (
            <div className={cn("transition-opacity", unanswered.isPlaceholderData && "opacity-60")} aria-busy={unanswered.isPlaceholderData}>
              <Table>
                <THead>
                  <Th first>Question</Th>
                  <Th right>Asked (7 days)</Th>
                  <Th>Why</Th>
                  <Th>Last asked</Th>
                  <Th />
                </THead>
                <tbody>
                  {groups.map((g) => (
                    <Tr key={g.key}>
                      <Td first>
                        <span className="flex flex-col">
                          <span className="max-w-[380px] break-words font-semibold text-wha-navy">{g.question}</span>
                          {g.cities.length ? <span className="text-xs capitalize text-wha-muted">{g.cities.join(", ")}</span> : null}
                        </span>
                      </Td>
                      <Td right className="font-semibold">
                        {num(g.asked)}
                      </Td>
                      <Td>
                        <span className="block max-w-[280px] text-wha-ink-2">{why(g)}</span>
                      </Td>
                      <Td>{ago(g.last_asked)}</Td>
                      <Td last right>
                        <Btn size="sm" loading={handle.isPending && handle.variables === g.key} disabled={handle.isPending} onClick={() => handle.mutate(g.key)}>
                          Mark as handled
                        </Btn>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>
          )}
          {handle.isError ? (
            <p role="alert" className="m-0 border-t border-[#EDF0F6] px-5 py-3 text-[13px] font-semibold text-[#B42318]">
              {handle.error instanceof Error ? handle.error.message : "That didn’t save."}
            </p>
          ) : null}
          {unanswered.data && unanswered.data.total > 0 ? (
            <div className="flex flex-wrap items-center gap-3 border-t border-[#EDF0F6] px-5 py-3 text-[13px] text-wha-muted">
              <span className="flex-1">
                {num(unanswered.data.total)} {unanswered.data.total === 1 ? "question" : "questions"} · page {num(unanswered.data.page)} of{" "}
                {num(totalPages)} · a handled question comes back if it finds nothing again
              </span>
              <Btn size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                Previous
              </Btn>
              <Btn size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                Next
              </Btn>
            </div>
          ) : null}
        </TableCard>
      ) : null}

      {view === "rules" ? (
        <>
          {!usesModel ? (
            <Notice tone="amber">
              Safety rules are instructions for an AI model. Ask WHA doesn’t use one today, so rules saved here change nothing yet.
              They will be added to the model’s instructions when one is connected.
            </Notice>
          ) : null}
          <TableCard label="Safety rules">
            <div className="flex flex-wrap items-center gap-3 px-5 py-3.5">
              <span className="flex-1 text-[13px] text-wha-muted">
                {overview.data ? `${num(rules.length)} of ${num(maxRules)} rules` : " "}
              </span>
              <Btn variant="primary" size="sm" disabled={!overview.data || rules.length >= maxRules} onClick={() => openRule(null)}>
                Add rule
              </Btn>
            </div>
            {overview.isPending ? (
              <LoadingState label="Loading safety rules" />
            ) : overview.isError ? (
              <ErrorState onRetry={() => overview.refetch()} what="the safety rules" />
            ) : rules.length === 0 ? (
              <EmptyState>No safety rules yet.</EmptyState>
            ) : (
              <Table>
                <THead>
                  <Th first>Topic</Th>
                  <Th>What Ask WHA should do</Th>
                  <Th />
                </THead>
                <tbody>
                  {rules.map((r) => (
                    <Tr key={r.id}>
                      <Td first className="font-semibold">
                        {r.topic}
                      </Td>
                      <Td>
                        <span className="block max-w-[520px] whitespace-normal break-words text-wha-ink-2">{r.instruction}</span>
                      </Td>
                      <Td last right>
                        <Btn size="sm" onClick={() => openRule(r)}>
                          Change
                        </Btn>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </TableCard>
        </>
      ) : null}

      {view === "settings" ? (
        <Panel title="Settings">
          {overview.isPending ? (
            <LoadingState label="Loading settings" />
          ) : overview.isError || !settings ? (
            <ErrorState onRetry={() => overview.refetch()} what="the settings" />
          ) : (
            <div className="flex flex-col">
              <div className="flex items-start gap-4 border-b border-[#F0F3F8] py-4">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-wha-navy">
                    Keep a log of questions <Pill tone={settings.log_questions ? "green" : "grey"}>{settings.log_questions ? "On" : "Off"}</Pill>
                  </span>
                  <span className="text-[13px] leading-5 text-wha-muted">
                    Saves each question without who asked, for {num(keepDays)} days, so this page can show what people couldn’t find.
                    Off: nothing new is saved and the numbers above stop moving.
                  </span>
                </div>
                <Switch
                  label="Keep a log of questions"
                  on={settings.log_questions}
                  disabled={saveSettings.isPending}
                  onChange={(v) => change({ log_questions: v })}
                />
              </div>
              <div className="flex items-start gap-4 py-4">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-wha-navy">
                    Use the AI model{" "}
                    {usesModel ? (
                      <Pill tone={settings.enabled ? "green" : "grey"}>{settings.enabled ? "On" : "Off"}</Pill>
                    ) : (
                      <Pill tone="amber">No effect yet</Pill>
                    )}
                  </span>
                  <span className="text-[13px] leading-5 text-wha-muted">
                    {usesModel
                      ? "Off: Ask WHA reads questions with word rules only. People still get answers."
                      : "Ask WHA has no AI model connected: it always reads questions with word rules. This switch is saved for when a model is connected and changes nothing today."}
                  </span>
                </div>
                <Switch label="Use the AI model" on={settings.enabled} disabled={saveSettings.isPending} onChange={(v) => change({ enabled: v })} />
              </div>
              {saveSettings.isError ? (
                <p role="alert" className="m-0 text-[13px] font-semibold text-[#B42318]">
                  {saveSettings.error instanceof Error ? saveSettings.error.message : "That didn’t save."}
                </p>
              ) : null}
            </div>
          )}
        </Panel>
      ) : null}

      {editing ? (
        <RuleDrawer key={editing.key} open onClose={() => setEditing(null)} rule={editing.rule} usesModel={usesModel} />
      ) : null}
    </>
  );
}
