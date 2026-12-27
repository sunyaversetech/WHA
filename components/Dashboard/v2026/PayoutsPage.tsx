"use client";
// Payouts (design: page "payouts"): money WHA sends to the bank.
// Data: .../earnings (server/lib/payouts.ts earningsView) and .../payouts
// (the Stripe payout account), owners and admins.
import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { type Earnings, useBusinessDetail, useEarnings, usePayoutAccount, useStripeDashboardLink } from "./api";
import { dateTime, dayLabel, money } from "./format";
import {
  Btn,
  ComingSoon,
  Drawer,
  DrawerStats,
  Notice,
  PageHeader,
  Pill,
  RowSkeleton,
  Section,
  StatGrid,
  StatTile,
  SubHeading,
  TableCard,
  td,
  th,
  theadRow,
  tr,
} from "./ui";

const PAYOUT_TONE: Record<string, ["green" | "blue" | "amber" | "grey", string]> = {
  paid: ["green", "Paid"],
  pending: ["blue", "Scheduled"],
  processing: ["blue", "On its way"],
  in_transit: ["blue", "On its way"],
  failed: ["amber", "Failed"],
  held: ["amber", "Held"],
};
const payoutPill = (s: string) => PAYOUT_TONE[s] ?? (["grey", s ? s[0].toUpperCase() + s.slice(1) : "—"] as const);

