// The ONE headline AOV (decided 20 Dec 2026, Suraj):
//   AOV = (D2C gross + Amazon Seller Central gross) ÷ (D2C orders + Amazon SC orders), incl. GST.
// D2C = Shopify excluding International (chMap.Shopify: MyFrido + Mobility; International is its own chMap key).
// Amazon = Seller Central only, FBA + MFN as the Amazon tab shows them (amzSC.fulfillment). Vendor Central rows carry
// PO-style ids (AVCR…), not customer orders, and SC's ₹0 cancelled orders (4,316 in Nov 2026) are not in FBA + MFN.
// Built from fields every /api/bq-shaped payload already has (pnl-data, pnl-data-lastmonth, bq), so it does not wait for
// the dashboard branch fix/aov-definition (which moves the page's scopedAOV to the same definition).
// Returns null when either part is missing (e.g. a bq call filtered to one channel).
export function headlineAov(data) {
  const sh = data?.chMap?.Shopify;
  const fu = data?.amzSC?.fulfillment;
  if (!sh || !Array.isArray(fu)) return null;
  const sc = fu.reduce((t, x) => ({ rev: t.rev + (Number(x.rev) || 0), orders: t.orders + (Number(x.orders) || 0) }), { rev: 0, orders: 0 });
  const d2c = { rev: Number(sh.rev) || 0, orders: Number(sh.orders) || 0 };
  const orders = d2c.orders + sc.orders;
  if (!orders) return null;
  return { value: (d2c.rev + sc.rev) / orders, d2c, sc, scAov: sc.orders ? sc.rev / sc.orders : null };
}
const cr = v => `₹${(v / 1e7).toFixed(2)} Cr`;
const n = v => Math.round(v).toLocaleString('en-IN');
export const aovNote = a => `(D2C ${cr(a.d2c.rev)} + Amazon SC ${cr(a.sc.rev)}) ÷ (${n(a.d2c.orders)} + ${n(a.sc.orders)} orders); D2C = Shopify excl. International, Amazon = Seller Central only`;
