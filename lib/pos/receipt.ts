/** A GST-registered seller with an ABN gives a tax invoice; anyone else a receipt. */
export const receiptTitle = (o: { seller: { gst_registered: boolean; abn: string } }) => (o.seller.gst_registered && o.seller.abn ? "Tax invoice" : "Receipt");
