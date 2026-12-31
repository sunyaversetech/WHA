"use client";
// Ringing up a sale: what's for sale on the left, the sale on the right.
import { useCallback, useMemo, useRef, useState } from "react";
import { Minus, Plus, X } from "lucide-react";
import { v4 as uuid } from "uuid";
import { parseMoney, posTotals, type PosDiscount } from "@/lib/pos/totals";
import { cn } from "@/lib/utils";
import { dayLabel } from "../format";
import { Btn, ChipChoice, Drawer, Notice, SearchBox, Section, Tabs } from "../ui";
import { type PosBooking, type PosCatalog, type CardPayment, type PosOrderView, type SaleLine, useOpenCardPayments, usePosBookings } from "./api";
import { cash, Check, Field, MoneyField, Row, stockNote } from "./parts";
import { CardPaymentDrawer } from "./CardPayment";
import { PayDrawer, SoldDrawer } from "./PayDrawer";

type CartLine =
  | { key: string; kind: "service" | "product"; id: string; quantity: number; /** Entered by the seller, for services without a set price. */ price?: number }
  | { key: string; kind: "custom"; name: string; price: number; gst_free: boolean; quantity: number }
  | { key: string; kind: "booking"; booking: PosBooking; quantity: 1 };

type Shown = { stock?: number | null; line: CartLine; name: string; unit_cents: number; gst_free: boolean; gone: boolean };
type View = "all" | "services" | "products" | "bookings";
type Service = PosCatalog["services"][number];

const bookingLine = (booking: PosBooking): CartLine => ({ key: `b-${booking.id}`, kind: "booking", booking, quantity: 1 });

