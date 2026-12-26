// Record-level lookups (lib/lookup, 24 Dec 2026) on SYNTHETIC fixtures: made-up ids, phones 900000xxxx, emails @example.com.
// No live data, no real PII. The fake runners answer each named query the way its SQL would (lib/lookup/queries.js), so the
// checks cover detection, the flows, access, masking, options, not found, rate limit, the WhatsApp layout and the missed log.
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { detectLookup, optionPick } from '../lib/lookup/detect.js';
import { lookupAnswer, _resetLookups, day, LADDER, ALL_TIME_FROM } from '../lib/lookup/index.js';
import { _setAnchors, windowFor, series } from '../lib/lookup/anchors.js';
import { SQL, PG } from '../lib/lookup/queries.js';
import { maskPhone, maskEmail, maskKey, scrub } from '../lib/lookup/mask.js';
import { missReason, noteMissed } from '../lib/missed.js';
import { toWhatsApp } from '../lib/waFormat.js';
import { isAllowed, blockReason } from '../lib/safety.js';

const here = dirname(fileURLToPath(import.meta.url));
let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const SHOW = process.argv.includes('--show');

// ── synthetic records ──
const P1 = '+919000000001', P2 = '+919000000002', E1 = 'test.user@example.com';
const FACT = [
  { OrderId: '#MF2600000001', Channel: 'Shopify', SubChannel: 'MyFrido', OrderDate: '2026-12-12', masterskucode: 'FR-TEST-A1', SubCategory: 'Test Posture Belt', ItemQty: 1, SellingPrice_Inc_GST: 1999, payment_type: 'Prepaid', Order_Status: 'Delivered', Clickpost_Status: 'Delivered', City: 'Pune', State: 'Maharashtra', Pincode: '411001', CustomerId: '7000000000001' },
  { OrderId: '#MF2600000001', Channel: 'Shopify', SubChannel: 'MyFrido', OrderDate: '2026-12-12', masterskucode: 'FR-TEST-B2', SubCategory: 'Test Insole', ItemQty: 2, SellingPrice_Inc_GST: 500, payment_type: 'Prepaid', Order_Status: 'Delivered', City: 'Pune', Pincode: '411001', CustomerId: '7000000000001' },
  { OrderId: '#MF2600000003', Channel: 'Shopify', OrderDate: '2026-11-02', masterskucode: 'FR-TEST-A1', SubCategory: 'Test Posture Belt', ItemQty: 1, SellingPrice_Inc_GST: 1999, payment_type: 'COD', Order_Status: 'RTO', City: 'Pune', CustomerId: '7000000000001' },
  { OrderId: '#MF2600000004', Channel: 'Shopify', OrderDate: '2026-10-05', masterskucode: 'FR-TEST-B2', SubCategory: 'Test Insole', ItemQty: 1, SellingPrice_Inc_GST: 799, payment_type: 'Prepaid', Order_Status: 'Cancelled', Cancelled_At: '2026-10-05', City: 'Pune', CustomerId: '7000000000001' },
  { OrderId: '403-0000000-0000001', Channel: 'Amazon', OrderDate: '2026-12-15', masterskucode: 'FR-TEST-A1', SubCategory: 'Test Posture Belt', ItemQty: 1, SellingPrice_Inc_GST: 2199, payment_type: 'Prepaid', Order_Status: 'Dispatched', City: 'Delhi' },
  { OrderId: 'OD000000000000000001', Channel: 'Flipkart', OrderDate: '2026-12-16', masterskucode: 'FR-TEST-B2', SubCategory: 'Test Insole', ItemQty: 1, SellingPrice_Inc_GST: 649, payment_type: 'COD', Order_Status: 'Dispatched', City: 'Jaipur' },
  { OrderId: '#MF9000000002', Channel: 'Shopify', OrderDate: '2026-12-01', masterskucode: 'FR-TEST-A1', SubCategory: 'Test Posture Belt', ItemQty: 1, SellingPrice_Inc_GST: 1999, payment_type: 'Prepaid', Order_Status: 'Delivered', City: 'Mumbai', CustomerId: '7000000000002' },
];
const SHIP = [
  { awb: '10000000001', order_id: '#MF2600000001', reference_number: 'VADGOPS000001', courier_partner: 'Bluedart', clickpost_unified_status: 'Delivered', created_at: '2026-12-12 18:00:00', pickup_date: '2026-12-13 11:00:00', delivery_date: '2026-12-18 15:20:00', expected_delivery_date_by_courier_partner: '2026-12-17', out_for_delivery_attempts: '2', out_for_delivery_1st_attempt: '2026-12-17 09:00:00', out_for_delivery_2nd_attempt: '2026-12-18 09:00:00', reason_for_last_failed_delivery: 'Customer not available', time_stamp_of_last_failed_delivery: '2026-12-17 13:00:00', shipment_weight: '500', order_date: '2026-12-12 00:00:00', payment_mode: 'PREPAID', invoice_number: 'INSOPS000001', invoice_date: '2026-12-12', from_warehouse: 'Vadgaon', drop_city: 'Pune', drop_pincode: '411001', drop_phone: P1, drop_email: E1 },
  { awb: 'SF0000000001MFR', order_id: '403-0000000-0000001', courier_partner: 'Shadowfax', clickpost_unified_status: 'FailedDelivery', created_at: '2026-12-15 10:00:00', pickup_date: '2026-12-16 10:00:00', out_for_delivery_attempts: '1', out_for_delivery_1st_attempt: '2026-12-19 10:00:00', reason_for_last_failed_delivery: 'Address incomplete', time_stamp_of_last_failed_delivery: '2026-12-19 16:00:00', expected_delivery_date_by_courier_partner: '2026-12-20', shipment_weight: '0.4', payment_mode: 'PREPAID', drop_city: 'Delhi', drop_pincode: '110001', latest_remark: 'Consignee address incomplete', latest_timestamp: '2026-12-19 16:00:00' },
  { awb: '20000000000001', order_id: '#MF2600000003', courier_partner: 'Delhivery', clickpost_unified_status: 'RTO-Delivered', created_at: '2026-11-02 12:00:00', pickup_date: '2026-11-03 12:00:00', rto_mark_date: '2026-11-09 12:00:00', rto_awb: '20000000000009', payment_mode: 'COD', cod_value: '1999', drop_city: 'Pune', drop_phone: P1 },
  { awb: '30000000002', order_id: '#MF9000000002', courier_partner: 'Bluedart', clickpost_unified_status: 'Delivered', created_at: '2026-12-01 10:00:00', delivery_date: '2026-12-04 10:00:00', drop_city: 'Mumbai', drop_phone: P2 },
];
// 23 Dec 2026 golden case (canary 00154, "What's the status of the below awb …": a Bluedart AWB created 6 days earlier answered
// "No record found"). Synthetic stand-ins: 90000000017 sits in a gap of its anchor series whose window misses its day; 90000000025
// is 40 days old (outside every window); 90000000033 is stored with a trailing space and is only in the raw feed (not the report);
// 70000000041 is only a Unicommerce tracking number; 90000000058 is only the forward AWB of a return pickup.
SHIP.push(
  { awb: '90000000017', order_id: '#MF2600000090', courier_partner: 'Bluedart', clickpost_unified_status: 'Delivered', created_at: '2026-12-17 12:00:00', pickup_date: '2026-12-18 10:00:00', delivery_date: '2026-12-21 14:00:00', drop_city: 'Pune' },
  { awb: '90000000025', order_id: '#MF2600000091', courier_partner: 'Bluedart', clickpost_unified_status: 'InTransit', created_at: '2026-11-13 12:00:00', pickup_date: '2026-11-14 10:00:00', drop_city: 'Pune' },
  { awb: '90000000033 ', order_id: '#MF2600000092', courier_partner: 'Delhivery', clickpost_unified_status: 'Delivered', created_at: '2026-10-02 12:00:00', delivery_date: '2026-10-06 12:00:00', drop_city: 'Nashik', rawOnly: true },
);
// Batch A item 8: in the ClickPost REPORT table (stage 1 hit) but with no raw-feed row near that day, and in Unicommerce
const REPORT_ONLY = [{ awb: '70000000058', day: '2026-12-12' }];
const OTHER = [{ src: 'unicommerce', awb: '70000000058', order_id: 'MYN0000000002', channel: 'Myntra', courier: 'Ekart', status: 'SHIPPED', created: '2026-12-12', picked: '2026-12-13', delivered: null, rto_marked: null }, { src: 'unicommerce', awb: '70000000041', order_id: 'MYN0000000001', channel: 'Myntra', courier: 'Ekart', status: 'DELIVERED', created: '2026-12-10', picked: '2026-12-11', delivered: '2026-12-14', rto_marked: null }];
const RET = [{ awb: 'R0000000002MFR', forward_order_id: '#MF2600000093', forward_awb: '90000000058', courier_partner: 'Bluedart Reverse', created_at: '2026-12-22 10:00:00', return_status: 'Approved', clickpost_unified_status: 'PickupPending', Return_Type: 'Return', return_reason: 'Size issue' }, { awb: 'R0000000001MFR', forward_order_id: '#MF2600000001', forward_awb: '10000000001', courier_partner: 'Delhivery', created_at: '2026-12-20 10:00:00', return_status: 'Approved', clickpost_unified_status: 'PickedUp', Return_Type: 'Return', return_reason: 'Size issue', sub_reason: 'Too small', refund_status: 'Processed', refunded_amount: '1999', refund_method: 'UPI', refund_processed_on: '2026-12-22' }];
const SHOP = [
  { order_name: '#MF2600000001', order_date: '2026-12-12', financial_status: 'paid', payment_type: 'Prepaid', refunded: 0, phone: P1, email: E1, customer_id: '7000000000001' },
  { order_name: '#MF2600000003', order_date: '2026-11-02', financial_status: 'pending', payment_type: 'COD', refunded: 0, phone: P1, email: E1, customer_id: '7000000000001' },
  { order_name: '#MF9000000002', order_date: '2026-12-01', financial_status: 'paid', payment_type: 'Prepaid', refunded: 0, phone: P2, email: 'second@example.com', customer_id: '7000000000002' },
];
const CS = [
  { ticket_id: '654321', source: 'WhatsApp', channel: 'WhatsApp', group_name: 'Delivery', status: 'Resolved', ticket_type: 'Complaint', disposition: 'Delivery delay', sub_category: 'Late delivery', created: '2026-12-17', resolved: '2026-12-18', is_resolved: true, ttr_hours: 20.5, sla_status: 'Met', customer_key: '9000000001' },
  { ticket_id: '654322', source: 'Email', status: 'Open', ticket_type: 'Query', sub_category: 'Refund status', created: '2026-12-21', is_resolved: false, customer_key: E1 },
  { ticket_id: '555555', source: 'Phone', status: 'Resolved', sub_category: 'Product query', created: '2026-12-02', is_resolved: true, customer_key: 'Ravi' },
];
const GRN = [
  { GRNCode: 'G12345', GRNDate: '2026-12-10', Facility: 'Vadgaon', VendorName: 'Test Vendor Pvt Ltd', POCode: 'PORTD12345', PODate: '2026-12-01', GRNInvoiceNo: 'TV/2026/001', ItemSkuCode: 'FR-TEST-A1', ItemTypeName: 'Test Posture Belt M', QuantityReceived: 900, QuantityRejected: 10, ValuesofGoodsReceivedwithtaxes: 270000 },
  { GRNCode: 'G12345', GRNDate: '2026-12-10', Facility: 'Vadgaon', VendorName: 'Test Vendor Pvt Ltd', POCode: 'PORTD12345', GRNInvoiceNo: 'TV/2026/001', ItemSkuCode: 'FR-TEST-A2', ItemTypeName: 'Test Posture Belt L', QuantityReceived: 300, QuantityRejected: 0, ValuesofGoodsReceivedwithtaxes: 90000 },
  { GRNCode: 'G12399', GRNDate: '2026-12-14', Facility: 'Vadgaon', VendorName: 'Test Vendor Pvt Ltd', POCode: 'PORTD12345', ItemSkuCode: 'FR-TEST-A1', ItemTypeName: 'Test Posture Belt M', QuantityReceived: 500, QuantityRejected: 0, ValuesofGoodsReceivedwithtaxes: 150000 },
];
const FREIGHT = [{ awb_number: '10000000001', courier_name: 'Bluedart', month_year: 'Dec-2026', zone: 'D', charged_weight_courier: 0.5, total_cost: 68.5 }];
const CN = [{ awb: '20000000000001', reason: 'Lost/Damage', month: '2026-11-01', expected_cn: 1200, cn_received_amt: null, cn_number: null }, { awb: '10000000009', reason: 'SLA Breach', month: '2026-10-01', expected_cn: 150, cn_received_amt: 150, cn_number: 'CNBD0001' }];

