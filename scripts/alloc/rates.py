# Ported from navigator_handoff/courier_allocation/discovery/pass4/rates.py (16 Dec 2026). Logic unchanged;
# only paths (scripts/alloc/paths.py) and report writing were changed.
"""PASS 4 / R3: contract rate-card engine.
build()  -> reads inputs/Buying_Rates_All_couriers.xlsx (+ ../courier_contracts.json where the sheet is silent) -> rate_cards.json
contract_cost(account, pay, courier_zone, weight_g, invoice_value, monthly_volume=None) -> {'forward', 'rto_leg', 'cod', ...}
Everything read from the sheet is marked; every interpretation is written into the JSON as a 'note' so the app port keeps it.
Read-only: local files only.
"""
import json, math, os, re

from paths import CFG_DIR
XLSX = os.environ.get('ALLOC_RATES_XLSX', 'Buying_Rates_All_couriers.xlsx')   # only for build(); the job reads rate_cards.json
CONTRACTS = os.path.join(CFG_DIR, 'courier_contracts.json')
OUT_JSON = os.path.join(CFG_DIR, 'rate_cards.json')

Z5 = ['A', 'B', 'C', 'D', 'E']


def _num(v):
    if v is None: return None
    if isinstance(v, (int, float)): return float(v)
    m = re.search(r'[-+]?\d+(\.\d+)?', str(v).replace(',', ''))
    return float(m.group()) if m else None


def _slab_table(ws, r0, r1, wcol, zcols):
    """rows r0..r1: weight in wcol, one rate column per zone -> {'slabs_kg': [...], 'rates': {zone: [...]}}"""
    slabs, rates = [], {z: [] for z in zcols}
    for r in range(r0, r1 + 1):
        w = _num(ws.cell(r, wcol).value)
        if w is None: continue
        slabs.append(w)
        for z, c in zcols.items(): rates[z].append(round(_num(ws.cell(r, c).value), 4))
    return {'slabs_kg': slabs, 'rates': rates}


