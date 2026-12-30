"use client";

// Write, test and send one campaign. A draft can be changed; nothing goes to
// anyone until the admin confirms the reach on the last step. A campaign that
// is scheduled, sending or sent is shown read-only with its results.

import { useEffect, useState } from "react";
import { num } from "../console/format";
import { Drawer } from "../console/Drawer";
import { Btn, ChoiceChips, Field, KV, Notice, Pill, StatBox, focusRing, inputCls } from "../console/ui";
import { cn } from "@/lib/utils";
import {
  LIMITS,
  useCampaignMutations,
  useReach,
  type Audience,
  type Campaign,
  type CampaignBody,
  type Channel,
  type Reach,
  type SendResult,
  type TestResult,
} from "./api";
import { AUDIENCE_LABEL, CHANNEL_LABEL, STATUS, dateTime, resultText } from "./labels";

type Step = "edit" | "confirm";

const errText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

function Count({ value, max }: { value: string; max: number }) {
  const left = max - value.length;
  return (
    <span className={cn(left < 0 ? "font-semibold text-[#B42318]" : left <= 10 ? "font-semibold text-[#8A5200]" : undefined)}>
      {value.length} of {max} characters
    </span>
  );
}

function ReachBox({ reach, loading, failed, channels }: { reach?: Reach; loading: boolean; failed: boolean; channels: Channel[] }) {
  if (!channels.length) return <p className="m-0 text-[13px] text-wha-muted">Choose how to send it to see how many people it reaches.</p>;
  if (failed) return <p className="m-0 text-[13px] font-semibold text-[#B42318]">We couldn’t count the audience just now.</p>;
  const v = (n: number | null | undefined) => (loading || !reach ? "…" : n == null ? "—" : num(n));
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-3 gap-3">
        {channels.includes("inbox_push") ? <StatBox k="App notice" v={v(reach?.inbox)} /> : null}
        {channels.includes("inbox_push") ? <StatBox k="Of those, push" v={v(reach?.push)} /> : null}
        {channels.includes("email") ? <StatBox k="Email" v={v(reach?.email)} /> : null}
      </div>
      <span className="text-xs leading-5 text-wha-muted">
        Only people who chose to get offers and news, counted right now. Push needs the app on their phone; email needs a confirmed
        address.
        {reach && reach.over_limit > 0
          ? ` One campaign goes to at most ${num(reach.limit)} people, so ${num(reach.over_limit)} would be left out.`
          : ""}
      </span>
    </div>
  );
}