const calls = [];
const in_ = (v, arr) => (arr || []).includes(v);
const inU = (v, arr) => v != null && (arr || []).includes(String(v).toUpperCase().trim());   // the SQL's UPPER(TRIM(..)) IN UNNEST
const dayOf = v => String(v || '').slice(0, 10);
const inWin = (v, p) => { assert.ok(p.from && p.to, 'every windowed query gets from / to'); const d = dayOf(v); return d >= p.from && d <= p.to; };
const TODAY = '2026-12-23';
// synthetic anchors: the MF 2600000001-2 block was issued on 12 Dec; AWB 1000000000x on 12 Dec
const base = '2024-01-01', dn = iso => Math.round((Date.parse(iso) - Date.parse(base)) / 864e5);
_setAnchors({ base, built: '2026-12-22', prefix: { orders: 3, awbs: 3 },
  orders: { 'MF|10|260|': [[dn('2026-12-11'), '2600000000', '2600000000'], [dn('2026-12-12'), '2600000001', '2600000002']] },
  awbs: { '|11|100|': [[dn('2026-12-12'), '10000000001', '10000000002']],
    // the 900… series: 90000000017 falls between two days' ranges → an anchor window of 8–11 Dec that misses its real day (17 Dec)
    '|11|900|': [[dn('2026-12-09'), '90000000001', '90000000010'], [dn('2026-12-10'), '90000000020', '90000000030']] } });