export default function PayoutsPage() {
  const { data: biz } = useBusinessDetail();
  const staff = biz?.role === "staff";
  const earnings = useEarnings(!!biz && !staff);
  const account = usePayoutAccount(!!biz && !staff);
  const dash = useStripeDashboardLink();
  const [openId, setOpenId] = useState<string | null>(null);

  const e = earnings.data;
  const acc = account.data?.payouts;
  const bank = acc?.bank ? `${acc.bank.bank_name ?? "Bank"} ·· ${acc.bank.last4}` : null;
  const loading = !biz || (!staff && earnings.isPending);
  const selected = e?.payouts.find((p) => p.id === openId) ?? null;

  const openStripe = () =>
    dash.mutate(undefined, {
      onSuccess: (d) => window.open(d.url, "_blank", "noopener"),
      onError: (err: Error) => toast.error(err.message),
    });

  if (staff) {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader title="Payouts" sub="Money WHA sends to your bank" />
        <Notice tone="amber">Payouts are for owners and admins of this business.</Notice>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Payouts"
        sub="Money WHA sends to your bank"
        actions={
          biz?.role === "owner" && acc?.connected ? (
            <Btn onClick={openStripe} disabled={dash.isPending}>
              <ExternalLink size={16} aria-hidden="true" />
              {dash.isPending ? "Opening…" : "Stripe dashboard"}
            </Btn>
          ) : null
        }
      />

      {earnings.isError ? <Notice tone="red">We couldn’t load your earnings. {(earnings.error as Error).message}</Notice> : null}
      {e && !e.payouts_set_up ? (
        <Notice tone="amber">
          Payouts aren’t set up yet. Connect your bank account in the WHA for Business app to get paid for bookings and tickets paid online.
        </Notice>
      ) : null}
      {acc?.action_required ? <Notice tone="amber">Stripe needs more details before it can keep sending payouts. Open the Stripe dashboard to finish.</Notice> : null}

      <StatGrid>
        <StatTile k="Next payout" loading={loading} v={e ? money(e.next_payout.amount, true) : "—"} sub={e ? `${dayLabel(e.next_payout.date)}${bank ? ` · ${bank}` : ""}` : ""} />
        <StatTile k="This week" loading={loading} v={e ? money(e.week.total, true) : "—"} sub="Paid in the app since Monday" />
        <StatTile k="Still to come" loading={loading} v={e ? money(e.pending, true) : "—"} sub="For paid bookings that haven’t happened yet" />
        <StatTile k="WHA fee" loading={loading} v={e ? `${e.fee_percent}%` : "—"} sub={e?.note ?? "Of money paid in the app"} />
      </StatGrid>

      <TableCard label="Payouts" empty={!loading && e && e.payouts.length === 0 ? "No payouts yet." : undefined}>
        <thead>
          <tr className={theadRow}>
            <th className={th}>Week</th>
            <th className={`${th} text-right`}>Paid online</th>
            <th className={`${th} text-right`}>WHA fee</th>
            <th className={`${th} text-right`}>Payout</th>
            <th className={th}>To</th>
            <th className={th}>Status</th>
            <th className={th}>
              <span className="sr-only">Open</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <RowSkeleton cols={7} rows={4} />
          ) : (
            (e?.payouts ?? []).map((p) => {
              const [tone, label] = payoutPill(p.status);
              return (
                <tr key={p.id} className={tr}>
                  <td className={`${td} font-semibold text-wha-navy`}>Week of {dayLabel(p.week)}</td>
                  <td className={`${td} text-right`}>{money(p.gross, true)}</td>
                  <td className={`${td} text-right`}>−{money(p.fee, true)}</td>
                  <td className={`${td} text-right font-semibold text-wha-navy`}>{money(p.amount, true)}</td>
                  <td className={td}>{bank ?? "—"}</td>
                  <td className={td}>
                    <Pill tone={tone}>{label}</Pill>
                  </td>
                  <td className={`${td} text-right`}>
                    <Btn size="sm" onClick={() => setOpenId(p.id)} aria-label={`Open payout for the week of ${dayLabel(p.week)}`}>
                      View
                    </Btn>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </TableCard>

      <Section title="Recent money in and out">
        {loading ? (
          <span className="block h-32 animate-pulse rounded-xl bg-[#E2E9F5]" />
        ) : !e || e.transactions.length === 0 ? (
          <p className="m-0 text-sm text-wha-muted">Nothing paid in the app yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col p-0">
            {e.transactions.map((t, i) => (
              <li key={t.at + i} className="flex items-center gap-3 border-b border-[#F0F3F8] py-2.5 last:border-0">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-sm font-semibold text-wha-navy">{t.title}</span>
                  <span className="text-xs text-wha-muted">
                    {t.sub} · {dateTime(t.at)}
                  </span>
                </span>
                <span className={`text-sm font-semibold ${t.amount < 0 ? "text-wha-muted" : "text-[#1C7A45]"}`}>
                  {t.amount < 0 ? "−" : "+"}
                  {money(Math.abs(t.amount), true)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <ComingSoon title="Statements and tax invoices">
        Downloadable payout statements and WHA fee tax invoices need a backend route that doesn’t exist yet.
      </ComingSoon>

      {selected ? <PayoutDrawer payout={selected} bank={bank} onClose={() => setOpenId(null)} /> : null}
    </div>
  );
}

function PayoutDrawer({ payout, bank, onClose }: { payout: Earnings["payouts"][number]; bank: string | null; onClose: () => void }) {
  const [tone, label] = payoutPill(payout.status);
  const other = Math.round((payout.gross - payout.fee - payout.amount) * 100) / 100;
  return (
    <Drawer
      open
      onClose={onClose}
      title={`Payout · week of ${dayLabel(payout.week)}`}
      avatar={
        <span aria-hidden="true" className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-[14px] bg-wha-navy font-display text-[17px] font-bold text-white">
          A$
        </span>
      }
      pill={<Pill tone={tone}>{label}</Pill>}
      subs={[bank ? `To ${bank}` : "", payout.paid_at ? `Paid ${dateTime(payout.paid_at)}` : ""]}
      footer={
        <Btn variant="primary" onClick={onClose}>
          Done
        </Btn>
      }>
      <DrawerStats
        items={[
          { k: "Payout", v: money(payout.amount, true) },
          { k: "Paid online", v: money(payout.gross, true) },
          { k: "WHA fee", v: money(payout.fee, true) },
          { k: "Status", v: label },
        ]}
      />
      <div className="flex flex-col gap-2">
        <SubHeading>Breakdown</SubHeading>
        {[
          { main: "Paid online", sub: "Bookings and tickets", right: money(payout.gross, true) },
          { main: "WHA fee", sub: "", right: `−${money(payout.fee, true)}` },
          ...(Math.abs(other) >= 0.01 ? [{ main: "Other adjustments", sub: "Refunds and points", right: `−${money(other, true)}` }] : []),
          { main: "Payout", sub: "", right: money(payout.amount, true) },
        ].map((it) => (
          <div key={it.main} className="flex items-center gap-3 rounded-xl border border-[#EDF0F6] px-3 py-2.5">
            <span className="flex flex-1 flex-col gap-0.5">
              <span className="text-sm font-semibold text-wha-navy">{it.main}</span>
              {it.sub ? <span className="text-xs text-wha-muted">{it.sub}</span> : null}
            </span>
            <span className="text-[13px] font-semibold text-wha-navy">{it.right}</span>
          </div>
        ))}
      </div>
    </Drawer>
  );
}