export default function CampaignDrawer({ open, onClose, campaign }: { open: boolean; onClose: () => void; campaign: Campaign | null }) {
  // The saved campaign: the one opened, or the draft once it has been saved here.
  const [saved, setSaved] = useState<Campaign | null>(campaign);
  const editable = !saved || saved.status === "draft";

  const [title, setTitle] = useState(campaign?.title ?? "");
  const [messageTitle, setMessageTitle] = useState(campaign?.message_title ?? "");
  const [messageBody, setMessageBody] = useState(campaign?.message_body ?? "");
  const [link, setLink] = useState(campaign?.link ?? "");
  const [channels, setChannels] = useState<Channel[]>(campaign?.channels ?? []);
  const [audience, setAudience] = useState<Audience | null>(campaign?.audience ?? null);
  const [city, setCity] = useState(campaign?.city ?? "");
  const [cityQuery, setCityQuery] = useState(campaign?.city ?? "");
  const [timing, setTiming] = useState<"now" | "later">("now");
  const [laterAt, setLaterAt] = useState("");

  const [step, setStep] = useState<Step>("edit");
  const [note, setNote] = useState<{ tone: "green" | "amber" | "blue"; text: string } | null>(null);
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [sendResult, setSendResult] = useState<SendResult["result"] | null>(null);
  const [confirmAction, setConfirmAction] = useState<"cancel" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { save, remove, test, sendNow, cancel } = useCampaignMutations();
  const busy = save.isPending || remove.isPending || test.isPending || sendNow.isPending || cancel.isPending;

  // Count the audience after a pause in typing the city.
  useEffect(() => {
    const t = setTimeout(() => setCityQuery(city.trim()), 400);
    return () => clearTimeout(t);
  }, [city]);

  const reach = useReach({ channels, audience: audience ?? "customers", city: cityQuery || null }, open && editable && !!audience);

  const linkOk = !link.trim() || (/^\/(?!\/)\S*$/.test(link.trim()) && link.trim().length <= LIMITS.link);
  const when = timing === "later" && laterAt ? new Date(laterAt) : null;
  const whenOk = timing === "now" || (!!when && !Number.isNaN(when.getTime()));
  const problem =
    title.trim().length < 2
      ? "Give the campaign a name."
      : !channels.length
        ? "Choose how to send it."
        : !audience
          ? "Choose who to send it to."
          : messageTitle.trim().length < 2
            ? "Write a message title."
            : messageTitle.length > LIMITS.message_title
              ? "The message title is too long."
              : messageBody.trim().length < 2
                ? "Write the message."
                : messageBody.length > LIMITS.message_body
                  ? "The message is too long."
                  : !linkOk
                    ? "The link must be a path that starts with /, such as /deals."
                    : null;
  const ready = !problem;

  const body = (): CampaignBody => ({
    title: title.trim(),
    message_title: messageTitle.trim(),
    message_body: messageBody.trim(),
    link: link.trim() || null,
    channels,
    audience: audience ?? "customers",
    city: city.trim() || null,
  });

  /** Save what is typed (a draft), and return it. Null when it didn't save. */
  async function saveDraft(): Promise<Campaign | null> {
    setError(null);
    try {
      const doc = await save.mutateAsync({ id: saved?.id, body: body() });
      setSaved(doc);
      return doc;
    } catch (e) {
      setError(errText(e, "The draft didn’t save."));
      return null;
    }
  }

  async function onSave() {
    setNote(null);
    if (await saveDraft()) setNote({ tone: "green", text: "Draft saved. Nothing has been sent." });
  }

  async function onTest() {
    setNote(null);
    setTestResult(null);
    const doc = await saveDraft();
    if (!doc) return;
    try {
      setTestResult(await test.mutateAsync(doc.id));
    } catch (e) {
      setError(errText(e, "The test didn’t send."));
    }
  }

  async function onReview() {
    setNote(null);
    if (when && when.getTime() < Date.now() + 60_000) {
      setError("Choose a date and time that is still ahead.");
      return;
    }
    if (!(await saveDraft())) return;
    await reach.refetch();
    setStep("confirm");
  }

  async function onSend() {
    if (!saved) return;
    setError(null);
    try {
      const res = await sendNow.mutateAsync({ id: saved.id, scheduled_at: when ? when.toISOString() : null });
      setSaved(res.data);
      setSendResult(res.result);
      setStep("edit");
    } catch (e) {
      setError(errText(e, "That didn’t go through. Check the list before trying again."));
      setStep("edit");
    }
  }

  async function onCarryOn() {
    if (!saved) return;
    setError(null);
    try {
      const res = await sendNow.mutateAsync({ id: saved.id, scheduled_at: null });
      setSaved(res.data);
      setSendResult(res.result);
    } catch (e) {
      setError(errText(e, "That didn’t go through."));
    }
  }

  async function onConfirmAction() {
    if (!saved || !confirmAction) return;
    setError(null);
    try {
      if (confirmAction === "delete") {
        await remove.mutateAsync(saved.id);
        onClose();
        return;
      }
      setSaved(await cancel.mutateAsync(saved.id));
      setNote({ tone: "green", text: "Schedule cancelled. Nothing was sent." });
    } catch (e) {
      setError(errText(e, "That didn’t go through."));
    } finally {
      setConfirmAction(null);
    }
  }

  const toggleChannel = (c: Channel) => setChannels((cur) => (cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]));
  const people = reach.data?.people ?? 0;
  const sendCount = reach.data ? Math.min(reach.data.people, reach.data.limit) : 0;

  // ── Footer ────────────────────────────────────────────────────────────────
  let footer: React.ReactNode;
  if (confirmAction) {
    footer = (
      <>
        <Btn onClick={() => setConfirmAction(null)} disabled={busy}>
          Back
        </Btn>
        <Btn variant="danger" loading={busy} onClick={onConfirmAction}>
          {confirmAction === "delete" ? "Delete draft" : "Cancel schedule"}
        </Btn>
      </>
    );
  } else if (!editable && saved) {
    footer = (
      <>
        {saved.status === "scheduled" ? (
          <Btn variant="ghost" disabled={busy} onClick={() => setConfirmAction("cancel")}>
            Cancel schedule
          </Btn>
        ) : null}
        {saved.status === "sending" ? (
          <Btn loading={sendNow.isPending} onClick={onCarryOn}>
            Carry on sending
          </Btn>
        ) : null}
        <span className="flex-1" />
        <Btn onClick={onClose}>Close</Btn>
      </>
    );
  } else if (step === "confirm") {
    footer = (
      <>
        <Btn onClick={() => setStep("edit")} disabled={busy}>
          Back
        </Btn>
        <Btn variant="primary" loading={sendNow.isPending} disabled={!reach.data || people === 0 || reach.isFetching} onClick={onSend}>
          {when ? "Schedule it" : `Send to ${num(sendCount)} ${sendCount === 1 ? "person" : "people"}`}
        </Btn>
      </>
    );
  } else {
    footer = (
      <>
        {saved ? (
          <Btn variant="ghost" disabled={busy} onClick={() => setConfirmAction("delete")}>
            Delete
          </Btn>
        ) : null}
        <span className="flex-1" />
        <Btn disabled={!ready || busy} loading={save.isPending && !test.isPending} onClick={onSave}>
          Save draft
        </Btn>
        <Btn disabled={!ready || busy} loading={test.isPending} onClick={onTest}>
          Send me a test
        </Btn>
        <Btn variant="primary" disabled={!ready || !whenOk || busy} onClick={onReview}>
          Review and send
        </Btn>
      </>
    );
  }

  const status = saved ? STATUS[saved.status] : null;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={saved ? saved.title : "New campaign"}
      subtitle={editable ? "A message to people who chose to get offers and news" : saved?.created_by ? `Created by ${saved.created_by}` : undefined}
      badge={status ? <Pill tone={status.tone}>{status.label}</Pill> : undefined}
      footer={footer}>
      {error ? (
        <p role="alert" className="m-0 text-[13px] font-semibold text-[#B42318]">
          {error}
        </p>
      ) : null}
      {note ? <Notice tone={note.tone}>{note.text}</Notice> : null}
      {sendResult === "scheduled" ? <Notice tone="green">Scheduled. It will be sent at the time you chose.</Notice> : null}
      {sendResult === "sent" ? <Notice tone="green">Sent. The results are below.</Notice> : null}
      {sendResult === "more" ? (
        <Notice>Sending has started and carries on in the background, a batch every 15 minutes. The list shows the counts as they grow.</Notice>
      ) : null}
      {sendResult === "busy" ? <Notice>This campaign is already being sent right now. Nothing was sent twice.</Notice> : null}
      {sendResult === "failed" ? <Notice tone="amber">The send stopped. The reason is below.</Notice> : null}
      {testResult ? (
        <Notice tone={testResult.email === false || testResult.inbox === false ? "amber" : "green"}>
          Test sent to your own account only.
          {testResult.inbox != null ? ` App notice: ${testResult.inbox ? "saved to your inbox" : "not saved"}.` : ""}
          {testResult.push_devices != null
            ? testResult.push_devices > 0
              ? ` Push: sent to ${num(testResult.push_devices)} of your phones.`
              : " Push: your account has no phone registered, so no push went out."
            : ""}
          {testResult.email != null ? ` Email: ${testResult.email ? "sent" : `not sent. ${testResult.email_problem ?? "The mail service refused it."}`}` : ""}
        </Notice>
      ) : null}

      {confirmAction && saved ? (
        <Notice tone="amber">
          {confirmAction === "delete"
            ? `Delete the draft “${saved.title}”? It hasn’t been sent to anyone.`
            : `Cancel the schedule for “${saved.title}”? It won’t be sent. To send it later, make a new campaign.`}
        </Notice>
      ) : !editable && saved ? (
        <>
          {saved.error ? <Notice tone="amber">{saved.error}</Notice> : null}
          <div className="rounded-xl border border-[#E8EDF5] p-3.5">
            <p className="m-0 text-sm font-bold text-wha-navy">{saved.message_title}</p>
            <p className="m-0 mt-1 whitespace-pre-line text-sm leading-5 text-wha-ink-2">{saved.message_body}</p>
            {saved.link ? <p className="m-0 mt-1.5 break-all text-xs text-wha-muted">Opens {saved.link}</p> : null}
          </div>
          <div>
            <KV k="Sent by">{saved.channels.map((c) => CHANNEL_LABEL[c]).join(" and ")}</KV>
            <KV k="To">
              {AUDIENCE_LABEL[saved.audience]}
              {saved.city ? ` in ${saved.city}` : ", everywhere"}
            </KV>
            <KV k={saved.status === "scheduled" ? "Scheduled for" : "Started"}>
              {dateTime(saved.status === "scheduled" ? saved.scheduled_at : (saved.started_at ?? saved.scheduled_at))}
            </KV>
            {saved.sent_at ? <KV k="Finished">{dateTime(saved.sent_at)}</KV> : null}
          </div>
          {saved.status !== "scheduled" && saved.status !== "cancelled" ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <StatBox k="People worked through" v={num(saved.counts.targeted)} />
                {saved.channels.includes("inbox_push") ? <StatBox k="App notices" v={num(saved.counts.inbox_sent)} /> : null}
                {saved.channels.includes("inbox_push") ? <StatBox k="Pushes" v={num(saved.counts.push_sent)} /> : null}
                {saved.channels.includes("email") ? <StatBox k="Emails" v={num(saved.counts.emails_sent)} /> : null}
                <StatBox k="Got nothing" v={num(saved.counts.skipped)} />
              </div>
              <p className="m-0 text-xs leading-5 text-wha-muted">
                {resultText(saved)} Opens, clicks and bookings from a campaign are not tracked.
              </p>
            </>
          ) : null}
        </>
      ) : step === "confirm" ? (
        <>
          <Notice tone="amber">
            {when
              ? `Schedule “${title.trim()}” for ${dateTime(when.toISOString())}? It goes to whoever is in the audience at that time; today that is ${num(sendCount)} ${sendCount === 1 ? "person" : "people"}.`
              : `Send “${title.trim()}” now to ${num(sendCount)} ${sendCount === 1 ? "person" : "people"}? Once it starts it can’t be recalled.`}
          </Notice>
          <ReachBox reach={reach.data} loading={reach.isFetching} failed={reach.isError} channels={channels} />
          {reach.data && people === 0 ? (
            <p className="m-0 text-[13px] font-semibold text-[#8A5200]">Nobody is in this audience right now, so there is nothing to send.</p>
          ) : null}
          <div className="rounded-xl border border-[#E8EDF5] p-3.5">
            <p className="m-0 text-sm font-bold text-wha-navy">{messageTitle.trim()}</p>
            <p className="m-0 mt-1 whitespace-pre-line text-sm leading-5 text-wha-ink-2">{messageBody.trim()}</p>
            {link.trim() ? <p className="m-0 mt-1.5 break-all text-xs text-wha-muted">Opens {link.trim()}</p> : null}
          </div>
          <p className="m-0 text-xs leading-5 text-wha-muted">
            {channels.includes("email")
              ? "Each email names What’s Happening Australia as the sender and ends with an unsubscribe link. "
              : ""}
            This is recorded in the audit log under your name.
          </p>
        </>
      ) : (
        <>
          <Field label="Campaign name" hint="Only admins see this.">
            <input value={title} maxLength={LIMITS.title} onChange={(e) => setTitle(e.target.value)} className={inputCls} />
          </Field>

          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-semibold text-wha-ink-2">How to send it</span>
            <div role="group" aria-label="How to send it" className="flex flex-wrap gap-2">
              {(Object.keys(CHANNEL_LABEL) as Channel[]).map((c) => {
                const on = channels.includes(c);
                return (
                  <button
                    key={c}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => toggleChannel(c)}
                    className={cn(
                      "h-[34px] rounded-full border-[1.5px] px-3 text-[13px] font-semibold transition-colors",
                      on ? "border-wha-navy bg-wha-navy text-white" : "border-wha-line bg-white text-wha-navy hover:border-wha-line-2",
                      focusRing,
                    )}>
                    {CHANNEL_LABEL[c]}
                  </button>
                );
              })}
            </div>
          </div>

          <ChoiceChips<Audience>
            label="Who to send it to"
            options={[
              { value: "customers", label: AUDIENCE_LABEL.customers },
              { value: "business_owners", label: AUDIENCE_LABEL.business_owners },
            ]}
            value={audience}
            onChange={setAudience}
          />
          <Field label="City (optional)" hint="Only people whose account has this city. Leave empty for everywhere.">
            <input value={city} maxLength={LIMITS.city} onChange={(e) => setCity(e.target.value)} className={inputCls} />
          </Field>
          {audience ? <ReachBox reach={reach.data} loading={reach.isFetching} failed={reach.isError} channels={channels} /> : null}

          <Field label="Message title" hint={<Count value={messageTitle} max={LIMITS.message_title} />}>
            <input value={messageTitle} onChange={(e) => setMessageTitle(e.target.value)} className={inputCls} />
          </Field>
          <Field
            label="Message"
            hint={
              <>
                <Count value={messageBody} max={LIMITS.message_body} />. Kept short so it fits a phone notification. The email uses the same
                words.
              </>
            }>
            <textarea rows={4} value={messageBody} onChange={(e) => setMessageBody(e.target.value)} className={inputCls} />
          </Field>
          <Field
            label="Link (optional)"
            hint="A path inside WHA that starts with /, such as /deals. The app notice opens it in the app; the email opens it on the website. Check it works in both.">
            <input value={link} maxLength={LIMITS.link} placeholder="/deals" onChange={(e) => setLink(e.target.value)} className={inputCls} />
          </Field>

          <ChoiceChips<"now" | "later">
            label="When"
            options={[
              { value: "now", label: "Send now" },
              { value: "later", label: "Schedule for later" },
            ]}
            value={timing}
            onChange={setTiming}
          />
          {timing === "later" ? (
            <Field label="Date and time" hint="In your own time zone. Scheduled campaigns go out within 15 minutes of this time.">
              <input type="datetime-local" value={laterAt} onChange={(e) => setLaterAt(e.target.value)} className={inputCls} />
            </Field>
          ) : null}

          {problem && (title || messageTitle || messageBody) ? <p className="m-0 text-[13px] text-wha-ink-2">{problem}</p> : null}
          {ready && !whenOk ? <p className="m-0 text-[13px] text-wha-ink-2">Choose a date and time.</p> : null}
        </>
      )}
    </Drawer>
  );
}
