import { formatAbn } from "@/lib/platform-settings";
import { receiptTitle } from "@/lib/pos/receipt";
import type { PosOrderView } from "./pos";

// The emailed copy of a register receipt. Names come from people, so
// everything is escaped before it goes into the HTML.

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const aud = (c: number) => `${c < 0 ? "-" : ""}$${(Math.abs(c) / 100).toFixed(2)}`;

export function receiptEmail(o: PosOrderView) {
  const title = receiptTitle(o);
  const s = o.seller;
  const gst = o.gst_cents - o.refunds.reduce((n, r) => n + r.gst_cents, 0);
  const rows: [string, string, boolean?][] = [
    ...o.lines.map((l): [string, string] => [`${l.quantity > 1 ? `${l.quantity} x ` : ""}${l.name}${s.gst_registered && l.gst_free ? " (no GST)" : ""}`, aud(l.unit_cents * l.quantity)]),
    ...(o.discount_cents ? [["Discount", aud(-o.discount_cents)] as [string, string]] : []),
    ["Total", aud(o.total_cents), true],
    ...(o.rounding_cents ? [["Cash rounding", aud(o.rounding_cents)] as [string, string]] : []),
    ...o.payments.map((p): [string, string] => [p.method === "cash" ? "Paid in cash" : p.card?.last4 ? `Paid by card ending ${p.card.last4}${p.card.app_name ? `, ${p.card.app_name}` : ""}${p.card.aid ? `, AID ${p.card.aid}` : ""}` : "Paid by card", aud(p.amount_cents)]),
    ...o.refunds.map((r): [string, string] => [`Refunded ${r.method === "cash" ? "in cash" : "to card"}`, aud(-r.paid_out_cents)]),
    ...(s.gst_registered ? [["GST included", aud(gst)] as [string, string]] : []),
  ];
  const head = [s.name, s.abn ? `ABN ${formatAbn(s.abn)}` : "", s.address, s.phone].filter(Boolean);
  const [y, m, d] = o.date.split("-");
  const meta = `${title} #${o.number} · ${d}/${m}/${y} ${o.time_text}${o.customer_name ? ` · ${o.customer_name}` : ""}`;
  return {
    subject: `Your receipt from ${s.name.replace(/[\r\n]+/g, " ")}`,
    text: [...head, "", meta, "", ...rows.map(([k, v]) => `${k}: ${v}`)].join("\n"),
    html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#051E3A">
<h1 style="font-size:20px;margin:0 0 4px">${esc(head[0] ?? "")}</h1>
<p style="font-size:13px;color:#5B6B82;margin:0 0 16px">${head.slice(1).map(esc).join("<br>")}</p>
<p style="font-size:14px;margin:0 0 12px">${esc(meta)}</p>
<table style="width:100%;border-collapse:collapse;font-size:14px">${rows
      .map(([k, v, bold]) => `<tr${bold ? ' style="font-weight:bold"' : ""}><td style="padding:6px 0;border-top:1px solid #E8EDF5">${esc(k)}</td><td style="padding:6px 0;border-top:1px solid #E8EDF5;text-align:right">${v}</td></tr>`)
      .join("")}</table></div>`,
  };
}
