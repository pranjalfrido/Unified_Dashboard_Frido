# Courier map (Standard vs SDD/NDD, brands, accounts)

Source of truth in code: `src/logistics/courierMap.js` (pure functions `brandOf`, `serviceTypeOf`, `classify`, `accountLabel`, table `KNOWN_ACCOUNTS`).
The same rule is written in SQL in `api/logistics.js` (`SDD_NDD_SQL`) so the API filter and the page agree. Tests: `courierMap.test.js`, `courierGroup.test.js`.

## Owner rules (applied exactly)

1. Look at ALL courier accounts, active and inactive.
2. **SDD/NDD** if ANY applies: the account name contains Air, Express, SDD, NDD, Same day, Next day or Hyperlocal; OR the courier is ElasticRun, Urban Bolt (UrbanBolt / Urbane Bolt), Skye Air or Blitz.
3. **Standard** = everything else (surface, heavy, large, B2C, reverse and other regular accounts).
4. Brands merge spelling variants: Delhivery / Delhivery NDD / DELHIVERY, Urban Bolt / Urbanbolt / Urbane Bolt, Skye Air / SkyAir / SKYE Air, Shadowfax / Shadofax / test, Bluedart / Bludart / Blue Dart.

How "contains" is read: as a whole word (letters on both sides do not count), checked on the raw ClickPost account code AND on the name Courier allocation shows for it. So `Bludart_Air` and `Bludart__Air_Etail_COD` match "Air"; `DELHIVERY EXPRESS TIER 2` matches "Express"; `Delhivery_HLD` is shown as "Delhivery Hyperlocal" and matches "Hyperlocal". `Safexpress` / `Safeexpress_*` contain the letters "express" only inside the brand name: owner decision 22 Dec, Standard (brand name, not a service type).

## Data coverage (read this first)

* The cached Performance payload (`public/logistics-data*.json`, 1-20 Dec 2026) is grouped by courier group only (Bluedart, Delhivery, Delhivery NDD, ...). It has no account level and covers 30 days, not 2 years.
* The account level exists in two cached sources: Courier allocation (`public/alloc/overview.json`: 25 ClickPost accounts, shipments over the 12 months to 16 Dec 2026, includes inactive accounts) and the invoice ledger (`public/logistics-cost-data.json`: 10 courier names and 26 ledger account types, Jan-Nov 2026). The tables below use these. The full 2-year volume per account was run once (22 Dec 2026, read-only, 281 MB); the table below uses it.
* The API now returns the account level (`byAccount`, field `account` = ClickPost `account_code`) for any date range, so once it is live the page shows every account of the selected period.

## Every account -> brand -> type -> rule -> volume (2 years to 22 Dec 2026, from the one-time listing)

