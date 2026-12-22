# Courier map (Standard vs SDD/NDD, brands, accounts)

Source of truth in code: `src/logistics/courierMap.js` (pure functions `brandOf`, `serviceTypeOf`, `classify`, `accountLabel`, table `KNOWN_ACCOUNTS`).
The same rule is written in SQL in `api/logistics.js` (`SDD_NDD_SQL`) so the API filter and the page agree. Tests: `courierMap.test.js`, `courierGroup.test.js`.

## Owner rules (applied exactly)

1. Look at ALL courier accounts, active and inactive.
2. **SDD/NDD** if ANY applies: the account name contains Air, Express, SDD, NDD, Same day, Next day or Hyperlocal; OR the courier is ElasticRun, Urban Bolt (UrbanBolt / Urbane Bolt), Skye Air or Blitz.
3. **Standard** = everything else (surface, heavy, large, B2C, reverse and other regular accounts).
4. Brands merge spelling variants: Delhivery / Delhivery NDD / DELHIVERY, Urban Bolt / Urbanbolt / Urbane Bolt, Skye Air / SkyAir / SKYE Air, Shadowfax / Shadofax / test, Bluedart / Bludart / Blue Dart.

How "contains" is read: as a whole word (letters on both sides do not count), checked on the raw ClickPost account code AND on the name Courier allocation shows for it. So `Bludart_Air` and `Bludart__Air_Etail_COD` match "Air"; `DELHIVERY EXPRESS TIER 2` matches "Express"; `Delhivery_HLD` is shown as "Delhivery Hyperlocal" and matches "Hyperlocal". `Safexpress` / `Safeexpress_*` contain the letters "express" only inside the brand name, so they are NOT matched and are flagged (see doubtful list).

## Data coverage (read this first)

* The cached Performance payload (`public/logistics-data*.json`, 1-20 Dec 2026) is grouped by courier group only (Bluedart, Delhivery, Delhivery NDD, ...). It has no account level and covers 30 days, not 2 years.
* The account level exists in two cached sources: Courier allocation (`public/alloc/overview.json`: 25 ClickPost accounts, shipments over the 12 months to 16 Dec 2026, includes inactive accounts) and the invoice ledger (`public/logistics-cost-data.json`: 10 courier names and 26 ledger account types, Jan-Nov 2026). The tables below use these. **A full 2-year volume per account was not run** (rule: dry runs only, no live BigQuery). The query is ready and dry-run (see the end).
* The API now returns the account level (`byAccount`, field `account` = ClickPost `account_code`) for any date range, so once it is live the page shows every account of the selected period.

## Every account -> brand -> type -> rule -> volume

