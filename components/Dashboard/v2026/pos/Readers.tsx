"use client";
// Setting up Stripe card readers for this register.
import { useCallback, useState } from "react";
import { READER_FEE_TEXT } from "@/lib/pos/readerFee";
import { Btn, BtnLink, Drawer, Notice, Pill, Section, TableCard, td, th, theadRow, tr } from "../ui";
import { type PosReaderItem, type PosReaders, useAddReader, useReaders, useRemoveReader } from "./api";
import { Field } from "./parts";

const DEVICE: Record<string, string> = {
  bbpos_wisepos_e: "WisePOS E",
  simulated_wisepos_e: "Simulated reader",
  simulated_stripe_s700: "Simulated reader",
  stripe_s700: "Stripe Reader S700",
  stripe_s710: "Stripe Reader S710",
  stripe_t600: "Stripe Reader T600",
};
const STATES = ["ACT", "NSW", "NT", "QLD", "SA", "TAS", "VIC", "WA"];

export function Readers() {
  const { data, isLoading, error } = useReaders();
  const [dialog, setDialog] = useState<"add" | PosReaderItem | null>(null);
  const close = useCallback(() => setDialog(null), []);
  if (isLoading) return <span role="status" aria-label="Loading card readers" className="block h-64 animate-pulse rounded-2xl bg-[#E2E9F5]" />;
  if (!data) return <Notice tone="red">We couldn’t load your card readers. {error?.message}</Notice>;
  return (
    <div className="flex flex-col gap-5">
      {data.test_mode ? <Notice>Practice mode: WHA is using Stripe’s test key, so no real cards are charged here.</Notice> : null}
      <Section title="Take cards on a WHA reader">
        <div className="flex flex-col gap-3 text-sm text-wha-ink-2">
          <p className="m-0">Send the amount from the register straight to a Stripe card reader, and refund to the card from here too.</p>
          <p className="m-0">
            WHA takes {READER_FEE_TEXT} from each payment. The rest goes to your own Stripe account and on to your bank, separately from your weekly WHA payouts. The fee isn’t returned on refunds.
          </p>
          {!data.ready ? (
            <Notice tone="amber" action={<BtnLink size="sm" href="/dashboard/payouts">Open payouts</BtnLink>}>
              {data.connected ? "Stripe needs more details before you can take cards." : "Set up payouts with Stripe first. The business owner needs to do this."}
            </Notice>
          ) : null}
        </div>
      </Section>
      {data.ready ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex-1 text-sm text-wha-muted">Works with Stripe Reader S700, S710, T600 and BBPOS WisePOS E.</span>
            <Btn variant="primary" onClick={() => setDialog("add")}>
              Add card reader
            </Btn>
          </div>
          <TableCard label="Card readers" empty={data.items.length ? undefined : "No card readers yet."}>
            <thead>
              <tr className={theadRow}>
                <th className={th}>Reader</th>
                <th className={th}>Type</th>
                <th className={th}>Status</th>
                <th className={th}>
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((r) => (
                <tr key={r.id} className={tr}>
                  <td className={`${td} font-semibold text-wha-navy`}>{r.label}</td>
                  <td className={td}>{DEVICE[r.device_type] ?? "Card reader"}</td>
                  <td className={td}>{r.online == null ? <Pill>Unknown</Pill> : r.online ? <Pill tone="green">Online</Pill> : <Pill tone="amber">Offline</Pill>}</td>
                  <td className={`${td} text-right`}>
                    <Btn size="sm" onClick={() => setDialog(r)} aria-label={`Remove ${r.label}`}>
                      Remove
                    </Btn>
                  </td>
                </tr>
              ))}
            </tbody>
          </TableCard>
        </>
      ) : null}
      {dialog === "add" ? <AddReader readers={data} onClose={close} /> : null}
      {dialog && dialog !== "add" ? <RemoveReader reader={dialog} onClose={close} /> : null}
    </div>
  );
}

function AddReader({ readers, onClose }: { readers: PosReaders; onClose: () => void }) {
  const add = useAddReader();
  const [f, setF] = useState({ registration_code: "", label: "", line1: "", city: "", state: "NSW", postal_code: "" });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const address = readers.needs_address;
  const ok = !!f.registration_code.trim() && !!f.label.trim() && (!address || (!!f.line1.trim() && !!f.city.trim() && /^\d{4}$/.test(f.postal_code.trim())));
  return (
    <Drawer
      open
      onClose={onClose}
      title="Add card reader"
      footer={
        <Btn variant="primary" type="submit" form="pos-reader" disabled={!ok || add.isPending}>
          {add.isPending ? "Adding…" : "Add reader"}
        </Btn>
      }>
      {add.isError ? <Notice tone="red">{add.error.message}</Notice> : null}
      <form
        id="pos-reader"
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok || add.isPending) return;
          const { registration_code, label, ...where } = f;
          add.mutate({ registration_code, label, address: address ? where : undefined }, { onSuccess: onClose });
        }}>
        <Field
          label="Code shown on the reader"
          autoComplete="off"
          autoCapitalize="none"
          value={f.registration_code}
          onChange={set("registration_code")}
          hint={readers.test_mode ? "In practice mode, use simulated-wpe." : "On the reader, open Settings and generate a pairing code."}
        />
        <Field label="Name" maxLength={60} placeholder="Front counter" value={f.label} onChange={set("label")} />
        {address ? (
          <fieldset className="m-0 flex flex-col gap-4 border-0 p-0">
            <legend className="mb-3 p-0 text-sm font-semibold text-wha-navy">Where you’ll use it</legend>
            <Field label="Street address" autoComplete="address-line1" maxLength={120} value={f.line1} onChange={set("line1")} />
            <Field label="Suburb or town" autoComplete="address-level2" maxLength={60} value={f.city} onChange={set("city")} />
            <div className="grid grid-cols-2 gap-4">
              <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-wha-ink-2">
                State
                <select value={f.state} onChange={set("state")} className="h-11 rounded-xl border-[1.5px] border-wha-line bg-white px-3 text-[15px] font-normal text-wha-navy">
                  {STATES.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <Field label="Postcode" inputMode="numeric" autoComplete="postal-code" maxLength={4} value={f.postal_code} onChange={set("postal_code")} />
            </div>
          </fieldset>
        ) : null}
      </form>
    </Drawer>
  );
}

function RemoveReader({ reader, onClose }: { reader: PosReaderItem; onClose: () => void }) {
  const remove = useRemoveReader();
  return (
    <Drawer
      open
      onClose={onClose}
      title={`Remove ${reader.label}?`}
      footer={
        <>
          <Btn onClick={onClose}>Keep it</Btn>
          <Btn variant="danger" disabled={remove.isPending} onClick={() => remove.mutate(reader.id, { onSuccess: onClose })}>
            {remove.isPending ? "Removing…" : "Remove reader"}
          </Btn>
        </>
      }>
      {remove.isError ? <Notice tone="red">{remove.error.message}</Notice> : null}
      <p className="m-0 text-sm text-wha-ink-2">This register won’t be able to use it any more. Past sales stay, and you can add the reader again with a new code.</p>
    </Drawer>
  );
}