const deps = {
  today: TODAY,
  bq: async (name, p) => {
    calls.push({ name, p });
    assert.ok(SQL[name], `unknown query ${name}`);
    switch (name) {
      case 'orderLines': return FACT.filter(r => inWin(r.OrderDate, p) && (in_(r.OrderId, p.ids) || (p.base && r.OrderId.startsWith(`${p.base}_EX`))));
      case 'orderDays': return [...new Set(FACT.filter(r => inWin(r.OrderDate, p) && (in_(r.OrderId, p.ids) || (p.base && r.OrderId.startsWith(`${p.base}_EX`)))).map(r => dayOf(r.OrderDate)))].sort().map(d => ({ d }));
      case 'shipKeysByOrder': return SHIP.filter(r => inWin(r.created_at, p) && in_(r.order_id, p.ids)).map(r => ({ awb: r.awb, order_id: r.order_id, day: dayOf(r.created_at) }));
      case 'shipKeysByAwb': return SHIP.filter(r => inWin(r.created_at, p) && in_(r.awb, p.awbs)).map(r => ({ awb: r.awb, day: dayOf(r.created_at) }));
      case 'awbWhere': return [
        ...SHIP.filter(r => !r.rawOnly && (inU(r.awb, p.awbs) || inU(r.rto_awb, p.awbs))).map(r => ({ src: 'clickpost', id: r.awb, day: dayOf(r.created_at) })),
        ...RET.filter(r => inU(r.awb, p.awbs) || inU(r.forward_awb, p.awbs)).map(r => ({ src: 'clickpost_returns', id: r.awb, day: dayOf(r.created_at) })),
        ...REPORT_ONLY.filter(r => inU(r.awb, p.awbs)).map(r => ({ src: 'clickpost', id: r.awb, day: r.day })),
        ...OTHER.filter(r => inU(r.awb, p.awbs)).map(r => ({ src: r.src, id: r.awb, day: r.created }))];
      case 'awbWhereDeep': return SHIP.filter(r => inU(r.awb, p.awbs) || inU(r.rto_awb, p.awbs)).map(r => ({ src: 'clickpost', id: r.awb, day: dayOf(r.created_at) }));
      case 'shipKeysNear': return SHIP.filter(r => inWin(r.created_at, p) && (inU(r.awb, p.awbs) || inU(r.rto_awb, p.awbs))).map(r => ({ awb: r.awb, order_id: r.order_id, day: dayOf(r.created_at) }));
      case 'awbDetailUc': return OTHER.filter(r => r.src === 'unicommerce' && inU(r.awb, p.awbs));
      case 'awbDay': return SHIP.filter(r => in_(r.awb, p.awbs)).map(r => ({ awb: r.awb, order_id: r.order_id, day: dayOf(r.created_at) }));
      case 'shipDetailByAwb': return SHIP.filter(r => dayOf(r.created_at) === p.day && in_(r.awb, p.awbs)).map(r => ({ ...r, shipment_type: 'Forward' }));
      case 'shipDetail': return SHIP.filter(r => dayOf(r.created_at) === p.day && in_(r.order_id, p.ids) && in_(r.awb, p.awbs)).map(r => ({ ...r, shipment_type: 'Forward' }));
      case 'shipments': return SHIP.filter(r => in_(r.awb, p.ids) || in_(r.order_id, p.ids) || in_(r.reference_number, p.ids) || in_(r.invoice_number, p.ids));
      case 'returns': return RET.filter(r => inWin(r.created_at, p) && (in_(r.forward_order_id, p.ids) || in_(r.forward_awb, p.awbs) || in_(r.awb, p.awbs)));
      case 'ticket': return CS.filter(r => r.ticket_id === p.id);
      case 'ticketsByCustomer': return CS.filter(r => inWin(r.created, p) && in_(r.customer_key, p.keys));
      case 'customerIds': return [...new Set(SHOP.filter(r => (p.phone && r.phone.endsWith(p.phone)) || (p.email && r.email.toLowerCase() === p.email)).map(r => r.customer_id))].map(customer_id => ({ customer_id }));
      case 'customerOrders': {
        const by = new Map();
        for (const r of FACT.filter(x => x.Channel === 'Shopify' && in_(x.CustomerId, p.cids))) { const e = by.get(r.OrderId) || { OrderId: r.OrderId, OrderDate: r.OrderDate, Channel: r.Channel, Order_Status: r.Order_Status, value: 0, units: 0, City: r.City }; e.value += r.SellingPrice_Inc_GST; e.units += r.ItemQty; by.set(r.OrderId, e); }
        return [...by.values()].sort((a, b) => b.OrderDate.localeCompare(a.OrderDate));
      }
      case 'skuOrders': return FACT.filter(r => r.masterskucode === p.sku).sort((a, b) => b.OrderDate.localeCompare(a.OrderDate)).slice(0, p.n);
      case 'grn': return GRN.filter(r => r.GRNCode === p.id || r.POCode === p.id || r.GRNInvoiceNo === p.id);
      default: return [];
    }
  },
  pg: async (name, p) => {
    calls.push({ name, p });
    assert.ok(PG[name], `unknown pg query ${name}`);
    if (name === 'freight') return FREIGHT.filter(r => r.awb_number === p[0]);
    if (name === 'cnByAwb') return CN.filter(r => r.awb === p[0]);
    if (name === 'cnByNumber') return CN.filter(r => r.cn_number === p[0]);
    if (name === 'zone') return FREIGHT.filter(r => r.awb_number === p[0]).map(r => ({ zone: r.zone }));
    return [];
  },
};
const u = (tabs, extra = {}) => ({ email: `${tabs.join('_') || 'none'}@frido.test`, role: 'analyst', access: { isAdmin: false, tabs }, ...extra });
const ADMIN = { email: 'admin@frido.test', role: 'analyst', access: { isAdmin: true, tabs: [] } };
const CSU = u(['customer:support']);
const LOG = u(['logistics', 'logistics:cost:b2c', 'documents:logistics-cn']);
const ask = async (q, user = ADMIN) => { const r = await lookupAnswer(q, { user, deps }); if (SHOW) console.log(`\n### ${q}  [${user.email}]\n${r?.text}`); return r; };
const head = r => String(r?.text || '').split('\n')[0];
const noPII = (t, m) => ok(!/(?<!MF)9000000001|(?<!MF)9000000002|test\.user@|second@example/.test(String(t)), `${m}: full phone / email must never appear`);