| ClickPost account code | Shown as | Brand | Type | Rule that matched | Shipments, 12 months to 16 Dec 2026 | Last shipment | Flag |
|---|---|---|---|---|---:|---|---|
| Bluedart_b2c | Bluedart B2C | Bluedart | Standard | no SDD/NDD rule matched: Standard | 1,313,256 | 2026-12-16 (active) |  |
| Delhivery NDD | Delhivery NDD (express) | Delhivery | SDD/NDD | name has "NDD" | 160,131 | 2026-12-16 (active) |  |
| GoSwift Forward | Swift (forward) | Swift | Standard | no SDD/NDD rule matched: Standard | 149,247 | 2026-11-14 (inactive) |  |
| test | Shadowfax (forward) | Shadowfax | Standard | no SDD/NDD rule matched: Standard | 147,282 | 2026-12-16 (active) | CHECK |
| Elasticrun_sdd&ndd | ElasticRun SDD/NDD | ElasticRun | SDD/NDD | courier is ElasticRun | 146,075 | 2026-12-16 (active) |  |
| DELHIVERY SURFACE TIER 2 | Delhivery Surface T2 | Delhivery | Standard | no SDD/NDD rule matched: Standard | 95,868 | 2026-12-16 (active) |  |
| Bludart_Air | Bluedart Air | Bluedart | SDD/NDD | name has "Air" | 79,819 | 2026-12-16 (active) |  |
| Swift_NDD | Swift NDD (express) | Swift | SDD/NDD | name has "NDD" | 45,718 | 2026-11-14 (inactive) |  |
| SKYE Air | Skye Air | Skye Air | SDD/NDD | courier is Skye Air | 39,046 | 2026-10-08 (inactive) |  |
| Ekart - b2c | Ekart B2C | Ekart | Standard | no SDD/NDD rule matched: Standard | 37,978 | 2026-03-14 (inactive) |  |
| Bludart__Air_Etail_COD | Bluedart Air (COD) | Bluedart | SDD/NDD | name has "Air" | 37,972 | 2026-12-16 (active) |  |
| Urbanbolt | Urban Bolt | Urban Bolt | SDD/NDD | courier is Urban Bolt | 17,803 | 2026-10-06 (inactive) |  |
| Delhivery_heavy | Delhivery Heavy | Delhivery | Standard | no SDD/NDD rule matched: Standard | 13,520 | 2026-12-15 (active) |  |
| Swift Mobility | Swift Mobility | Swift | Standard | no SDD/NDD rule matched: Standard | 8,115 | 2026-11-14 (inactive) |  |
| Ekart_SPS | Ekart Large | Ekart | Standard | no SDD/NDD rule matched: Standard | 5,740 | 2026-05-02 (inactive) |  |
| Delhivery_HLD | Delhivery Hyperlocal | Delhivery | SDD/NDD | name has "Hyperlocal" | 4,960 | 2026-09-04 (inactive) | CHECK |
| Shadofax_NDD_Large | Shadowfax Large | Shadowfax | SDD/NDD | name has "NDD" | 3,553 | 2026-12-15 (active) | CHECK |
| Delhivery | Delhivery (heavy, misc) | Delhivery | Standard | no SDD/NDD rule matched: Standard | 2,464 | 2026-12-15 (active) | CHECK |
| Zippee | Zippee | Zippee | Standard | no SDD/NDD rule matched: Standard | 2,316 | 2026-02-06 (inactive) | CHECK |
| Shiprocket-Shopify | Shiprocket | Shiprocket | Standard | no SDD/NDD rule matched: Standard | 1,913 | 2026-06-23 (inactive) | CHECK |
| Elasticrun | ElasticRun (15 Jun bulk) | ElasticRun | SDD/NDD | courier is ElasticRun | 1,596 | 2026-06-15 (inactive) |  |
| Ekart larg SPS | Ekart Large (MPS) | Ekart | Standard | no SDD/NDD rule matched: Standard | 81 | 2026-06-15 (inactive) |  |
| Bluedart | Bluedart (old) | Bluedart | Standard | no SDD/NDD rule matched: Standard | 26 | 2025-12-03 (inactive) |  |
| DELHIVERY EXPRESS TIER 2 | Delhivery Express T2 | Delhivery | SDD/NDD | name has "Express" | 2 | 2026-06-18 (inactive) |  |
| Wareiq | WareIQ | WareIQ | Standard | no SDD/NDD rule matched: Standard | 1 | 2025-12-31 (inactive) |  |
| Bluedart_RVP | Bluedart Reverse | Bluedart | Standard | no SDD/NDD rule matched: Standard | not in the forward-B2C account list |  |  |
| Bluedart_b2b_MPS | Bluedart B2B MPS | Bluedart | Standard | no SDD/NDD rule matched: Standard | not in the forward-B2C account list |  |  |
| mobility bd | Bluedart B2B MPS (mobility) | Bluedart | Standard | no SDD/NDD rule matched: Standard | not in the forward-B2C account list |  |  |
| Bluedart Heavy RVP | Bluedart Heavy Reverse | Bluedart | Standard | no SDD/NDD rule matched: Standard | not in the forward-B2C account list |  |  |
| Delhivery-Reverse | Delhivery Reverse | Delhivery | Standard | no SDD/NDD rule matched: Standard | not in the forward-B2C account list |  |  |
| Delhivery Large- Reverse | Delhivery Reverse (large) | Delhivery | Standard | no SDD/NDD rule matched: Standard | not in the forward-B2C account list |  |  |
| Delhivery Large mOBILITY - Reverse | Delhivery Reverse (large mobility) | Delhivery | Standard | no SDD/NDD rule matched: Standard | not in the forward-B2C account list |  |  |
| Delhivery_RVP_Mobility | Delhivery Reverse (mobility) | Delhivery | Standard | no SDD/NDD rule matched: Standard | not in the forward-B2C account list |  |  |
| Shadofax Reverse Prime Small | Shadowfax Reverse (small) | Shadowfax | Standard | no SDD/NDD rule matched: Standard | not in the forward-B2C account list |  |  |
| Shadofax Reverse Prime large | Shadowfax Reverse (large) | Shadowfax | Standard | no SDD/NDD rule matched: Standard | not in the forward-B2C account list |  |  |
| Ekart_larg_RVP | Ekart Reverse (large) | Ekart | Standard | no SDD/NDD rule matched: Standard | not in the forward-B2C account list |  |  |
| GoSwift-Reverse | Swift Reverse | Swift | Standard | no SDD/NDD rule matched: Standard | not in the forward-B2C account list |  |  |
| swift_revers | Swift Reverse (old) | Swift | Standard | no SDD/NDD rule matched: Standard | not in the forward-B2C account list |  |  |
| Safexpress Sudhavadi | Safexpress Sudhavadi | Safexpress | Standard | no rule matched (letters "express" appear only inside a longer word) | not in the forward-B2C account list |  | CHECK |
| Safeexpress_heavy | Safexpress Heavy | Safexpress | Standard | no rule matched (letters "express" appear only inside a longer word) | not in the forward-B2C account list |  | CHECK |
| Safeexpress_mobility | Safexpress Mobility | Safexpress | Standard | no rule matched (letters "express" appear only inside a longer word) | not in the forward-B2C account list |  | CHECK |
| Safeexpress_talawade | Safexpress Talawade | Safexpress | Standard | no rule matched (letters "express" appear only inside a longer word) | not in the forward-B2C account list |  | CHECK |
| shiproket_RVP | Shiprocket Reverse | Shiprocket | Standard | no SDD/NDD rule matched: Standard | not in the forward-B2C account list |  |  |
| Self Reverse | Self-ship return | Self Reverse | Standard | no SDD/NDD rule matched: Standard | not in the forward-B2C account list |  | CHECK |
| (account code not visible) | Blitz (Formerly Grow Simplee) | Blitz | SDD/NDD | courier is Blitz | 1 (forward prepaid, 1-21 Dec 2026, Performance payload) | 2026-12 (pickup pending) | NEW courier |