| ClickPost account code | Shown as | Brand | Type | Rule / decision | Shipments, 2 years | First month | Last month | Status | Flag |
|---|---|---|---|---|---:|---|---|---|---|
| Bluedart_b2c | Bluedart B2C | Bluedart | Standard | no SDD/NDD rule matched: Standard | 2,027,987 | 2024-12 (window start) | 2026-12 | active |  |
| GoSwift Forward | Swift (forward) | Swift | Standard | no SDD/NDD rule matched: Standard | 511,198 | 2024-12 (window start) | 2026-11 | inactive |  |
| Delhivery-Reverse | Delhivery Reverse | Delhivery | Standard | no SDD/NDD rule matched: Standard | 239,258 | 2025-04 | 2026-12 | active |  |
| Delhivery NDD | Delhivery NDD (express) | Delhivery | SDD/NDD | name has "NDD" | 177,813 | 2026-05 | 2026-12 | active |  |
| Elasticrun_sdd&ndd | ElasticRun SDD/NDD | ElasticRun | SDD/NDD | courier is ElasticRun | 168,473 | 2026-02 | 2026-12 | active |  |
| test | Shadowfax (forward · test) | Shadowfax | Standard | owner decision (22 Dec): Standard, Shadowfax forward account | 158,287 | 2025-12 | 2026-12 | active |  |
| GoSwift-Reverse | Swift Reverse | Swift | Standard | no SDD/NDD rule matched: Standard | 114,236 | 2025-01 | 2026-11 | inactive |  |
| DELHIVERY SURFACE TIER 2 | Delhivery Surface T2 | Delhivery | Standard | no SDD/NDD rule matched: Standard | 111,872 | 2025-02 | 2026-12 | active |  |
| Bludart_Air | Bluedart Air | Bluedart | SDD/NDD | name has "Air" | 103,963 | 2026-08 | 2026-12 | active |  |
| Bludart__Air_Etail_COD | Bluedart Air (COD) | Bluedart | SDD/NDD | name has "Air" | 49,039 | 2026-08 | 2026-12 | active |  |
| Swift_NDD | Swift NDD (express) | Swift | SDD/NDD | name has "NDD" | 45,744 | 2026-03 | 2026-11 | inactive |  |
| SKYE Air | Skye Air | Skye Air | SDD/NDD | courier is Skye Air | 39,168 | 2025-12 | 2026-12 | active |  |
| Bluedart_RVP | Bluedart Reverse | Bluedart | Standard | no SDD/NDD rule matched: Standard | 39,152 | 2026-03 | 2026-12 | active |  |
| Ekart - b2c | Ekart B2C | Ekart | Standard | no SDD/NDD rule matched: Standard | 37,980 | 2026-02 | 2026-03 | inactive |  |
| Shiprocket-Shopify | Shiprocket | Shiprocket | Standard | no SDD/NDD rule matched: Standard | 32,075 | 2024-12 (window start) | 2026-06 | inactive | CHECK |
| Shipyaari SDD-NDD | Shipyaari SDD/NDD | Shipyaari | SDD/NDD | name has "SDD" | 22,826 | 2024-12 (window start) | 2025-05 | inactive |  |
| Urbanbolt | Urban Bolt | Urban Bolt | SDD/NDD | courier is Urban Bolt | 17,806 | 2026-02 | 2026-10 | inactive |  |
| Delhivery_heavy | Delhivery Heavy | Delhivery | Standard | no SDD/NDD rule matched: Standard | 15,137 | 2026-05 | 2026-12 | active |  |
| Shadofax Reverse Prime Small | Shadowfax Reverse (small) | Shadowfax | Standard | no SDD/NDD rule matched: Standard | 9,219 | 2026-11 | 2026-12 | active |  |
| Safexpress Sudhavadi | Safexpress Sudhavadi | Safexpress | Standard | owner decision (22 Dec): Safexpress is a brand name, not a service type: Standard | 8,649 | 2026-03 | 2026-12 | active |  |
| Swift Mobility | Swift Mobility | Swift | Standard | no SDD/NDD rule matched: Standard | 8,265 | 2025-12 | 2026-11 | inactive |  |
| Ekart_larg_RVP | Ekart Reverse (large) | Ekart | Standard | no SDD/NDD rule matched: Standard | 7,452 | 2025-11 | 2026-12 | active |  |
| Zippee | Zippee | Zippee | Standard | no SDD/NDD rule matched: Standard | 6,260 | 2024-12 (window start) | 2026-02 | inactive | CHECK |
| mobility bd | Bluedart B2B MPS (mobility) | Bluedart | Standard | no SDD/NDD rule matched: Standard | 5,906 | 2025-06 | 2026-08 | inactive |  |
| Bluedart | Bluedart (old) | Bluedart | Standard | no SDD/NDD rule matched: Standard | 5,905 | 2024-12 (window start) | 2025-12 | inactive |  |
| Ekart_SPS | Ekart Large | Ekart | Standard | no SDD/NDD rule matched: Standard | 5,869 | 2025-11 | 2026-05 | inactive |  |
| Bluedart_b2b_MPS | Bluedart B2B MPS | Bluedart | Standard | no SDD/NDD rule matched: Standard | 5,252 | 2024-12 (window start) | 2026-08 | inactive |  |
| Safeexpress_mobility | Safexpress Mobility | Safexpress | Standard | owner decision (22 Dec): Safexpress is a brand name, not a service type: Standard | 5,079 | 2026-04 | 2026-12 | active |  |
| Delhivery_HLD | Delhivery Hyperlocal | Delhivery | SDD/NDD | owner decision (22 Dec): SDD/NDD (Delhivery Hyperlocal) | 4,960 | 2026-05 | 2026-09 | inactive |  |
| Shadofax_NDD_Large | Shadowfax Large | Shadowfax | SDD/NDD | owner decision (22 Dec): SDD/NDD | 3,789 | 2026-02 | 2026-12 | active |  |
| Delhivery | Delhivery (heavy, misc) | Delhivery | Standard | no SDD/NDD rule matched: Standard | 3,205 | 2026-05 | 2026-12 | active | CHECK |
| Safeexpress_heavy | Safexpress Heavy | Safexpress | Standard | owner decision (22 Dec): Safexpress is a brand name, not a service type: Standard | 3,130 | 2025-11 | 2026-12 | active |  |
| shiproket_RVP | Shiprocket Reverse | Shiprocket | Standard | no SDD/NDD rule matched: Standard | 2,073 | 2025-01 | 2026-06 | inactive |  |
| Elasticrun | ElasticRun (15 Jun bulk) | ElasticRun | SDD/NDD | courier is ElasticRun | 1,723 | 2026-06 | 2026-06 | inactive |  |
| Self Reverse | Self-ship return | Self Reverse | Standard | no SDD/NDD rule matched: Standard | 1,719 | 2026-07 | 2026-12 | active | CHECK |
| Delhivery Large- Reverse | Delhivery Reverse (large) | Delhivery | Standard | no SDD/NDD rule matched: Standard | 1,574 | 2026-11 | 2026-12 | active |  |
| swift_revers | Swift Reverse (old) | Swift | Standard | no SDD/NDD rule matched: Standard | 478 | 2025-12 | 2026-11 | inactive |  |
| Delhivery Large mOBILITY - Reverse | Delhivery Reverse (large mobility) | Delhivery | Standard | no SDD/NDD rule matched: Standard | 322 | 2026-11 | 2026-12 | active |  |
| Wareiq | WareIQ | WareIQ | Standard | no SDD/NDD rule matched: Standard | 258 | 2025-03 | 2025-12 | inactive |  |
| Shadofax Reverse Prime large | Shadowfax Reverse (large) | Shadowfax | Standard | no SDD/NDD rule matched: Standard | 204 | 2026-11 | 2026-12 | active |  |
| Safeexpress_talawade | Safexpress Talawade | Safexpress | Standard | owner decision (22 Dec): Safexpress is a brand name, not a service type: Standard | 168 | 2026-03 | 2026-12 | active |  |
| Ekart larg SPS | Ekart Large (MPS) | Ekart | Standard | no SDD/NDD rule matched: Standard | 86 | 2026-06 | 2026-06 | inactive |  |
| Delhivery_RVP_Mobility | Delhivery Reverse (mobility) | Delhivery | Standard | no SDD/NDD rule matched: Standard | 50 | 2026-06 | 2026-08 | inactive |  |
| DELHIVERY EXPRESS TIER 2 | Delhivery Express T2 | Delhivery | SDD/NDD | name has "Express" | 20 | 2025-01 | 2026-06 | inactive |  |
| DELHIVERY EXPRESS TIER 1 | Delhivery Express T1 | Delhivery | SDD/NDD | name has "Express" | 2 | 2025-02 | 2025-02 | inactive |  |
| MPS Bluedart One box | Bluedart MPS (one box) | Bluedart | Standard | no SDD/NDD rule matched: Standard | 1 | 2025-04 | 2025-04 | inactive |  |
| Blitz SDD/NDD | Blitz SDD/NDD | Blitz | SDD/NDD | courier is Blitz | 1 | 2026-12 | 2026-12 | active |  |
| Bluedart Heavy RVP | Bluedart Heavy Reverse | Bluedart | Standard | no SDD/NDD rule matched: Standard | 1 | 2026-07 | 2026-07 | inactive |  |