// ── 1. detection (formats, words, Hinglish, ids alone) ──
const D = q => detectLookup(q);
ok(D('#MF2600000001')?.type === 'order' && D('#MF2600000001').id === '#MF2600000001', '1 Shopify order id alone');
ok(D('is order ka status kya hai MF2600000001')?.id === '#MF2600000001', '1 Hinglish, no "#"');
ok(D('order 403-0000000-0000001 status')?.channel === 'Amazon', '1 Amazon order');
ok(D('OD000000000000000001')?.type === 'order', '1 Flipkart order alone');
ok(D('awb 10000000001')?.type === 'awb' && D('10000000001')?.type === 'awb', '1 AWB with word and alone (11 digits)');
ok(D('SF0000000001MFR kaha hai')?.type === 'awb', '1 Shadowfax AWB, Hinglish');
ok(D('customer 9000000001')?.type === 'customer' && D('customer 9000000001').by === 'phone', '1 customer by phone');
ok(D(`${E1} ke orders`)?.type === 'customer' && D(`${E1} ke orders`).by === 'email', '1 customer by email');
ok(D('ticket 654321')?.type === 'ticket' && D('654321')?.type === 'ticket', '1 ticket id with word and alone');
ok(D('9000000002')?.type === 'ambiguous', '1 a bare 10-digit mobile-like number is ambiguous (customer or order)');
ok(D('GRN G12345')?.type === 'grn' && D('PO PORTD12345')?.type === 'po', '1 GRN and PO');
ok(D('invoice INSOPS000001')?.type === 'invoice', '1 invoice no');
ok(D('last 5 orders of FR-TEST-A1')?.type === 'sku_orders' && D('last 5 orders of FR-TEST-A1').n === 5, '1 last N orders of a SKU');
ok(D('is order ka status kya hai 12345')?.type === 'order', '1 Hinglish with a short number');
for (const q of ['D2C orders above 50000 last month', 'Posture corrector pro D2C ROAS last month', 'orders last 30 days', 'top 10 SKUs by revenue', 'Cogs of slippers', 'D2C revenue 1st Dec', 'How many orders in 2026?', 'RTO % for Delhivery in Nov', 'stock of FR-OPPC-L1'])
  ok(D(q) === null, `1 not a lookup: "${q}"`);