### Ledger courier names (invoice ledger, Jan-Nov 2026, shipments billed)

| Ledger courier name | Brand | Type (courier level) | Rule | Billed shipments |
|---|---|---|---|---:|
| Bluedart | Bluedart | Standard | no SDD/NDD rule matched: Standard | 1,371,035 |
| Urbanbolt | Urban Bolt | SDD/NDD | courier is Urban Bolt | 17,939 |
| Bluedart B2B | Bluedart | Standard | no SDD/NDD rule matched: Standard | 5,068 |
| Swift | Swift | Standard | no SDD/NDD rule matched: Standard | 199,491 |
| Ekart | Ekart | Standard | no SDD/NDD rule matched: Standard | 10,859 |
| Shadowfax | Shadowfax | Standard | no SDD/NDD rule matched: Standard | 120,602 |
| Delhivery | Delhivery | Standard | no SDD/NDD rule matched: Standard | 275,787 |
| SkyAir | Skye Air | SDD/NDD | courier is Skye Air | 29,237 |
| Safexpress | Safexpress | Standard | no rule matched (letters "express" appear only inside a longer word) | 13,637 |
| ElasticRun | ElasticRun | SDD/NDD | courier is ElasticRun | 142,100 |

### Ledger account types (invoice ledger, Jan-Nov 2026): not ClickPost accounts, for reference only

| Ledger account type | Billed shipments |
|---|---:|
| Dart Plus | 730,362 |
| Surface | 446,549 |
| Bluedart_B2C | 309,377 |
| Express | 133,738 |
| NDD | 121,904 |
| SDD | 78,251 |
| Air | 73,995 |
| My Frido - Prime Small | 68,182 |
| Air Etail | 41,596 |
| R-NDD | 36,381 |
| SURFACE | 25,774 |
| RVP | 21,726 |
| EXPRESS | 21,309 |
| Regional NDD | 19,901 |
| My Frido - Prime Small(NDD) | 16,292 |
| Heavy | 8,785 |
| Prime Small | 8,584 |
| Large | 5,195 |
| SURFACETIER2 | 4,791 |
| Non Large | 4,196 |
| Intracity NDD | 2,558 |
| Prime Large | 1,860 |
| Bluedart_RVP | 1,561 |
| My Frido - Prime Large | 1,493 |
| B2B | 869 |
| HEAVY | 526 |