export function Register({ catalog, firstBooking }: { catalog: PosCatalog; firstBooking: PosBooking | null }) {
  const bookings = usePosBookings();
  const [view, setView] = useState<View>("all");
  const [q, setQ] = useState("");
  const [cart, setCartState] = useState<CartLine[]>(() => (firstBooking ? [bookingLine(firstBooking)] : []));
  const [discount, setDiscountState] = useState<PosDiscount | null>(null);
  // One key per sale: pressing "Finish" again after a dropped connection finds the same sale.
  const [saleKey, setSaleKey] = useState(() => uuid());
  const [dialog, setDialog] = useState<null | "custom" | "discount" | "pay" | Service>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // A card payment from before this register was opened or reloaded.
  const leftOpen = useOpenCardPayments().data ?? [];
  const [resumed, setResumed] = useState<CardPayment | PosOrderView | null>(null);
  const onResumedPaid = useCallback((o: PosOrderView) => setResumed(o), []);
  const endResumed = useCallback(() => setResumed(null), []);
  const close = useCallback(() => setDialog(null), []);
  const saleRef = useRef<HTMLDivElement>(null);

  const setCart = (next: CartLine[]) => {
    setCartState(next);
    setSaleKey(uuid());
    setNotice(null);
  };
  const setDiscount = (d: PosDiscount | null) => {
    setDiscountState(d);
    setSaleKey(uuid());
  };
  const reset = useCallback(() => {
    setCartState([]);
    setDiscountState(null);
    setSaleKey(uuid());
  }, []);

  const addItem = (kind: "service" | "product", id: string, price?: number) => {
    const same = cart.find((l) => l.kind === kind && l.id === id && l.price === price);
    setCart(
      same
        ? cart.map((l) => (l === same ? { ...same, quantity: Math.min(999, same.quantity + 1) } as CartLine : l))
        : [...cart, { key: uuid(), kind, id, quantity: 1, price }],
    );
  };
  const addBooking = (b: PosBooking) => {
    if (cart.some((l) => l.kind === "booking")) {
      setNotice("Take payment for one booking at a time. Finish or remove the booking in this sale first.");
      return;
    }
    setCart([...cart, bookingLine(b)]);
  };
  const setQty = (key: string, quantity: number) =>
    setCart(quantity < 1 ? cart.filter((l) => l.key !== key) : cart.map((l) => (l.key === key ? ({ ...l, quantity: Math.min(999, quantity) } as CartLine) : l)));

  // Names and prices come from the catalog as it is now, as the server's do.
  const shown = useMemo<Shown[]>(() => {
    const services = new Map(catalog.services.map((s) => [s.id, s]));
    const products = new Map(catalog.products.map((p) => [p.id, p]));
    return cart.map((line) => {
      if (line.kind === "custom") return { line, name: line.name || "Custom amount", unit_cents: line.price, gst_free: line.gst_free, gone: false };
      if (line.kind === "booking") return { line, name: `${line.booking.service_name} · ${line.booking.customer_name}`, unit_cents: line.booking.due_cents, gst_free: false, gone: false };
      if (line.kind === "product") {
        const p = products.get(line.id);
        return { line, name: p?.name ?? "No longer for sale", unit_cents: p?.price_cents ?? 0, gst_free: !!p?.gst_free, gone: !p, stock: p?.stock };
      }
      const s = services.get(line.id);
      return { line, name: s?.name ?? "No longer for sale", unit_cents: (s?.open_price ? line.price : s?.price_cents) ?? 0, gst_free: false, gone: !s };
    });
  }, [cart, catalog]);

  const totals = posTotals(shown.map((s) => ({ unit_cents: s.unit_cents, quantity: s.line.quantity, gst_free: s.gst_free })), discount, catalog.gst_registered);
  const saleLines: SaleLine[] = shown.map(({ line: l, unit_cents }) =>
    l.kind === "custom"
      ? { kind: l.kind, name: l.name || undefined, unit_cents, quantity: l.quantity, gst_free: l.gst_free }
      : l.kind === "booking"
        ? { kind: l.kind, id: l.booking.id, quantity: 1 }
        : { kind: l.kind, id: l.id, unit_cents, quantity: l.quantity },
  );

  const needle = q.trim().toLowerCase();
  const match = (...xs: string[]) => !needle || xs.some((x) => x.toLowerCase().includes(needle));
  const services = view === "all" || view === "services" ? catalog.services.filter((s) => match(s.name, s.category)) : [];
  const products = view === "all" || view === "products" ? catalog.products.filter((p) => match(p.name, p.category)) : [];
  const due = (bookings.data ?? []).filter((b) => !cart.some((l) => l.kind === "booking" && l.booking.id === b.id));
  const dueShown = view === "all" || view === "bookings" ? due.filter((b) => match(b.service_name, b.customer_name, b.ref)) : [];
  const nothing = !services.length && !products.length && !dueShown.length;
  const count = cart.reduce((n, l) => n + l.quantity, 0);

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex min-w-0 flex-col gap-4">
        {dialog === null && !resumed
          ? leftOpen.map((p) => (
              <Notice
                key={p.id}
                tone="amber"
                action={
                  <Btn size="sm" onClick={() => setResumed(p)}>
                    Open it
                  </Btn>
                }>
                A {cash(p.amount_cents)} card payment is still open on {p.reader_label}.
              </Notice>
            ))
          : null}
        <div className="flex flex-wrap items-center gap-3">
          <SearchBox label="Search items and bookings" value={q} onChange={setQ} />
          <Btn onClick={() => setDialog("custom")}>
            <Plus size={16} aria-hidden="true" />
            Custom amount
          </Btn>
        </div>
        <Tabs
          label="What to sell"
          value={view}
          onSelect={setView}
          items={[
            { value: "all", label: "All" },
            { value: "bookings", label: "Bookings to pay", count: bookings.data ? due.length : null },
            { value: "services", label: "Services", count: catalog.services.length },
            { value: "products", label: "Products", count: catalog.products.length },
          ]}
        />
        {bookings.isError ? <Notice tone="amber">We couldn’t load today’s bookings. {bookings.error.message}</Notice> : null}
        {dueShown.length ? (
          <Group title="Bookings to pay">
            {dueShown.map((b) => (
              <Tile key={b.id} name={b.service_name} sub={`${b.customer_name} · ${b.time_text}`} price={cash(b.due_cents)} onClick={() => addBooking(b)} />
            ))}
          </Group>
        ) : null}
        {products.length ? (
          <Group title="Products">
            {products.map((p) => (
              <Tile key={p.id} name={p.name} sub={p.category} stock={stockNote(p)} price={cash(p.price_cents)} onClick={() => addItem("product", p.id)} />
            ))}
          </Group>
        ) : null}
        {services.length ? (
          <Group title="Services">
            {services.map((s) => (
              <Tile
                key={s.id}
                name={s.name}
                sub={s.category}
                price={s.open_price ? "Enter price" : cash(s.price_cents)}
                onClick={() => (s.open_price ? setDialog(s) : addItem("service", s.id))}
              />
            ))}
          </Group>
        ) : null}
        {nothing ? (
          <p className="m-0 rounded-2xl border border-dashed border-wha-line-2 bg-white p-8 text-center text-sm text-wha-muted">
            {needle ? `No results for “${q}”.` : view === "bookings" ? "No bookings to pay right now." : "Nothing here yet. You can still sell a custom amount."}
          </p>
        ) : null}
        {/* Below xl the sale is under the items: keep its total in reach. */}
        {cart.length ? (
          <Btn
            variant="primary"
            className="sticky bottom-4 z-10 h-12 w-full justify-between text-base shadow-[0_12px_32px_rgba(5,30,58,0.25)] xl:hidden"
            onClick={() => saleRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}>
            <span>
              View sale ({count})
            </span>
            <span className="tabular-nums">{cash(totals.total_cents)}</span>
          </Btn>
        ) : null}
      </div>

      <div ref={saleRef} className="scroll-mt-20 xl:sticky xl:top-24">
      <Section label="Current sale" className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <h2 className="m-0 flex-1 font-display text-lg font-bold text-wha-navy">Current sale</h2>
          {cart.length ? (
            <Btn size="sm" variant="ghost" onClick={() => (reset(), setNotice(null))}>
              Clear
            </Btn>
          ) : null}
        </div>
        {notice ? <Notice tone="amber">{notice}</Notice> : null}
        {shown.length ? (
          <ul className="m-0 flex list-none flex-col gap-3 p-0 xl:max-h-[42vh] xl:overflow-y-auto">
            {shown.map(({ line: l, name, unit_cents, gone, stock }) => (
              <li key={l.key} className="flex flex-col gap-1.5 border-b border-[#F0F3F8] pb-3">
                <div className="flex items-start gap-3 text-sm font-semibold text-wha-navy">
                  <span className="min-w-0 flex-1 break-words">{name}</span>
                  <span className="tabular-nums">{cash(unit_cents * l.quantity)}</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-wha-muted">
                  <span className="flex-1">
                    {gone ? <span className="text-[#B42318]">Remove this to continue</span> : l.kind === "booking" ? `${dayLabel(l.booking.date)} · ${l.booking.time_text}` : `${cash(unit_cents)} each`}
                    {!gone && stock != null && l.quantity > stock ? <span className="block text-[#8A5A00]">{stock > 0 ? `Only ${stock} in stock` : "Out of stock"} by our count</span> : null}
                  </span>
                  {l.kind === "booking" ? (
                    <Round label={`Remove ${name}`} onClick={() => setQty(l.key, 0)} icon={X} />
                  ) : (
                    <>
                      <Round label={l.quantity === 1 ? `Remove ${name}` : `One less ${name}`} onClick={() => setQty(l.key, l.quantity - 1)} icon={l.quantity === 1 ? X : Minus} />
                      <span className="min-w-6 text-center text-sm font-semibold text-wha-navy">{l.quantity}</span>
                      <Round label={`One more ${name}`} onClick={() => setQty(l.key, l.quantity + 1)} icon={Plus} />
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 py-6 text-center text-sm text-wha-muted">Tap an item to add it.</p>
        )}
        <div className="flex flex-col gap-1.5">
          {totals.discount_cents ? <Row k="Subtotal" v={cash(totals.subtotal_cents)} /> : null}
          {totals.discount_cents ? <Row k={discount?.type === "percent" ? `Discount (${discount.value}%)` : "Discount"} v={cash(-totals.discount_cents)} /> : null}
          <Row strong k="Total" v={cash(totals.total_cents)} />
          {catalog.gst_registered ? <Row k="GST included" v={cash(totals.gst_cents)} /> : null}
        </div>
        {catalog.can_manage && cart.length ? (
          <Btn variant="ghost" onClick={() => setDialog("discount")}>
            {discount ? "Change discount" : "Add discount"}
          </Btn>
        ) : null}
        <Btn variant="primary" className="h-[52px] w-full text-base" disabled={!cart.length || shown.some((s) => s.gone)} onClick={() => setDialog("pay")}>
          {cart.length ? `Take ${cash(totals.total_cents)}` : "Take payment"}
        </Btn>
        <span className="sr-only" role="status">
          {count} {count === 1 ? "item" : "items"}, {cash(totals.total_cents)}
        </span>
      </Section>
      </div>

      {resumed ? (
        "reader_label" in resumed ? (
          <CardPaymentDrawer key={resumed.id} first={resumed} onPaid={onResumedPaid} onCancelled={endResumed} />
        ) : (
          <SoldDrawer order={resumed} onClose={endResumed} />
        )
      ) : null}
      {dialog === "custom" ? (
        <PriceDrawer
          title="Custom amount"
          withName
          withGst={catalog.gst_registered}
          onClose={close}
          onAdd={(price, name, gst_free) => {
            setCart([...cart, { key: uuid(), kind: "custom", name, price, gst_free, quantity: 1 }]);
            close();
          }}
        />
      ) : null}
      {dialog && typeof dialog === "object" ? (
        <PriceDrawer
          title={dialog.name}
          hint={dialog.price_cents ? `Priced from ${cash(dialog.price_cents)}` : undefined}
          allowZero
          onClose={close}
          onAdd={(price) => {
            addItem("service", dialog.id, price);
            close();
          }}
        />
      ) : null}
      {dialog === "discount" ? (
        <DiscountDrawer
          current={discount}
          subtotal={totals.subtotal_cents}
          onClose={close}
          onSave={(d) => {
            setDiscount(d);
            close();
          }}
        />
      ) : null}
      {dialog === "pay" ? <PayDrawer saleKey={saleKey} lines={saleLines} discount={discount} total={totals.total_cents} onClose={close} onSold={reset} /> : null}
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2.5">
      <h2 className="m-0 font-label text-xs font-semibold uppercase tracking-[1.2px] text-wha-muted">{title}</h2>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 2xl:grid-cols-4">{children}</div>
    </section>
  );
}

function Tile({ name, sub, stock, price, onClick }: { name: string; sub?: string; stock?: ReturnType<typeof stockNote>; price: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[92px] flex-col gap-0.5 rounded-2xl border border-[#E8EDF5] bg-white p-3.5 text-left text-wha-navy transition-colors hover:border-wha-line-2 hover:bg-[#F7F9FE] active:bg-wha-ice-2 focus-visible:outline-2 focus-visible:outline-wha-blue">
      <span className="line-clamp-2 break-words text-sm font-semibold">{name}</span>
      {sub ? <span className="line-clamp-1 text-xs text-wha-muted">{sub}</span> : null}
      {stock ? <span className={cn("text-xs", stock.tone === "red" ? "text-[#B42318]" : stock.tone === "amber" ? "text-[#8A5A00]" : "text-wha-muted")}>{stock.text}</span> : null}
      <span className="mt-auto pt-1.5 text-sm font-bold tabular-nums">{price}</span>
    </button>
  );
}

function Round({ label, onClick, icon: Icon }: { label: string; onClick: () => void; icon: typeof Plus }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="flex h-9 w-9 items-center justify-center rounded-full border border-wha-line bg-white text-wha-navy hover:bg-[#F2F5FA] focus-visible:outline-2 focus-visible:outline-wha-blue">
      <Icon size={15} aria-hidden="true" />
    </button>
  );
}

function PriceDrawer({
  title,
  hint,
  withName,
  withGst,
  allowZero,
  onClose,
  onAdd,
}: {
  title: string;
  hint?: string;
  withName?: boolean;
  withGst?: boolean;
  allowZero?: boolean;
  onClose: () => void;
  onAdd: (price: number, name: string, gstFree: boolean) => void;
}) {
  const [price, setPrice] = useState("");
  const [name, setName] = useState("");
  const [gstFree, setGstFree] = useState(false);
  const cents = parseMoney(price);
  const ok = cents != null && cents <= 10_000_000 && (allowZero || cents > 0);
  return (
    <Drawer
      open
      onClose={onClose}
      title={title}
      footer={
        <Btn variant="primary" type="submit" form="pos-price" disabled={!ok}>
          Add to sale
        </Btn>
      }>
      <form
        id="pos-price"
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) onAdd(cents, name.trim(), gstFree);
        }}>
        <MoneyField label="Price (A$)" hint={hint} value={price} onChange={(e) => setPrice(e.target.value)} error={price.trim() && !ok ? "Enter a price, like 12.50" : null} />
        {withName ? <Field label="What is it? (optional)" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /> : null}
        {withGst ? <Check label="No GST on this item" checked={gstFree} onChange={setGstFree} /> : null}
      </form>
    </Drawer>
  );
}

function DiscountDrawer({ current, subtotal, onClose, onSave }: { current: PosDiscount | null; subtotal: number; onClose: () => void; onSave: (d: PosDiscount | null) => void }) {
  const [type, setType] = useState<PosDiscount["type"]>(current?.type ?? "percent");
  const [value, setValue] = useState(current ? (current.type === "percent" ? String(current.value) : (current.value / 100).toFixed(2)) : "");
  const pct = /^\d{1,3}(\.\d{1,2})?$/.test(value.trim()) ? Number(value) : null;
  const n = type === "percent" ? (pct != null && pct <= 100 ? pct : null) : parseMoney(value);
  const ok = n != null && n > 0 && (type === "percent" || n <= subtotal);
  return (
    <Drawer
      open
      onClose={onClose}
      title="Discount"
      footer={
        <>
          {current ? <Btn onClick={() => onSave(null)}>Remove discount</Btn> : null}
          <Btn variant="primary" type="submit" form="pos-discount" disabled={!ok}>
            Apply
          </Btn>
        </>
      }>
      <form
        id="pos-discount"
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) onSave({ type, value: n });
        }}>
        <ChipChoice
          label="Take off"
          value={type}
          onChange={(t) => {
            setType(t);
            setValue("");
          }}
          options={[
            { value: "percent", label: "A percentage" },
            { value: "amount", label: "An amount" },
          ]}
        />
        <MoneyField
          label={type === "percent" ? "Percent off" : "Amount off (A$)"}
          placeholder={type === "percent" ? "10" : "0.00"}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          error={value.trim() && !ok ? (type === "percent" ? "Enter a percentage up to 100" : `Enter an amount up to ${cash(subtotal)}`) : null}
        />
      </form>
    </Drawer>
  );
}