48 accounts, 4,003,634 shipments in 2 years (forward and reverse): Standard 3,368,307, SDD/NDD 635,327. Same data as `courier_accounts_2y.csv` in this folder. The listing counts distinct AWBs per account; the Performance page counts rows after de-duplication, so small differences are expected. Reverse accounts now have real volumes (they were "not in the forward-B2C list" before).

New accounts found by the 2-year listing, mapped by the rules: **Shipyaari SDD-NDD** (22,826 shipments, Dec 2024 to May 2025, name has SDD and NDD -> SDD/NDD, brand Shipyaari, inactive), **DELHIVERY EXPRESS TIER 1** (2, Feb 2025, name has Express -> SDD/NDD), **MPS Bluedart One box** (1, Apr 2025, Standard), **Blitz SDD/NDD** (1, 21 Dec 2026, courier is Blitz -> SDD/NDD). None needs a decision.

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


## Decisions (owner, 22 Dec 2026) and accounts still open

| Account | Decision | Type now |
|---|---|---|
| `Safexpress Sudhavadi`, `Safeexpress_heavy`, `Safeexpress_mobility`, `Safeexpress_talawade` | Safexpress is a brand name, not a service type (the letters "express" do not make it an express product) | Standard |
| `test` | Shadowfax forward account; shown as "Shadowfax (forward · test)", brand Shadowfax | Standard |
| `Shadofax_NDD_Large` | Name has NDD | SDD/NDD |
| `Delhivery_HLD` | Delhivery Hyperlocal | SDD/NDD |
| Delhivery NDD in the Performance data | The API tells it apart by AWB prefix 5448 (same parcels as account `Delhivery NDD`) | SDD/NDD |