ok(optionPick('2') === 2 && optionPick('option 1') === 1 && optionPick('2 orders') === null, '1 numbered option replies');

// ── 2. order ──
{
  const r = await ask('#MF2600000001', CSU);
  ok(head(r) === '**Order #MF2600000001 · Delivered 18 Dec · Bluedart AWB …0001**', `2 order headline: ${head(r)}`);
  ok(/\*\*Order:\*\* placed 12 Dec 2026 · D2C \(MyFrido\) · Prepaid, no refund · ₹2,499 · 3 units · Delivered 18 Dec/.test(r.text), '2 key facts (value = Σ line totals, units; no raw refund boolean)');
  ok(/Out for delivery 2 times — 17 Dec 09:00 \(Customer not available\); 18 Dec 09:00 \(1 failed attempt before delivery\)/.test(r.text) && /Delivered 18 Dec 15:20 \(EDD 17 Dec: 1 day late\)/.test(r.text), '2 shipment: NDR attempts + EDD vs actual');
  ok(/Return requested 20 Dec 2026 · reason: Size issue – Too small/.test(r.text) && /Refund ₹1,999 \(UPI\) processed 22 Dec/.test(r.text) && /QC result: not recorded/.test(r.text), '2 return + reason + refund');
  ok(/\| FR-TEST-A1 \| Test Posture Belt \| 1 \| ₹1,999 \|/.test(r.text), '2 items table');
  ok(/\*\*Customer:\*\* phone …0001 · t…@example\.com · Pune 411001/.test(r.text), '2 customer masked');
  ok(/\*\*Support tickets \(this customer\):\*\* 2 \(1 open\) — #654321 Late delivery · Resolved/.test(r.text), '2 tickets for a Customer Support user');
  noPII(r.text, '2 order');
  const s = await ask('is order ka status kya hai MF2600000001', u(['sales:shopify']));
  ok(head(s).startsWith('**Order #MF2600000001 · Delivered') && !/Support tickets/.test(s.text), '2 Hinglish; a Sales user gets no ticket section');
  const rto = await ask('order MF2600000003', ADMIN);
  ok(head(rto) === '**Order #MF2600000003 · RTO 9 Nov (back at warehouse) · Delhivery AWB …0001**', `2 RTO headline: ${head(rto)}`);
  const amz = await ask('order 403-0000000-0000001 status', u(['sales:amazon']));
  ok(head(amz) === '**Order 403-0000000-0000001 · Delivery failed (NDR) · Shadowfax AWB …1MFR**', `2 Amazon NDR: ${head(amz)}`);
  const fk = await ask('OD000000000000000001', u(['sales:amazon']));
  ok(fk.meta.denied && /Sales → Flipkart/.test(fk.text) && !/₹/.test(fk.text), '2 a Flipkart order for an Amazon-only Sales user is refused, no numbers');
  const nf = await ask('is order ka status kya hai 12345', CSU);
  ok(nf.meta.found === false && /^\*\*No record found for order 12345\.\*\*/.test(nf.text), `2 not found: ${head(nf)}`);
  const inv = await ask('invoice INSOPS000001', CSU);
  ok(head(inv).startsWith('**Order #MF2600000001 ·'), '2 invoice no → its order');
}
// ── 3. AWB ──
{
  const r = await ask('awb 10000000001', LOG);
  ok(head(r) === '**AWB 10000000001 · Delivered 18 Dec · Bluedart**', `3 AWB headline: ${head(r)}`);
  ok(/\*\*Order:\*\* #MF2600000001 · placed 12 Dec 2026/.test(r.text) && /weight 500 g · zone D \(courier bill\)/.test(r.text), '3 AWB card: its order + zone (courier bill) + weight in grams');
  ok(/Freight billed: ₹68\.50 \(Dec-2026, 0\.5 kg charged, zone D\)/.test(r.text), '3 freight for a Logistics-cost user');
  const plain = await ask('10000000001', u(['logistics']));
  ok(head(plain) === head(r) && !/Freight/.test(plain.text), '3 AWB alone; no freight without Logistics → Cost');
  const cn = await ask('awb 20000000000001', LOG);
  ok(/Credit note \(courier\) Lost\/Damage: expected ₹1,200, pending/.test(cn.text) && /^\*\*AWB 20000000000001 · RTO 9 Nov/.test(head(cn)), '3 RTO AWB with its pending CN');
  const sf = await ask('awb SF0000000001MFR', CSU);
  ok(/last scan: Consignee address incomplete \(19 Dec 16:00\)/.test(sf.text) && /EDD 20 Dec \(passed\)/.test(sf.text) && /Needs attention:\*\* 1 failed delivery attempt/.test(sf.text), '3 in-transit AWB: last scan + EDD + NDR attention');
  const sfj = await ask('SF0000000001MFR kaha hai', CSU);
  ok(sfj.meta.journey && /^\*\*Journey · AWB SF0000000001MFR/.test(head(sfj)), '3 "kaha hai" opens the journey view');
  const den = await ask('awb 10000000001', u(['sales:shopify']));
  ok(den.meta.denied && /Logistics or Customer Support/.test(den.text), '3 a Sales-only user cannot look up an AWB');
}
// ── 4. customer ──
{
  const r = await ask('customer 9000000001', CSU);
  ok(head(r) === '**Customer …0001 · 3 orders · ₹4,498 spent · repeat**', `4 customer headline: ${head(r)}`);
  ok(/First order 5 Oct 2026 · last 12 Dec 2026 · AOV ₹2,249 · returns 1 of 3 \(33%: RTO \+ CIR\) · 1 cancelled/.test(r.text), '4 first/last, AOV, returns %, cancelled');
  ok(/Support tickets: 1 \(0 open\) — #654321/.test(r.text), '4 tickets');
  noPII(r.text, '4 customer');
  const e = await ask(`${E1} ke orders`, u(['customer']));
  ok(/^\*\*Customer t…@example\.com · 3 orders/.test(head(e)) && !/Support tickets/.test(e.text), '4 by email, masked; no tickets without Customer Support');
  noPII(e.text, '4 email');
  const den = await ask('customer 9000000001', u(['sales:all']));
  ok(den.meta.denied && /Customer Intelligence or Customer Support/.test(den.text), '4 customer lookup needs Customer access');
}
// ── 5. ticket ──
{
  const r = await ask('ticket 654321', CSU);
  ok(head(r) === '**Ticket #654321 · Resolved · WhatsApp**' && /resolved 18 Dec 2026 \(20\.5 h\) · SLA Met/.test(r.text) && /Customer: …0001\./.test(r.text), `5 ticket: ${head(r)}`);
  const a = await ask('654321', CSU);
  ok(head(a) === head(r), '5 ticket id alone');
  const nm = await ask('ticket 555555', CSU);
  ok(/Customer: R\.\n/.test(nm.text + '\n') && !/Ravi/.test(nm.text), '5 a name key is masked to its initial');
  const den = await ask('ticket 654321', u(['logistics']));
  ok(den.meta.denied && /Customer Support/.test(den.text), '5 tickets need Customer Support');
}
// ── 6. ambiguous id → options → number reply ──
{
  _resetLookups();
  const r = await ask('9000000002', ADMIN);
  ok(r.meta.type === 'ambiguous' && /This id matches 2 records/.test(r.text) && /^1\. a customer: Customer …0002/m.test(r.text) && /^2\. an order: Order #MF9000000002/m.test(r.text), `6 options:\n${r.text}`);
  noPII(r.text, '6 options');
  const pick = await ask('2', ADMIN);
  ok(head(pick).startsWith('**Order #MF9000000002 · Delivered 4 Dec'), `6 reply "2" opens the order: ${head(pick)}`);
  ok(await ask('2', ADMIN) === null, '6 the options are used once');
}
// ── 7. GRN / PO / CN / SKU orders ──
{
  const g = await ask('GRN G12345', u(['inventory:inward']));
  ok(head(g) === '**GRN G12345 · 1,200 units received · 10 Dec 2026 · Vadgaon**' && /10 rejected \(0\.8%\)/.test(g.text), `7 GRN: ${head(g)}`);
  const p = await ask('PO PORTD12345', u(['inventory:inward']));
  ok(head(p) === '**PO PORTD12345 · 2 GRNs · 1,700 units received · Test Vendor Pvt Ltd**', `7 PO: ${head(p)}`);
  const gd = await ask('GRN G12345', CSU);
  ok(gd.meta.denied, '7 GRN needs Inventory → Inward');
  const c = await ask('cn CNBD0001', LOG);
  ok(head(c) === '**Credit note CNBD0001 · ₹150 received of ₹150 expected · 1 AWB**', `7 CN: ${head(c)}`);
  const s = await ask('last 5 orders of FR-TEST-A1', u(['sales:all']));
  ok(/^\*\*Last 4 orders of FR-TEST-A1\*\* · latest 15 Dec 2026/.test(head(s)) && /\| 403-0000000-0000001 \| 15 Dec \| Amazon \| 1 \| ₹2,199 \| Dispatched \|/.test(s.text), `7 SKU orders: ${head(s)}`);
}
// ── 7b. cost: order / AWB lookups read by date window, never the 4 GB report tables ──
{
  _resetLookups();
  ok(windowFor('orders', '#MF2600000001', TODAY)?.from === '2026-12-11' && windowFor('orders', '#MF2600000001', TODAY)?.to === '2026-12-13', '7b an anchored order id → a 3-day window');
  ok(windowFor('orders', '403-0000000-0000001', TODAY) === null && windowFor('orders', '#MF2600000001_EX1', TODAY) === null, '7b Amazon ids and exchange ids get no anchor');
  ok(series('77330644484', 'awbs').key === '|11|773|' && series('SF0000000001MFR', 'awbs').key === 'SF|10|000|MFR', '7b series keys');
  const run = async (q, user = ADMIN) => { calls.length = 0; const r = await lookupAnswer(q, { user, deps }); return { r, c: [...calls] }; };
  const span = p => (Date.parse(p.to) - Date.parse(p.from)) / 864e5 + 1;
  let { r, c } = await run('#MF2600000001');
  ok(r.meta.found && r.meta.widened === 0 && c.filter(x => x.p.from).every(x => span(x.p) <= 25 || x.name === 'returns' || x.name === 'ticketsByCustomer' || x.name === 'customerOrderCount'), `7b anchored order: every window ≤ 25 days (${c.map(x => x.name + ':' + (x.p.from ? span(x.p) : '-')).join(' ')})`);
  ok(!c.some(x => ['shipments', 'customerIds', 'customerOrders'].includes(x.name)), '7b no report-table / customer query on the order path');
  ok(c.filter(x => x.name === 'shipDetail').length === 1 && c.find(x => x.name === 'shipDetail').p.day === '2026-12-12', '7b shipment detail reads ONE partition (the AWB creation day)');
  ({ r, c } = await run('order MF2600000003'));   // newer than every id of its series (25 Dec 2026 rule), really placed 2 Nov
  ok(r.meta.found && r.meta.widened === 1 && c.filter(x => x.name === 'orderLines').map(x => span(x.p)).join(',') === '1' && c.filter(x => x.name === 'orderDays').map(x => x.p.from === ALL_TIME_FROM ? 'all' : span(x.p)).join(',') === '15,all', `7b an id beyond the newest anchor tries the 14-day default, then all time: day probes, then one day of full rows (${c.filter(x => x.name === 'orderDays').map(x => x.p.from)})`);
  ({ r, c } = await run('order 403-0000000-0000001', u(['sales:amazon'])));
  ok(r.meta.found && r.meta.widened === 0 && span(c.find(x => x.name === 'orderDays').p) === LADDER.orders[0] + 1 && span(c.find(x => x.name === 'orderLines').p) === 1, '7b an Amazon id (no anchor) probes the 14-day default for its day, then reads that day');
  ({ r, c } = await run('awb 10000000001', LOG));
  ok(r.meta.found && span(c.find(x => x.name === 'shipKeysByAwb').p) <= 5 && !c.some(x => x.name === 'shipments'), '7b anchored AWB: a few days of keys, no report table');
  ({ r, c } = await run('awb 20000000000001', LOG));   // no anchor, created 2 Nov
  ok(r.meta.found && r.meta.widened === 1 && c.filter(x => x.name === 'shipKeysByAwb').length === 1 && c.filter(x => x.name === 'awbWhere').length === 1 && c.some(x => x.name === 'shipKeysNear') && c.some(x => x.name === 'shipDetail'), '7b unanchored old AWB: 14 days, then one no-window probe, then keys near its day and a pruned detail');
  ({ r, c } = await run('awb 99999999999', LOG));
  ok(r.meta.found === false && c.filter(x => x.name === 'shipKeysByAwb').length === LADDER.awbs.length && c.filter(x => x.name === 'awbWhere').length === 1 && c.filter(x => x.name === 'awbWhereDeep').length === 1 && r.meta.searchedAll, '7b not found only after the window and BOTH no-window stages (every partition)');
  ok(/Searched every date in: ClickPost shipments \(incl\. RTO AWBs\) and returns, fulfilment/.test(r.text), '7b the not-found answer says every date and every source was searched');
  // ── 23 Dec 2026 golden: the canary 00154 AWB miss ──
  ({ r, c } = await run("What's the status of the below awb 90000000017", LOG));
  ok(r.meta.found && /^\*\*AWB 90000000017 · Delivered 21 Dec · Bluedart\*\*/.test(r.text) && c.filter(x => x.name === 'shipKeysByAwb').length === 2 && !c.some(x => /^awbWhere/.test(x.name)), `7b golden: anchor window misses, the 14-day default still runs and finds it (${c.map(x => x.name).join(' ')})`);
  ({ r, c } = await run("What's the status of the below awb\n90000000017", LOG));
  ok(r.meta.found, '7b golden: the AWB on the next line');
  ({ r, c } = await run('awb 9000 0000 025 status', LOG));
  ok(r.meta.found && /AWB 90000000025 · /.test(r.text) && c.some(x => x.name === 'awbWhere') && !c.some(x => x.name === 'awbWhereDeep'), '7b typed in groups + 40 days old: stage-1 probe finds it, stage 2 not run');
  ({ r, c } = await run('awb 0090000000033', LOG));
  ok(r.meta.found && /AWB 90000000033/.test(r.text) && c.some(x => x.name === 'awbWhereDeep'), '7b leading zeros + stored with a trailing space + only in the raw feed: stage 2 (every partition) finds it');
  ({ r, c } = await run('awb 70000000041', LOG));
  ok(r.meta.found && r.meta.source === 'unicommerce' && /Found in: Unicommerce sale orders\. Not in the ClickPost tracking feed\./.test(r.text) && /Delivered 14 Dec/.test(r.text), '7b only in Unicommerce: answered from that record, says where it was found');
  // Batch A item 8 golden: ClickPost has it (report table) and so does Unicommerce: both named, never "not in ClickPost"
  ({ r, c } = await run('What is the status of awb 70000000058', LOG));
  ok(r.meta.found && /Found in: ClickPost tracking \(Logistics → Performance\), Unicommerce sale orders\./.test(r.text) && !/Not in the ClickPost/i.test(r.text)
    && JSON.stringify(r.meta.foundIn) === JSON.stringify(['clickpost', 'unicommerce']) && c.filter(x => x.name === 'shipKeysNear').length === 2, `item 8: names every source it was found in (${r.text.split('\n').find(l => /Found in/.test(l))})`);
  ({ r, c } = await run('awb 90000000058', LOG));
  ok(r.meta.found && /forward shipment of order #MF2600000093 · a return pickup was raised/.test(r.text), '7b only the forward AWB of a return pickup: answered from the returns feed');
  ok(!JSON.stringify(r.meta).includes('90000000058'), '7b the lookup meta (logged) never carries the AWB');
  ok(c.every(x => x.name !== 'shipDetail' && x.name !== 'shipDetailByAwb'), '7b a miss reads no detail');
  ({ r, c } = await run('R0000000001MFR', LOG));
  ok(r.meta.found && /^\*\*Return AWB R0000000001MFR/.test(r.text) && c.every(x => x.name === 'returns'), '7b a return AWB reads only the returns feed');
}
// ── 8. WhatsApp layout: masked, status headline, "more" ──
{
  const r = await ask('#MF2600000001', ADMIN);
  const wa = toWhatsApp(r.text, { baseUrl: 'https://nav.test', question: '#MF2600000001' });
  ok(/^\*Order #MF2600000001 · Delivered 18 Dec · Bluedart AWB …0001\*/.test(wa.text) && wa.text.length <= 1500, `8 WhatsApp headline + length (${wa.text.length})`);
  ok(/View in Navigator: https:\/\/nav\.test\/logistics\/performance_analytics/.test(wa.text), '8 Navigator link (Logistics → Performance)');
  noPII(wa.text, '8 WhatsApp');
}
// ── 9. rate limit, queries, logging ──
{
  _resetLookups();
  const busy = u(['customer:support'], { email: 'busy@frido.test' });
  let last;
  for (let i = 0; i < 31; i++) last = await ask('ticket 654321', busy);
  ok(last.meta.limited && /lookup limit \(30 an hour\)/.test(last.text), '9 the 31st lookup in an hour is refused');
  ok(Object.values(SQL).every(q => /LIMIT/.test(q) && /@\w+/.test(q) && !/\$\{/.test(q)), '9 every BigQuery lookup query is fixed text with @params and a LIMIT');
  ok(Object.values(PG).every(q => /\$1/.test(q) && /LIMIT \d+/.test(q)), '9 every Supabase lookup query uses $1 and a LIMIT');
  ok(!Object.values(SQL).some(q => /drop_name|drop_address|pickup_address|customer_name/.test(q)), '9 names and addresses are never selected');
  ok(calls.every(c => SQL[c.name] || PG[c.name]), '9 only named queries ran');
  const server = readFileSync(join(here, '..', 'server.js'), 'utf8');
  const line = server.split('\n').find(l => /target: 'chat_lookup'/.test(l)) || '';
  ok(line && !/lastUserMsg|lk\.text|\.id\b/.test(line) && /type:/.test(line) && /found:/.test(line) && /ms:/.test(line), '9 the lookup log line holds type + found + ms only');
}
// ── 10. masking + missed questions ──
{
  ok(maskPhone('+91 90000 00001') === '…0001' && maskEmail('Test.User@Example.com') === 't…@example.com' && maskKey('Ravi Kumar') === 'R.', '10 masks');
  const sc = scrub('is order ka status kya hai #MF2600000001 for 9000000001 / test.user@example.com, awb 10000000001 in Nov 2026');
  ok(!/2600000001|9000000001|test\.user|10000000001/.test(sc) && /\[id\]/.test(sc) && /\[phone\]/.test(sc) && /\[email\]/.test(sc) && /Nov 2026/.test(sc), `10 scrub: ${sc}`);
  ok(scrub('revenue 2026-12-01 to 15/12/2026') === 'revenue 2026-12-01 to 15/12/2026', '10 scrub keeps dates');
  ok(missReason({ text: '**No record found for order 12345.**', meta: { found: false } }) === 'not_found', '10 missed: not found');
  ok(missReason({ text: "I couldn't find D2C data for that range." }) === 'cant_answer', '10 missed: cannot find');
  ok(missReason({ status: 500, text: '' }) === 'error', '10 missed: error');
  ok(missReason({ text: "You don't have access to Customer Support on the dashboard" }) === null, '10 a refusal is not a miss');
  ok(missReason({ text: '**ROAS 2.67x** · Orthotics Posture Corrector Pro · D2C · Nov 2026.' }) === null, '10 a normal answer is not a miss');
  ok(missReason({ text: '**Net revenue ₹22.5 Cr**\n\nThis is a rough estimate based on partial data.' }) === 'low_confidence', '10 a hedged answer is low confidence');
  const logged = [];
  noteMissed(l => logged.push(l), { user: { email: 'x@frido.test', role: 'analyst', channel: 'whatsapp' }, question: 'order 403-0000000-0000001 ka status, phone 9000000001', status: 200, text: '**No record found for order 403-0000000-0000001.**', meta: { found: false }, path: 'lookup' });
  ok(logged.length === 1 && logged[0].target === 'navai_missed' && logged[0].reason === 'not_found' && logged[0].channel === 'whatsapp' && !JSON.stringify(logged[0]).match(/0000001|9000000001|x@frido/), `10 missed log line has no PII: ${JSON.stringify(logged[0])}`);
  const cp = 'frido-429506.production.Clickpost_Shipment_Tracking_Report';
  ok(!isAllowed(`SELECT awb, drop_phone FROM \`${cp}\` LIMIT 5`, 'bigquery') && /personal data/.test(blockReason(`SELECT awb, DROP_EMAIL FROM \`${cp}\` LIMIT 5`, 'bigquery')), '10 free SQL cannot select ClickPost contact columns');
  ok(day('18-12-2026 10:00')?.iso === '2026-12-18' && day('null') === null, '10 date parsing');
}

if (fails.length) { console.error(`test-lookups: ${fails.length} FAILED of ${n + fails.length}\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log(`test-lookups: ${n} checks passed`);