## Doubtful accounts (please confirm)

| Account | Why doubtful | Current verdict |
|---|---|---|
| `Safexpress Sudhavadi`, `Safeexpress_heavy`, `Safeexpress_mobility`, `Safeexpress_talawade` | Letters "express" appear inside the brand name Safexpress (heavy B2B freight, not an express product). A literal substring match would make all four SDD/NDD. | Standard (no rule matched, flagged) |
| `test` (shown as "Shadowfax (forward)") | Account named "test", no rule matches; Courier allocation classes it "express" but the owner's name rules do not. Carries 147,282 forward parcels in 12 months. | Standard |
| `Shadofax_NDD_Large` (shown "Shadowfax Large") | Name contains "NDD" so the rule makes it SDD/NDD, but Courier allocation classes it "heavy". Only 3,553 parcels. | SDD/NDD |
| `Delhivery_HLD` (shown "Delhivery Hyperlocal") | Code says HLD; the match is on the shown name "Hyperlocal". Inactive since 4 Sep 2026. | SDD/NDD |
| `Delhivery` (shown "Delhivery (heavy, misc)") | Catch-all account, mixed products. | Standard |
| `Zippee` | Courier allocation labels it hyperlocal ("Zippee HLD"); no owner rule names Zippee. Inactive since 6 Feb 2026. | Standard |
| `Shiprocket-Shopify` | Courier allocation classes it "express"; no owner rule matches. Inactive. | Standard |
| `Self Reverse` | Self-ship return, not a courier. | Standard |
| Delhivery NDD in the Performance data | The API tells it apart by AWB prefix 5448 (not by account); same parcels as account `Delhivery NDD`. | SDD/NDD |

Accounts that matched no rule and look ordinary (Bluedart_b2c, Delhivery Surface T2, Delhivery Heavy, Ekart accounts, Swift forward / mobility, reverse accounts, Wareiq, Bluedart old) are Standard and not flagged.

## Blitz finding

Blitz IS in the logistics data, under the courier name **"Blitz (Formerly Grow Simplee)"** (ClickPost `courier_partner`; "Grow Simplee" was its earlier name, so the map now treats both spellings as brand Blitz):

* Performance payload, 1-21 Dec 2026 (cached `logistics-data-forward.json`, `-forward-prepaid.json`, `-prepaid.json`, `logistics-data.json`): **1 forward prepaid shipment**, value Rs 1,000, drop Bangalore / Kolar (Karnataka), status pickup pending (not yet delivered). It sits in its own courier group, ahead of the other couriers it is lost among the 9 listed ones only because of its size.
* NOT found: in Courier allocation's 25 ClickPost accounts (12 months to 16 Dec 2026; the shipment was created after the 16 Dec fixture), in the invoice ledger (Jan-Nov 2026), or in the previous-period payload (20-30 Nov). So it is a brand-new courier: first shipment seen in December 2026, the account code is not visible in the cached payload (the new `byAccount` field will show it).
* Not covered: ClickPost data older than 12 months. The 2-year query below would confirm there is no earlier Blitz history; it was not run.

Rule applied: courier is Blitz -> SDD/NDD (JS and SQL).

## Query for the full 2 years (dry-run only, NOT run)

```sql
SELECT COALESCE(NULLIF(TRIM(account_code),''),'(none)') AS account, courier_partner, shipment_type,
  COUNT(DISTINCT awb) AS shipments, MIN(DATE(created_at)) AS first_seen, MAX(DATE(created_at)) AS last_seen
FROM `frido-429506.production.Clickpost_Shipment_Tracking_Report`
WHERE DATE(created_at) BETWEEN DATE_SUB(CURRENT_DATE(), INTERVAL 2 YEAR) AND CURRENT_DATE()
GROUP BY 1, 2, 3 ORDER BY shipments DESC
```

Dry run: 281,188,401 bytes (281 MB), read-only, one-off. Waiting for OK to run it; it also completes the Blitz check.
