# Demand planning: data checks

## Open POs: source and comparison with Inventory > POs (31 Dec 2026)

### Which source feeds inbound
- Open PO (`openPo`, `openPoEta`, `openPoRaw`) comes ONLY from `production.Unicommerce_Purchase_Orders` (queries `po` and `po_lines`): `PendingQuantity` of lines with status APPROVED / CREATED / AMENDED, `UnitPrice > 1`, created in the last 180 days; the ETA is the earliest `DeliveryDate` of the valid lines.
- The stock snapshot's `OpenPurchase` column is read into the `stock_now` query (`open_po`) and summed into an internal `openPo` field, but that field is NOT used anywhere in the output (the payload field is `poSplit.openPo`). The two sources are never added together. Checked in `scripts/generate-demand-plan.mjs` (stockNow s.openPo is dead; line `openPo: poSplit.openPo`). `putaway` (received, not yet shelved) comes from the snapshot and is added separately in "inbound = putaway + open PO"; that is a different quantity.
- Result: inbound = one source (PO table, with ETA). No code change needed for the "never summed" rule.

### Comparison with the Inventory > POs page
The POs page (`/api/inward` mode `incoming`, `INCOMING_SQL` in `api/_inward_core.js`) reads the same table but with different rules. I ran that exact query read-only (0.07 GB) and compared per SKU with `summary.json.gz` (as of 29 Dec) and the snapshot `OpenPurchase` of 30 Dec. Page figure = ordered pieces minus GRN received per base PO + SKU, lines whose carton unit is "unclear" have no quantity on the page and are not counted here.

| SKU | Demand payload openPo | POs page pending | Snapshot OpenPurchase (not used) | Reason for the difference |
|---|---|---|---|---|
| FR-MDSCS-OLG-8 (many POs) | 4,765 (24 lines) | 748 (8 lines; 3 more lines have no qty, unit unclear) | 3,193 | Demand adds every copy of one order: `POAM2627/000390`, its `-1` copy and three `-RTD` copies (560 each at different ETAs) are all summed. The page counts one order line per base PO and takes ordered minus GRN received. |
| FR-HC-L | 4,830 | 83 | 73 | `POAM2627/001204` still shows 4,826 pending in the PO table, but the page shows 0 pending (GRN received covers the order, status "received in full, PO open"). Demand uses the PO table pending as is. |
| FR-INS-W | 1,111 | 360 | 910 | Demand includes 3 `RTDMHN-...` transfer POs (469 units), a 280-unit line already received on `001204`, and `POOPS` lines; the page excludes internal vendors and received quantities. Only `POAM2627/001966` (360, ETA 2027-01-31) matches. |
| FR-UNFP-M (several POs) | 5,748 (10 lines) | 58,532 (13 lines, 9 unclear) | 12,546 | The page takes the ordered quantity per line (max over copies) incl. very large lines; demand drops lines flagged suspect (placeholder / above max(2,000, 3 x 12-month units)). The page has no such check. |
| FR-BFSS-CG-S1 | 240 | 240 | 102 | Match. |
| FR-UCSC-B (snapshot differs) | 0 | 3,910 (5 in-house production POs) | 2,014 | In-house production POs have a unit price of 1 or less, which the demand query excludes (`UnitPrice > 1`); the page includes them. |

Whole-file comparison (SKUs with an open PO on either side, 2,362 SKUs): demand total 2,036,000 units, POs page 2,140,963, snapshot OpenPurchase 2,105,251; exactly equal on only 236 SKUs. Of 459 SKUs with a quantity on both sides (no unclear lines), demand is higher on 289, lower on 90, equal on 80. 917 SKUs have inbound only in the demand file and 151 only on the page.

### Why they differ (the demand file is the looser one)
1. Copies of one order are summed. One vendor order is entered once per destination facility, as `-RTD` and as `-1 ... -99` copies; the POs page counts it once (largest copy), demand adds all copies. This is the main reason for over-counting.
2. GRN already received is not subtracted. `PendingQuantity` in the PO table is not reduced for stock already received (page: ordered minus GRN from `unicommerce_grn_refined`).
3. Statuses and age: demand uses APPROVED + CREATED + AMENDED created within 180 days; the page uses APPROVED only, since 1 Apr 2025, so older still-open POs show on the page only.
4. Vendor / price filters: demand excludes `UnitPrice <= 1` (in-house production POs); the page excludes internal vendors, Vadgaon traceability and PKG SKUs, which demand does not.
5. Carton SKUs (`_RAW_PO<n>`): the page converts cartons to pieces and hides unclear lines; demand uses the raw pending quantity.
6. Suspect lines: demand drops placeholder / implausible quantities; the page does not.

### Recommendation (not applied, numbers unchanged)
Demand inbound is OVERSTATED where one order has several copies (up to about 6x on some SKUs), which makes Available, order quantity and "Can support push" optimistic. Proposed fix: take inbound per SKU from the same line rules as Inventory > POs (one line per base PO + SKU, ordered minus GRN, APPROVED only, internal vendors out) and keep the suspect-quantity check and ETA. This changes demand numbers, so it needs the owner's go.