def build():
    import openpyxl  # only needed to rebuild rate_cards.json from the rate sheet
    wb = openpyxl.load_workbook(XLSX, data_only=True)
    con = json.load(open(CONTRACTS, encoding='utf8'))['couriers']
    cards = {}

    # ---------------- Bluedart B2C: Dart Plus freights, zones A-E, 0.5..501 kg (upper-limit slabs)
    ws = wb['Bluedart(B2C)']
    dp = _slab_table(ws, 3, 502, 1, {z: 2 + i for i, z in enumerate(Z5)})
    cards['Bluedart_b2c'] = {
        'courier': 'Bluedart', 'sheet': 'Bluedart(B2C) Dart Plus Freights', 'product': 'Dart Plus',
        'zone_scheme': 'bluedart_AE', 'zone_labels': Z5, 'pricing': 'slab_table', **dp,
        'above_last_slab': 'not needed (table runs to 501 kg)',
        'fuel_pct': 27.5, 'caf_pct': 9.0, 'caf_on': 'base+fuel', 'idc_pct': 0.0, 'docket_fee': 0.0,
        'cod': {'flat': 22, 'pct_of_invoice': 1.5, 'rule': 'max'},
        'rto_pct_of_forward': 90, 'reverse_multiplier': None,
        'volumetric_divisor': None, 'min_chargeable_kg': None,
        'notes': ['Fuel 27.5% and CAF 9% are FIXED per sheet (B2B sheet says CAF applies on base + fuel).',
                  'Contract minimum chargeable 10 kg is for Surfaceline/Apex; not applied to Dart Plus (ledger bills 0.5 kg slabs).',
                  'CHECK: slab 7 kg (zone A 115.72) costs more than 8-10 kg (111.28) on zones A, B and D.']}

    # Bluedart Air e-tail block (K..P): zones Intra City / Intra Region / Metro-Metro / ROI / NE-JK, 0.5 kg + addl 0.5 kg
    air = {'base_0_5': {}, 'addl_0_5': {}}
    for i, z in enumerate(Z5):
        air['base_0_5'][z] = _num(ws.cell(3, 12 + i).value); air['addl_0_5'][z] = _num(ws.cell(4, 12 + i).value)
    air_card = {
        'courier': 'Bluedart', 'sheet': 'Bluedart(B2C) AIR ETAIL block', 'product': 'Air e-tail',
        'zone_scheme': 'bluedart_air', 'zone_labels': {'A': 'Intra City', 'B': 'Intra Region', 'C': 'Metro - Metro', 'D': 'ROI', 'E': 'NE/JK'},
        'pricing': 'base_plus_addl', 'first_kg': 0.5, 'step_kg': 0.5, 'base': air['base_0_5'], 'addl': air['addl_0_5'],
        'fuel_pct': 40.0, 'caf_pct': 5.0, 'caf_on': 'base+fuel', 'idc_pct': 5.0, 'docket_fee': 0.0,
        'cod': {'flat': 22, 'pct_of_invoice': 1.5, 'rule': 'max'}, 'rto_pct_of_forward': 90,
        'volumetric_divisor': None, 'min_chargeable_kg': None,
        'notes': ['Assumed to be the Bluedart Air (and Air e-tail COD) price; the sheet has no separate Air COD block.',
                  'Assumed chain: base x (1 + fuel 40%) x (1 + CAF 5%) x (1 + IDC 5%). Order not stated.',
                  'Cell K13 holds a stray 267 with no label; ignored.']}
    cards['Bludart_Air'] = air_card
    cards['Bludart__Air_Etail_COD'] = dict(air_card)

    # Bluedart RVP: identical to B2C on the sheet (flag)
    ws = wb['Bluedart(RVP)']
    rv = _slab_table(ws, 3, 502, 1, {z: 2 + i for i, z in enumerate(Z5)})
    cards['Bluedart_RVP'] = {
        'courier': 'Bluedart', 'sheet': 'Bluedart(RVP)', 'product': 'Reverse pickup', 'zone_scheme': 'bluedart_AE', 'zone_labels': Z5,
        'pricing': 'slab_table', **rv, 'fuel_pct': 27.5, 'caf_pct': 9.0, 'caf_on': 'base+fuel', 'idc_pct': 0.0, 'docket_fee': 0.0,
        'cod': None, 'rto_pct_of_forward': None, 'reverse': True,
        'notes': ['CHECK: every rate equals the B2C sheet (copy error, or RVP really priced as forward?). Fuel/CAF assumed as B2C.'],
        'identical_to_b2c': rv == dp}

    # Bluedart B2B (freight): kept for completeness, never used for B2C parcels
    cards['Bluedart_b2b_MPS'] = {
        'courier': 'Bluedart', 'sheet': 'Bluedart(B2B)', 'product': 'B2B surface / ACL', 'pricing': 'per_kg_zone',
        'zone_scheme': 'bluedart_region', 'zone_labels': ['West', 'North', 'South', 'East', 'NE & JK'],
        'per_kg': {'West': 7, 'North': 9, 'South': 9, 'East': 10, 'NE & JK': 20}, 'min_chargeable_kg': 10, 'docket_fee': 50,
        'acl': {'Metro-Metro': {'upto7': 138.19, 'upto10': 145.52, 'addl_kg_after10': 14.55},
                'ROI': {'upto7': 157.29, 'upto10': 153.01, 'addl_kg_after10': 15.3}},
        'fuel_pct': None, 'notes': ['Freight account: out of the B2C allocation. Surface fuel is diesel-linked (not on sheet). 7% volume discount tier shown on sheet.']}

    # ---------------- ElasticRun: SDD / NDD / Regional NDD, slabs to 7 kg then +Rs/kg
    ws = wb['Elasticrun']
    er = _slab_table(ws, 6, 64, 1, {'SDD': 2, 'NDD': 3, 'RNDD': 4})
    cards['Elasticrun_sdd&ndd'] = {
        'courier': 'ElasticRun', 'sheet': 'Elasticrun', 'zone_scheme': 'elasticrun',
        'zone_labels': {'A': 'SDD / NDD (intracity)', 'B': 'Regional NDD'}, 'service_by_zone': {'A': 'NDD', 'B': 'RNDD'},
        'pricing': 'slab_table', **er, 'above_last_slab': {'SDD': 9, 'NDD': 9, 'RNDD': 14},
        'fuel_pct': 0.0, 'cod': {'flat': 15, 'pct_of_invoice': 1.25, 'rule': 'max'},
        'rto_pct_of_forward': con['ElasticRun'].get('rtoCostPctOfForward', 80), 'min_volume': con['ElasticRun']['minVolume'],
        'notes': ['Zone A priced as NDD (SDD is Rs 2-3 dearer); ledger bills SDD and NDD in zone A, Regional NDD in zone B.',
                  'COD 1.25% of COD amount, min Rs 15. RTO 80% of forward from the contract (sheet silent).',
                  'Not served beyond zone B.']}

    # ---------------- Shadowfax Prime small / large
    ws = wb['Shadowfax(Prime small)']
    small = {'0.5': {}, '1': {}, '2': {}}
    colmap = {'A': 2, 'A_SDD': 3, 'A_NDD': 4, 'B': 5, 'B_NDD': 6, 'C': 7, 'C_NDD_air': 8, 'D': 9, 'E': 10}
    for r, k in [(4, '0.5'), (5, '1'), (6, '2')]:
        for z, c in colmap.items(): small[k][z] = _num(ws.cell(r, c).value)
    heavy = {}
    for r, k in [(8, '3-5'), (9, 'addl_5_20'), (10, '20'), (11, 'addl_20_30'), (12, '30'), (13, 'addl_30_plus')]:
        heavy[k] = {z: _num(ws.cell(r, 2 + i).value) for i, z in enumerate(Z5)}
    sfx_common = {
        'courier': 'Shadowfax', 'zone_scheme': 'shadowfax_AE', 'zone_labels': Z5, 'fuel_pct': 0.0,
        'cod': {'flat': 22, 'pct_of_invoice': 1.0, 'rule': 'max'}, 'rto_pct_of_forward': 80,
        'reverse_multiplier': 1.7, 'reverse_qc_fee': 20,
        'volume_tiers': {'basis': 'shipments/month, small account', 'discountPct': con['Shadowfax']['volumeTiers']['discountPct']},
    }
    cards['test'] = {**sfx_common, 'sheet': 'Shadowfax(Prime small)', 'product': 'Prime Small',
                     'pricing': 'anchors', 'light': small, 'heavy': heavy, 'light_zone_column': {'A': 'A', 'B': 'B', 'C': 'C', 'D': 'D', 'E': 'E'},
                     'notes': ['ClickPost account "Shadowfax - test" = account_code test = Shadowfax Prime Small (ledger "My Frido - Prime Small").',
                               'Up to 2 kg: "Regular" columns (A-NDD equals Regular; B-NDD and C-NDD(air) are Rs 5-8 dearer and kept in the JSON).',
                               'Read the way the ledger bills it: 2-3 kg = 2 kg + one addl kg; 3-5 kg row; above 5 kg = 3-5 kg + addl/kg (no cap at the 20 kg row); from 20 kg the 20 kg row + addl; from 30 kg the 30 kg row + addl.',
                               'Ledger B/C 0.5-2 kg lines sit between the Regular and NDD columns: part of the parcels are billed at NDD rates.',
                               'FINDING: invoice lines equal the card BEFORE the 5% volume discount (discount not in the line: credit note, or not given).',
                               'CHECK: rates are from the Jan-Feb 2026 pilot; contract says to relook after it.']}
    ws = wb['Shadowfax(Prime Large)']
    heavyL = {}
    for r, k in [(4, '3-5'), (5, 'addl_5_20'), (6, '20'), (7, 'addl_20_30'), (8, '30'), (9, 'addl_30_plus')]:
        heavyL[k] = {z: _num(ws.cell(r, 2 + i).value) for i, z in enumerate(Z5)}
    cards['Shadofax_NDD_Large'] = {**sfx_common, 'sheet': 'Shadowfax(Prime Large)', 'product': 'Prime Large', 'pricing': 'anchors',
                                   'light': None, 'heavy': heavyL,
                                   'volume_tiers': {'basis': 'monthly revenue (heavy account billing)', 'revenue_tiers_inr_pct': [[3000000, 5], [6000000, 7]]},
                                   'reverse_multiplier': 1.7, 'reverse_qc_fee': 0,
                                   'notes': ['Same heavy grid as Prime small. Below 3 kg priced at the 3-5 kg row (no lighter slab on the sheet).',
                                             'Discount is revenue-based (Rs 30 lakh -> 5%, Rs 60 lakh -> 7%), not shipment-based.']}

    # ---------------- Swift NDD / FWD / RVP (1 kg rows after 0.5)
    def swift(sheet, product, extra):
        ws = wb[sheet]
        t = _slab_table(ws, 3, 1125, 1, {z: 2 + i for i, z in enumerate(Z5)})
        fst = con['Swift']['fuelSurchargeTiers']
        return {'courier': 'Swift', 'sheet': sheet, 'product': product, 'zone_scheme': 'swift_AE', 'zone_labels': Z5,
                'pricing': 'slab_table', **t, 'fuel_pct': None,
                'fuel_tiers': {'basis': fst['basis'], 'from': fst['from'], 'note': fst['note'], 'applied_pct_below_first_step': fst['from'][0][1]},
                'cod': {'flat': 24, 'pct_of_invoice': 1.1, 'rule': 'max'}, 'rto_pct_of_forward': None, **extra,
                'notes': ['Fuel surcharge tiers are in the contract, not on the sheet: 20.5% applied below 20k shipments/month (current volume ~8-10k).',
                          'RTO charge not on the sheet: the ledger ratio is used where needed.']}
    cards['Swift_NDD'] = swift('Swift(NDD)', 'NDD', {})
    cards['Swift_NDD']['fuel_pct'] = 0.0
    cards['Swift_NDD']['notes'] = cards['Swift_NDD']['notes'] + ['Ledger NDD lines equal the sheet rate with no fuel added (prepaid all-in / base = 1.000 on 3.8k parcels): fuel set to 0 for NDD.']
    cards['GoSwift Forward'] = swift('Swift(FWD)', 'Forward (surface)', {})
    cards['GoSwift-Reverse'] = swift('Swift(RVP)', 'Reverse pickup', {'cod': None, 'reverse': True})

    # ---------------- Urbanbolt: zone A intracity, B intercity, C metro, D ROI, E NE; 1 kg rows to 103 kg
    ws = wb['Urbenbolt']
    ub = _slab_table(ws, 3, 106, 1, {'A_SDD': 2, 'A': 3, 'B': 4, 'C': 5, 'D': 6, 'E': 7})
    cards['Urbanbolt'] = {'courier': 'Urbanbolt', 'sheet': 'Urbenbolt', 'zone_scheme': 'urbanbolt',
                          'zone_labels': {'A': 'Intracity (NDD)', 'B': 'Intercity', 'C': 'Metro', 'D': 'ROI', 'E': 'NE'},
                          'pricing': 'slab_table', **ub, 'fuel_pct': con['Urbanbolt'].get('fuelSurchargePct', 10),
                          'cod': {'flat': 22, 'pct_of_invoice': 1.0, 'rule': 'max'}, 'rto_pct_of_forward': None,
                          'notes': ['Zone A priced as Intracity NDD (SDD column kept as A_SDD). Fuel 10% from the contract.',
                                    'RTO not on the sheet: ledger shows Urbanbolt bills the return leg separately.']}

    # ---------------- SkyAir: volume-priced, up to 1 kg + Rs 10 per addl kg, NCR + Bangalore only
    ws = wb['Skyair']
    steps = []
    for r in range(3, 10):
        lab = str(ws.cell(r, 1).value); nums = [int(x.replace(',', '')) for x in re.findall(r'[\d,]+', lab)]
        steps.append([nums[0], _num(ws.cell(r, 2).value)])
    cards['SKYE Air'] = {'courier': 'SkyAir', 'sheet': 'Skyair', 'zone_scheme': 'none (intracity NCR / Bangalore)', 'zone_labels': ['A'],
                         'pricing': 'volume_base_plus_addl', 'first_kg': 1.0, 'step_kg': 1.0,
                         'base_by_monthly_volume': steps, 'addl': 10.0, 'max_kg': 22.5, 'fuel_pct': 0.0,
                         'cod': {'flat': 10, 'pct_of_invoice': 0, 'rule': 'max'}, 'rto_pct_of_forward': 100,
                         'service_area': ['Delhi NCR', 'Bangalore'],
                         'notes': ['Base price steps with monthly volume (0-1,500 -> Rs 47 ... 9,001+ -> Rs 37). COD Rs 10 flat. RTO = forward.']}

    # ---------------- Delhivery NDD (A-C only) and Surface Tier 2 / Heavy
    ws = wb['Delhivery(NDD)']
    cards['Delhivery NDD'] = {'courier': 'Delhivery', 'sheet': 'Delhivery(NDD)', 'zone_scheme': 'delhivery', 'zone_labels': ['A', 'B', 'C'],
                              'pricing': 'base_plus_addl', 'first_kg': 0.5, 'step_kg': 0.5,
                              'base': {z: _num(ws.cell(3, 2 + i).value) for i, z in enumerate('ABC')},
                              'addl': {z: _num(ws.cell(4, 2 + i).value) for i, z in enumerate('ABC')},
                              'fuel_pct': 0.0, 'cod': {'flat': 20, 'pct_of_invoice': 1.1, 'rule': 'max'},
                              'rto_pct_of_forward': 90, 'reverse_multiplier': 1.45, 'volumetric_divisor': 5000,
                              'volume_tiers': {'basis': 'shipments/month, NDD account only', 'discountPct': con['Delhivery']['volumeTiers']['discountPct']},
                              'notes': ['CHECK: only zones A-C are priced. D/E: not priced or not allowed? Contract cost left blank for D/E.',
                                        'Volumetric divisor 5000 taken from the Surface sheet (NDD sheet silent).']}
    ws = wb['Delhivery(Surf Tier 2 & Heavy)']
    zc = {'A': 2, 'B': 3, 'C': 4, 'D': 5, 'E': 6}
    row = lambda r: {z: _num(ws.cell(r, c).value) for z, c in zc.items()}
    surf = {'anchors': [  # (upper kg of bracket, price) and addl per kg until the next anchor
        {'upto_kg': 0.5, 'price': row(3)}, {'addl_per_0_5kg_to': 1.0, 'addl': row(4)},
        {'addl_per_kg_to': 4.0, 'addl': row(5)}, {'bracket': [4, 5], 'price': row(6)},
        {'addl_per_kg_to': 9.0, 'addl': row(7)}, {'bracket': [9, 10], 'price': row(8)},
        {'addl_per_kg_to': 19.0, 'addl': row(9)}, {'bracket': [19, 20], 'price': row(10)},
        {'addl_per_kg_to': 29.0, 'addl': row(11)}, {'bracket': [29, 30], 'price': row(12)},
        {'addl_per_kg_to': 49.0, 'addl': row(13)}, {'bracket': [49, 50], 'price': row(14)},
        {'addl_per_kg_to': None, 'addl': row(15)}]}
    for acct, prod in [('DELHIVERY SURFACE TIER 2', 'Surface Tier 2'), ('Delhivery_heavy', 'Heavy'), ('Delhivery', 'Heavy (misc account)')]:
        cards[acct] = {'courier': 'Delhivery', 'sheet': 'Delhivery(Surf Tier 2 & Heavy)', 'product': prod, 'zone_scheme': 'delhivery',
                       'zone_labels': {'A': 'A', 'B': 'B', 'C': 'C1/C2', 'D': 'D1/D2', 'E': 'E'}, 'pricing': 'delhivery_surface', **surf,
                       'fuel_pct': 0.0, 'cod': {'flat': 20, 'pct_of_invoice': 1.1, 'rule': 'max'}, 'rto_pct_of_forward': 90,
                       'reverse_multiplier': 1.45, 'volumetric_divisor': 5000,
                       'notes': ['Brackets read as: price at each "X-Y kg" row; between rows, previous row + addl per kg, capped at the next row (the sheet is not monotonic at 8-9 kg).',
                                 'Same card for Surface Tier 2 and Heavy (sheet title).']}

    # ---------------- Safexpress surface & air: region matrix + state surcharge
    ws = wb['Safe_Express(Surface & Air)']
    regions = [ws.cell(4, c).value for c in range(9, 18)]
    matrix = {ws.cell(r, 8).value: {regions[i]: ws.cell(r, 9 + i).value for i in range(9)} for r in range(5, 14)}
    states = {}
    for r in range(17, 55):
        s = ws.cell(r, 8).value
        if s: states[str(s)] = {'region': ws.cell(r, 11).value, 'surcharge_per_kg': _num(ws.cell(r, 13).value) or 0,
                                'note': ws.cell(r, 14).value}
    params = {str(ws.cell(r, 1).value): ws.cell(r, 2).value for r in range(13, 38) if ws.cell(r, 1).value}
    sx = {'courier': 'Safexpress', 'sheet': 'Safe_Express(Surface & Air)', 'zone_scheme': 'safexpress_region_matrix',
          'zone_labels': Z5, 'pricing': 'per_kg_region_matrix',
          'per_kg': {'surface': {z: _num(ws.cell(5, 2 + i).value) for i, z in enumerate(Z5)},
                     'air': {z: _num(ws.cell(6, 2 + i).value) for i, z in enumerate(Z5)}},
          'special_per_kg': {'surface': _num(ws.cell(9, 2).value), 'air': _num(ws.cell(10, 2).value)},
          'region_matrix': matrix, 'states': states,
          'waybill_fee': 100, 'fuel_pct': 10.0, 'value_surcharge_pct': 0.1, 'value_surcharge_min': 100,
          'min_freight': {'surface': 500, 'air': 1000}, 'min_chargeable_kg': {'surface': 20, 'air': 10},
          'cod': {'flat': 350, 'pct_of_invoice': 0, 'rule': 'max'}, 'annual_hike_pct': 5, 'hike_from': '2026-05-01',
          'params_raw': {k: (str(v) if v is not None else None) for k, v in params.items()},
          'notes': ['Freight account: out of the B2C allocation (guardrail: never Safexpress below 10 kg).',
                    'Freight = max(chargeable kg, 20) x per-kg(zone from origin region x destination region) + state surcharge/kg; +5% hike on freight from 1 May 2026; fuel 10%; waybill Rs 100; value surcharge 0.1% (min Rs 100); min freight Rs 500.']}
    for acct in ['Safexpress Sudhavadi', 'Safeexpress_heavy', 'Safeexpress_mobility', 'Safeexpress_talawade']:
        cards[acct] = dict(sx)

    meta = {'_note': 'Contract buying rates per ClickPost account_code (pass 4, 16 Dec 2026). Built by discovery/pass4/rates.py from '
                     'inputs/Buying_Rates_All_couriers.xlsx; contract terms from courier_contracts.json where the sheet is silent. '
                     'Ledger cost stays the primary cost; this card is used for lanes with no ledger history, for tier pricing, and shown as "contract".',
            'asOf': '2026-12-16', 'source': 'inputs/Buying_Rates_All_couriers.xlsx',
            'zone_mapping_from_zone_by_frido': {
                '_note': 'APPROXIMATE: zone_by_frido A-E mapped to each courier scheme where the meaning matches. The fix is the courier billing zone from Supabase pincode_zone_map (not queried).',
                'bluedart_AE': 'A->A, B->B, C->C, D->D, E->E', 'bluedart_air': 'A->Intra City, B->Intra Region, C->Metro-Metro, D->ROI, E->NE/JK',
                'delhivery': 'A->A, B->B, C->C1/C2, D->D1/D2, E->E (NDD: D/E not priced)', 'shadowfax_AE': 'same letters',
                'swift_AE': 'same letters', 'urbanbolt': 'A->Intracity, B->Intercity, C->Metro, D->ROI, E->NE',
                'elasticrun': 'A->NDD, B->Regional NDD, C-E not served', 'none (intracity NCR / Bangalore)': 'A only',
                'safexpress_region_matrix': 'computed from origin state x destination state, not from zone_by_frido'},
            'no_sheet': ['Ekart - b2c', 'Ekart_SPS', 'Ekart larg SPS', 'Shiprocket-Shopify', 'Delhivery_HLD', 'DELHIVERY EXPRESS TIER 2', 'Zippee', 'Wareiq',
                         'Swift Mobility', 'Delhivery reverse accounts', 'Shadowfax reverse accounts (use 1.7x forward + Rs 20)']}
    out = {**meta, 'cards': cards}
    json.dump(out, open(OUT_JSON, 'w', encoding='utf8'), indent=1, ensure_ascii=False)
    return out