Still flagged, left as mapped (not part of the decisions; confirm when convenient): `Delhivery` (catch-all, 3,205), `Zippee` (6,260, inactive since Feb 2026), `Shiprocket-Shopify` (32,075, inactive since Jun 2026), `Self Reverse` (1,719, self-ship return). All four are Standard.

Everything else matched a rule or no rule and is not flagged.

## Blitz history (2-year listing)

Blitz appears **once**: account `Blitz SDD/NDD`, courier partner "Blitz (Formerly Grow Simplee)", 1 forward shipment, 21 Dec 2026 (the same shipment the Performance payload showed). No "Grow Simplee", "GrowSimplee" or Blitz spelling in any other account, courier partner or shipment type in the 2 years before 22 Dec 2026 (the listing groups by account, courier partner and shipment type, so any other spelling would show as its own row). So Blitz is brand new in December 2026; there is no earlier history to map.

Rule applied: courier is Blitz -> SDD/NDD (JS and SQL).

## The 2-year listing (one-time, run 22 Dec 2026)

```sql
SELECT COALESCE(NULLIF(TRIM(account_code),''),'(none)') AS account, courier_partner, shipment_type,
  COUNT(DISTINCT awb) AS shipments, MIN(DATE(created_at)) AS first_seen, MAX(DATE(created_at)) AS last_seen
FROM `frido-429506.production.Clickpost_Shipment_Tracking_Report`
WHERE DATE(created_at) BETWEEN DATE_SUB(CURRENT_DATE(), INTERVAL 2 YEAR) AND CURRENT_DATE()
GROUP BY 1, 2, 3 ORDER BY shipments DESC
```

Dry run 281,308,735 bytes (281 MB, limit 400 MB), then run once with a 400 MB billing cap: same bytes. Read only, not recurring, not in any workflow.
