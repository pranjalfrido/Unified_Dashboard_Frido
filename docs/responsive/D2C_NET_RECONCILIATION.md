# D2C net revenue: why the headline and the Sub-channels table differ (P2A-02)

Status: **no headline changed.** Suraj decides which pipeline is "the D2C net". Until then the Sub-channels table carries a labelled row, "Reconciling difference (net basis)", so its Net total equals the headline.

Range: 1 to 19 Dec 2026, the cached default range, new layout, Sales > D2C. Every number below was produced by running the page's own code (`src/sales/desktop/channelView.js`: `channelTotals`, `d2cSubTotals`, `entityRows`) on the payload the page holds, with `.laptop/_u_recon.mjs`. Cr = crore (10,000,000). The earlier audit read 1 to 18 Dec (gap 0.31 Cr); on 1 to 19 Dec it is 0.29 Cr.

## 1. One table, one range

| | Gross incl. GST | Return % (resolved) | Net revenue (ex GST) | Net as % of gross |
|---|---|---|---|---|
| **D2C headline tile** (chMap "Shopify" row) | 18.03 Cr | 19.84% | **12.89 Cr** | 71.5% |
| MyFrido (row and sub-tab tile) | 16.60 Cr | 19.96% | 11.78 Cr | 71.0% |
| Mobility (row and sub-tab tile) | 1.43 Cr | 18.44% | 0.81 Cr | 56.9% |
| Sub-channels table, sum of the two rows | 18.03 Cr | 19.84% (weighted) | 12.60 Cr | 69.9% |
| **Gap: headline minus table** | 0.00 Cr (₹9,730) | same | **+0.29 Cr** (₹29,42,602) | |

The Return % columns agree (the weighted 19.84% is the headline). Gross agrees to ₹9,730 (orders in neither named sub-channel). **The whole gap is in Net.**

## 2. The 0.29 Cr gap, line by line

| # | Term | Cr | What it is |
|---|---|---|---|
| 1 | Mobility net override | **+0.2938** | The Mobility row does not use the formula. It uses a manager-defined sum (`api/bq.js` line 1942-1944, query `mobilityNetCalc`): ex-GST selling price of Mobility-category rows whose FinancialStatus x Order_Status is on a whitelist (paid or part-paid and Delivered, Dispatched or Exchange, or blank status; no refunds, no exchange orders). That gives **0.8145 Cr**. The formula would give 1.1083 Cr. The override is 0.2938 Cr lower. |
| 2 | Everything else | +0.0005 (₹4,850) | The headline applies the formula once to all of D2C (gross, returns and ex-GST ratio of the whole channel); the table applies it per sub-channel. The channel carries ₹9,730 of gross and ₹9,601 of ex-GST value that is in neither named row, and the blended ex-GST ratio is not the mix of the two. |
| | **Total** | **0.2943** | = 12.8916 − 12.5974 |

So the gap is the manager override for Mobility (99.8% of it), not a return-basis difference: the return rates and the return rupees tie exactly (35.78 Cr in total, difference ₹0.0000001).

The formula used by the headline and by MyFrido: **net = (gross − resolved returns) x (ex-GST revenue ÷ gross)**. For the headline that is (18.031 − 3.578) x 0.8919 = 12.89 Cr. For MyFrido (16.598 − 3.314) x 0.8870 = 11.78 Cr. For Mobility the formula would be (1.432 − 0.264) x 0.9490 = 1.108 Cr; the page shows the override 0.8145 Cr.

### The other net rules in the code, for reference

| Rule | Where | D2C total |
|---|---|---|
| Headline (channel level, resolved returns) | `chMap.Shopify.netRev` | 12.89 Cr |
| Table and sub-tab tiles (per sub-channel, resolved returns, Mobility override) | `d2cSubTotals` | 12.60 Cr |
| Old Sub-channels table before P2A-01 (booked returns `subChannelMap[x].netCalc`, no override; MyFrido 12.46 Cr, Mobility 1.17 Cr) | `entityRows` before 76b55957 | 13.63 Cr |
| Old D2C tab, channel-wide booked returns (`shopify.netCalc.netRev`) | old layout | 13.63 Cr |

The booked basis counts only returns already posted (13.1% of gross); the resolved basis adds the expected returns on the last 15 days (19.8%), which is why it is about 0.7 Cr lower.

## 3. Why net looks "above gross", and why MyFrido's net looks close to its gross

Net revenue cannot exceed gross by construction: gross is incl. GST and before returns; net takes returns off and removes GST. On this range D2C gross is 18.03 Cr and net 12.89 Cr. I could not reproduce "D2C net 12.80 above gross 12.56" as a net-vs-gross pair. The nearest figures are the headline net (12.89 Cr; 12.80 on 1 to 18 Dec) and the Sub-channels table's **net** total (12.60 Cr; 12.49 to 12.56 Cr on the earlier range). So the 12.56 Cr that sits below the headline is the table's Net total, not a gross figure; the headline is above it by exactly the gap in section 2. If a screen showed a Gross column next to those, please send the date range and tab.

MyFrido at a 20% return, step by step (Cr):
- Gross incl. GST 16.60
- minus resolved returns 3.31 (19.96%) = 13.28
- minus GST (ex-GST ratio 88.7%) 1.50 = **11.78 net**

So MyFrido net is 71% of gross: a 20% return takes about 3.3 Cr and GST takes another 1.5 Cr. It is not "near" gross: 11.78 is near the table's whole Net total (12.60), which is the likely source of the comparison. Mobility: 1.43 gross, 0.26 returns, 0.06 GST, 1.11 by formula, 0.81 with the override.

## 4. What is on screen now

Sub-channels table, D2C Overall only: new muted row "Reconciling difference (net basis)" (hover for the explanation). Net view and the Net rev column carry +0.29 Cr there; Revenue, share, orders, AOV, return % show "—"; the Total row's Net now equals the headline. No other number changed. D2C MyFrido and Mobility sub-tabs show no such row.

## 5. Decision for Suraj

- **A.** Keep the headline as the channel-level figure and leave the reconciling row (current state), or
- **B.** Make the headline the sum of the sub-channel nets (12.60 Cr): then the Mobility override moves into the headline and Overview, P&L and NavAI D2C net follow; or
- **C.** Apply the manager rule to the headline channel net as well (the headline falls by the same 0.29 Cr as B, but through the channel formula).