# ====================================================================== pricing
_CARDS = None
def cards():
    global _CARDS
    if _CARDS is None: _CARDS = json.load(open(OUT_JSON, encoding='utf8'))['cards']
    return _CARDS


def _slab_lookup(card, key, kg):
    sl = card['slabs_kg']; rt = card['rates'][key]
    for s, r in zip(sl, rt):
        if kg <= s + 1e-9: return r
    extra = card.get('above_last_slab')
    if isinstance(extra, dict) and key in extra:
        return rt[-1] + extra[key] * math.ceil(kg - sl[-1])
    return None


def _anchor_price(card, z, kg):
    """Shadowfax, read the way the ledger bills it (checked on 37k Prime Small parcels, Sep-Nov 2026):
    light slabs to 2 kg (small only); 2-3 kg = 2 kg + one addl kg; 3-5 kg row; above 5 kg = 3-5 kg + addl/kg (no cap at the
    20 kg row); from 20 kg = 20 kg row + addl/kg; from 30 kg = 30 kg row + addl/kg."""
    light, h = card.get('light'), card['heavy']
    if light and kg <= 2:
        col = card['light_zone_column'][z]
        for k in ('0.5', '1', '2'):
            if kg <= float(k) + 1e-9: return light[k][col]
    if light and kg <= 3: return light['2'][card['light_zone_column'][z]] + h['addl_5_20'][z]
    if kg <= 5: return h['3-5'][z]
    if kg < 20: return h['3-5'][z] + h['addl_5_20'][z] * math.ceil(kg - 5)
    if kg < 30: return h['20'][z] + h['addl_20_30'][z] * math.ceil(kg - 20)
    return h['30'][z] + h['addl_30_plus'][z] * math.ceil(kg - 30)


