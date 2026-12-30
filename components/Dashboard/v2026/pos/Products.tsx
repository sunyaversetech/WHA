"use client";
// The products a business sells at its register, and whether it charges GST.
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { formatAbn } from "@/lib/platform-settings";
import { parseMoney } from "@/lib/pos/totals";
import { usePatchBusiness } from "../api";
import { Btn, BtnLink, Drawer, Notice, Section, TableCard, td, th, theadRow, tr } from "../ui";
import { type PosCatalog, type PosProductItem, useCatalogRefresh, useProductMutations } from "./api";
import { cash, Check, Field, MoneyField } from "./parts";

export function Products({ catalog }: { catalog: PosCatalog }) {
  const [edit, setEdit] = useState<PosProductItem | "new" | null>(null);
  const close = useCallback(() => setEdit(null), []);
  const patch = usePatchBusiness();
  const refresh = useCatalogRefresh();
  return (
    <div className="flex flex-col gap-5">
      <Section title="GST">
        <div className="flex flex-col gap-3">
          <Check
            label="This business is registered for GST"
            checked={catalog.gst_registered}
            disabled={patch.isPending}
            onChange={(gst_registered) => patch.mutate({ gst_registered }, { onSuccess: () => refresh(), onError: (e) => toast.error(e.message) })}
          />
          <span className="text-[13px] text-wha-muted">
            Prices always include GST. When this is on, receipts show the GST in each sale{catalog.abn ? ` under ABN ${formatAbn(catalog.abn)}` : ""}.
          </span>
          {catalog.gst_registered && !catalog.abn ? (
            <Notice tone="amber" action={<BtnLink size="sm" href="/dashboard/settings">Open settings</BtnLink>}>
              Add your ABN so your receipts can be tax invoices.
            </Notice>
          ) : null}
        </div>
      </Section>
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex-1 text-sm text-wha-muted">Your services are on the register already. Add the products you sell here.</span>
        <Btn variant="primary" onClick={() => setEdit("new")}>
          Add product
        </Btn>
      </div>
      <TableCard label="Products" empty={catalog.products.length ? undefined : "No products yet."}>
        <thead>
          <tr className={theadRow}>
            <th className={th}>Product</th>
            <th className={th}>Category</th>
            <th className={th}>GST</th>
            <th className={`${th} text-right`}>Price</th>
            <th className={th}>
              <span className="sr-only">Edit</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {catalog.products.map((p) => (
            <tr key={p.id} className={tr}>
              <td className={`${td} font-semibold text-wha-navy`}>{p.name}</td>
              <td className={td}>{p.category || "—"}</td>
              <td className={td}>{p.gst_free ? "No GST" : "Included"}</td>
              <td className={`${td} text-right tabular-nums`}>{cash(p.price_cents)}</td>
              <td className={`${td} text-right`}>
                <Btn size="sm" onClick={() => setEdit(p)} aria-label={`Edit ${p.name}`}>
                  Edit
                </Btn>
              </td>
            </tr>
          ))}
        </tbody>
      </TableCard>
      {edit ? <ProductDrawer key={edit === "new" ? "new" : edit.id} product={edit === "new" ? null : edit} onClose={close} /> : null}
    </div>
  );
}

function ProductDrawer({ product, onClose }: { product: PosProductItem | null; onClose: () => void }) {
  const { save, remove } = useProductMutations();
  const [name, setName] = useState(product?.name ?? "");
  const [price, setPrice] = useState(product ? (product.price_cents / 100).toFixed(2) : "");
  const [category, setCategory] = useState(product?.category ?? "");
  const [gstFree, setGstFree] = useState(product?.gst_free ?? false);
  const [confirming, setConfirming] = useState(false);
  const cents = parseMoney(price);
  const priceOk = cents != null && cents <= 10_000_000;
  const busy = save.isPending || remove.isPending;
  const error = save.error ?? remove.error;
  return (
    <Drawer
      open
      onClose={onClose}
      title={product ? "Edit product" : "Add product"}
      footer={
        <>
          {product ? (
            <Btn variant="danger" disabled={busy} onClick={() => (confirming ? remove.mutate(product.id, { onSuccess: onClose }) : setConfirming(true))}>
              {confirming ? "Yes, remove it" : "Remove"}
            </Btn>
          ) : null}
          <Btn variant="primary" type="submit" form="pos-product" disabled={busy || !name.trim() || !priceOk}>
            {save.isPending ? "Saving…" : "Save"}
          </Btn>
        </>
      }>
      {error ? <Notice tone="red">{error.message}</Notice> : null}
      {confirming ? <Notice tone="amber">Remove this from the register? Past sales keep it.</Notice> : null}
      <form
        id="pos-product"
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (priceOk && name.trim() && !busy) save.mutate({ productId: product?.id ?? null, input: { name: name.trim(), price_cents: cents, category: category.trim(), gst_free: gstFree } }, { onSuccess: onClose });
        }}>
        <Field label="Name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        <MoneyField label="Price (A$)" value={price} onChange={(e) => setPrice(e.target.value)} error={price.trim() && !priceOk ? "Enter a price, like 12.50" : null} hint="Including GST, if you charge it." />
        <Field label="Category (optional)" maxLength={40} value={category} onChange={(e) => setCategory(e.target.value)} />
        <Check label="No GST on this item" checked={gstFree} onChange={setGstFree} />
      </form>
    </Drawer>
  );
}