def _delhivery_surface(card, z, kg):
    a = card['anchors']; p = a[0]['price'][z]
    if kg <= 0.5: return p
    if kg <= 1.0: return p + a[1]['addl'][z]
    p1 = p + a[1]['addl'][z]
    if kg <= 4.0: return p1 + a[2]['addl'][z] * math.ceil(kg - 1.0)
    prev_up, prev_price = 4.0, p1 + a[2]['addl'][z] * 3
    i = 3
    while i < len(a):
        br = a[i]
        if 'bracket' in br:
            lo, up = br['bracket']; bp = br['price'][z]
            if kg <= up: return bp if kg > lo else min(prev_price + 0, bp)
            prev_up, prev_price = up, bp; i += 1; continue
        to = br.get('addl_per_kg_to'); add = br['addl'][z]
        nxt = a[i + 1] if i + 1 < len(a) else None
        if to is None: return prev_price + add * math.ceil(kg - prev_up)
        if kg <= to:
            v = prev_price + add * math.ceil(kg - prev_up)
            return min(v, nxt['price'][z]) if nxt and 'price' in nxt else v
        prev_price = min(prev_price + add * (to - prev_up), nxt['price'][z] if nxt and 'price' in nxt else 1e12); prev_up = to; i += 1
    return None


def tier_discount_pct(tiers, vol):
    return max([p for thr, p in tiers if vol is not None and vol >= thr] + [0])


def contract_cost(account, pay, courier_zone, weight_g, invoice_value=0.0, monthly_volume=None, apply_tier=True, service=None, light_column=None):
    """Contract cost (ex-GST) of one parcel. courier_zone = the courier's billing zone letter (A-E; ElasticRun A/B).
    Returns dict(forward, rto_leg, cod, freight_base, tier_pct, ok, why). forward includes fuel/CAF/IDC/docket and COD (if COD)."""
    c = cards().get(account)
    res = {'forward': None, 'rto_leg': None, 'cod': 0.0, 'freight_base': None, 'tier_pct': 0.0, 'ok': False, 'why': ''}
    if c is None: res['why'] = 'no rate card'; return res
    kg = max(float(weight_g or 0) / 1000.0, 0.001)
    if c.get('min_chargeable_kg') and isinstance(c['min_chargeable_kg'], (int, float)): kg = max(kg, c['min_chargeable_kg'])
    z = courier_zone
    p = c['pricing']; base = None
    try:
        if p == 'slab_table':
            key = z
            if c['courier'] == 'ElasticRun': key = service or c['service_by_zone'].get(z)
            if key is None or key not in c['rates']: res['why'] = f'zone {z} not priced'; return res
            base = _slab_lookup(c, key, kg)
        elif p == 'base_plus_addl':
            if z not in c['base'] or c['base'][z] is None: res['why'] = f'zone {z} not priced'; return res
            steps = max(0, math.ceil((kg - c['first_kg']) / c['step_kg'] - 1e-9))
            base = c['base'][z] + c['addl'][z] * steps
        elif p == 'anchors':
            if light_column and c.get('light'): c = {**c, 'light_zone_column': {**c['light_zone_column'], z: light_column}}
            base = _anchor_price(c, z, kg)
        elif p == 'delhivery_surface':
            base = _delhivery_surface(c, z, kg)
        elif p == 'volume_base_plus_addl':
            vol = monthly_volume or 0
            b = [pr for thr, pr in c['base_by_monthly_volume'] if vol >= thr - 1] or [c['base_by_monthly_volume'][0][1]]
            base = b[-1] + c['addl'] * max(0, math.ceil(kg - c['first_kg'] - 1e-9))
        else:
            res['why'] = f'pricing {p} not supported for parcels'; return res
    except (KeyError, TypeError) as e:
        res['why'] = f'lookup failed: {e}'; return res
    if base is None: res['why'] = 'weight above card'; return res
    fuel = c.get('fuel_pct')
    if fuel is None and c.get('fuel_tiers'): fuel = c['fuel_tiers']['applied_pct_below_first_step']
    amt = base * (1 + (fuel or 0) / 100)
    if c.get('caf_pct'): amt *= (1 + c['caf_pct'] / 100)
    if c.get('idc_pct'): amt *= (1 + c['idc_pct'] / 100)
    amt += c.get('docket_fee') or 0
    tier = 0.0
    vt = c.get('volume_tiers') or {}
    if apply_tier and 'discountPct' in vt and monthly_volume is not None:
        tier = tier_discount_pct(vt['discountPct'], monthly_volume); amt *= (1 - tier / 100)
    cod = 0.0
    if pay == 'COD' and c.get('cod'):
        cod = max(c['cod']['flat'], (c['cod']['pct_of_invoice'] or 0) / 100 * float(invoice_value or 0))
    rto_pct = c.get('rto_pct_of_forward')
    res.update(forward=amt + cod, freight_only=amt, rto_leg=(amt * rto_pct / 100) if rto_pct is not None else None, cod=cod,
               freight_base=base, tier_pct=tier, ok=True, why='')
    return res


if __name__ == '__main__':
    out = build()
    print('cards', len(out['cards']))
    for a in ['Bluedart_b2c', 'Delhivery NDD', 'DELHIVERY SURFACE TIER 2', 'test', 'Elasticrun_sdd&ndd', 'GoSwift Forward', 'Swift_NDD', 'SKYE Air', 'Urbanbolt', 'Bludart_Air']:
        print(a, [round(contract_cost(a, 'Prepaid', z, w, 1000, monthly_volume=10000)['forward'] or -1, 1) for z in 'ABCD' for w in (500, 1800, 4500, 9500)])
