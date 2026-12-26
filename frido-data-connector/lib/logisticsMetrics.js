// Every percentage the Logistics and Overview pages show, computed here with the pages' own formulas, so NavAI reads the %
// and never divides counts itself (15 Dec 2026: NavAI got delivered_1attempt and total_ofd_attempts, then said FASR "is not
// available"). Two scopes, never mixed:
//   logistics: Logistics → Performance. The page sends shipmentType 'forward' by default (src/App.jsx lFiltersLocal), so
//              /api/logistics is called with shipmentType forward unless the user asked for reverse / all. Card formulas
//              from src/App.jsx (KPI cards ~1099-1150, quality cards ~2260, NDR tab ~3053-3139, TAT buckets).
//   overview:  Overview → Logistics & Ops strip. /api/logistics with NO shipmentType (every direction) and the formulas of
//              logisticsMetrics() in src/overview/overviewMetrics.js, copied below unchanged (test-logistics-metrics.mjs
//              checks the copy against the original).

// ── copy of src/overview/overviewMetrics.js logisticsMetrics(), unchanged ──
export function overviewLogisticsMetrics(logisticsData) {
  const lkpi = logisticsData?.kpis || {}
  const fwd = k => lkpi[`fwd_${k}`] ?? lkpi[k]
  const lTotal = parseInt(lkpi.total_shipments) || 0
  const lDelivered = parseInt(lkpi.delivered) || 0
  const lRto = parseInt(lkpi.rto) || 0
  const lZRto = parseInt(lkpi.z_rto) || 0
  const lSla = parseInt(lkpi.sla_breach) || 0
  const lDelPct = lTotal > 0 ? lDelivered / lTotal * 100 : 0
  const lRtoPct = lTotal > 0 ? lRto / lTotal * 100 : 0
  const lZRtoPct = lTotal > 0 ? lZRto / lTotal * 100 : 0
  const lSlaPct = lTotal > 0 ? lSla / lTotal * 100 : 0
  const lFasr = lkpi.delivered_1attempt && lkpi.total_ofd_attempts ? (parseInt(lkpi.delivered_1attempt) / (parseInt(lkpi.total_ofd_attempts) || 1) * 100) : null
  const lRasr = lkpi.delivered_multi && lkpi.total_ofd_attempts ? (parseInt(lkpi.delivered_multi) / (parseInt(lkpi.total_ofd_attempts) || 1) * 100) : null
  const lAvgFul = parseFloat(fwd('avg_fulfilment')) || null
  const lAvgProcessing = parseFloat(fwd('avg_processing')) || null
  const lAvgPickup = parseFloat(fwd('avg_pickup')) || null
  const lAvgIntransit = parseFloat(fwd('avg_intransit')) || null
  const lOrdersWithOrderDate = parseInt(fwd('orders_with_order_date')) || 0
  const lOrdersPickedUp = parseInt(fwd('orders_picked_up')) || 0
  const lOrdersDeliveredTotal = parseInt(fwd('orders_delivered_total')) || 0
  const lProcessedWithin24h = parseInt(fwd('processed_within_24h')) || 0
  const lPickedUpWithin24h = parseInt(fwd('picked_up_within_24h')) || 0
  const lDeliveredWithin3dPickup = parseInt(fwd('delivered_within_3d_of_pickup')) || 0
  const lDeliveredWithin5dOrder = parseInt(fwd('delivered_within_5d_of_order')) || 0
  const lProcessedWithin24hPct = lOrdersWithOrderDate > 0 ? lProcessedWithin24h / lOrdersWithOrderDate * 100 : null
  const lPickedUpWithin24hPct = lOrdersPickedUp > 0 ? lPickedUpWithin24h / lOrdersPickedUp * 100 : null
  const lDeliveredWithin3dPickupPct = lOrdersDeliveredTotal > 0 ? lDeliveredWithin3dPickup / lOrdersDeliveredTotal * 100 : null
  const lDeliveredWithin5dOrderPct = lOrdersDeliveredTotal > 0 ? lDeliveredWithin5dOrder / lOrdersDeliveredTotal * 100 : null
  const lNdrDenom = parseInt(lkpi.ndr_denom_attempted) || 0
  const lNdrCount = parseInt(lkpi.ndr_count) || 0
  const lNdrResolvedDelivered = parseInt(lkpi.ndr_resolved_delivered) || 0
  const lNdrPct = lNdrDenom > 0 ? lNdrCount / lNdrDenom * 100 : null
  const lNdrResolvedPct = lNdrCount > 0 ? lNdrResolvedDelivered / lNdrCount * 100 : null
  const lAvgRtoTat = parseFloat(fwd('avg_rto_tat')) || null
  const lAvgAwbToRtoMark = parseFloat(lkpi.fwd_avg_awb_to_rto_mark) || null
  const lAvgAwbToRtoDelivered = parseFloat(lkpi.fwd_avg_awb_to_rto_delivered) || null
  const lRtoCompleted = parseInt(fwd('rto_completed')) || 0
  const lRtoDeliveredWithin5dMark = parseInt(fwd('rto_delivered_within_5d_of_mark')) || 0
  const lRtoDeliveredWithin10dMark = parseInt(fwd('rto_delivered_within_10d_of_mark')) || 0
  const lRtoDeliveredWithin5dMarkPct = lRtoCompleted > 0 ? lRtoDeliveredWithin5dMark / lRtoCompleted * 100 : null
  const lRtoDeliveredWithin10dMarkPct = lRtoCompleted > 0 ? lRtoDeliveredWithin10dMark / lRtoCompleted * 100 : null
  const lRvpCreated = parseInt(lkpi.rvp_created) || 0
  const lRvpDone = parseInt(lkpi.rvp_done) || 0
  const lRvpDelivered = parseInt(lkpi.rvp_delivered) || 0
  const lRvpDoneWithin2d = parseInt(lkpi.rvp_done_within_2d_of_created) || 0
  const lRvpDeliveredWithin5d = parseInt(lkpi.rvp_delivered_within_5d_of_done) || 0
  const lRvpDoneWithin2dPct = lRvpCreated > 0 ? lRvpDoneWithin2d / lRvpCreated * 100 : null
  const lRvpDeliveredWithin5dPct = lRvpDone > 0 ? lRvpDeliveredWithin5d / lRvpDone * 100 : null
  const lAvgRvpCreatedToPickup = parseFloat(lkpi.avg_rvp_created_to_pickup) || null
  const lAvgRvpPickupToDelivery = parseFloat(lkpi.avg_rvp_pickup_to_delivery) || null
  const lAvgRvpTat = parseFloat(lkpi.avg_rvp_tat) || null
  return {
    lTotal, lDelivered, lRto, lZRto, lSla, lDelPct, lRtoPct, lZRtoPct, lSlaPct, lFasr, lRasr, lAvgFul,
    lAvgProcessing, lAvgPickup, lAvgIntransit, lOrdersWithOrderDate, lOrdersPickedUp, lOrdersDeliveredTotal,
    lProcessedWithin24h, lPickedUpWithin24h, lDeliveredWithin3dPickup, lDeliveredWithin5dOrder,
    lProcessedWithin24hPct, lPickedUpWithin24hPct, lDeliveredWithin3dPickupPct, lDeliveredWithin5dOrderPct,
    lNdrDenom, lNdrCount, lNdrResolvedDelivered, lNdrPct, lNdrResolvedPct, lAvgAwbToRtoMark, lAvgAwbToRtoDelivered,
    lAvgRtoTat, lRtoCompleted, lRtoDeliveredWithin5dMark, lRtoDeliveredWithin10dMark, lRtoDeliveredWithin5dMarkPct, lRtoDeliveredWithin10dMarkPct,
    lRvpCreated, lRvpDone, lRvpDelivered, lRvpDoneWithin2d, lRvpDeliveredWithin5d, lRvpDoneWithin2dPct, lRvpDeliveredWithin5dPct,
    lAvgRvpCreatedToPickup, lAvgRvpPickupToDelivery, lAvgRvpTat,
  }
}
// ── end of copy ──

const num = v => (v == null || v === '' ? 0 : Number(v) || 0);
const pctOf = (a, b) => (num(b) ? +((num(a) / num(b)) * 100).toFixed(2) : null);
const sum = (rows, key) => (rows || []).reduce((t, r) => t + num(r?.[key]), 0);
const days = v => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : +Number(v).toFixed(2));

// NDR, ONE definition on every page (decided 15 Dec 2026, dashboard branch fix/ndr-definition): NDR = shipments whose first
// delivery attempt failed = attempted (>= 1 OFD attempt) - delivered on the 1st attempt. NDR % = NDR ÷ attempted;
// NDR resolved % = NDR shipments later delivered (delivered after > 1 attempt) ÷ NDR. Nov 2026 live: 45,717 ÷ 2,05,807 = 22.2 %.
const ndrN = k => Math.max(0, num(k.total_ofd_attempts) - num(k.delivered_1attempt));
const ndrPct = k => ({ ndr_pct: pctOf(ndrN(k), k.total_ofd_attempts), ndr_resolved_pct: pctOf(k.delivered_multi, ndrN(k)) });

// Logistics → Performance, every card / column the page builds from counts. `data` = the endpoint response (or the static
// file's `current`).
export function logisticsPageMetrics(data) {
  const k = data?.kpis || {};
  const total = num(k.total_shipments);
  const tc = ['delivered', 'bucket_0_1', 'bucket_2_3', 'bucket_4_5', 'bucket_5plus'].map(x => sum(data?.tatByCourier, x));
  const share = keys => { const v = keys.map(x => sum(data?.tatByFacility, x)); const t = v.reduce((a, b) => a + b, 0); return v.map(x => pctOf(x, t)); };
  const hasSla = k.avg_sla != null;
  return {
    counts: {
      total_shipments: total, delivered: num(k.delivered), rto: num(k.rto), cancelled: num(k.cancelled), lost_damaged: num(k.lost_damaged),
      total_ofd_attempts: num(k.total_ofd_attempts), delivered_1attempt: num(k.delivered_1attempt), delivered_multi: num(k.delivered_multi),
      z_rto: num(k.z_rto), on_time: num(k.on_time), sla_breach: num(k.sla_breach),
      ndr_shipments: ndrN(k), ndr_later_delivered: num(k.delivered_multi), shipments_with_1plus_attempt: num(k.total_ofd_attempts),
    },
    pct: {
      delivered_pct: pctOf(k.delivered, total),                       // hero "Delivered" = delivered ÷ shipments
      rto_pct: pctOf(k.rto, total),                                   // RTO % card
      fasr_pct: pctOf(k.delivered_1attempt, k.total_ofd_attempts),    // FASR % (of att.) card
      fasr_pct_of_shipments: pctOf(k.delivered_1attempt, total),      // FASR card sub-value
      rasr_pct: pctOf(k.delivered_multi, k.total_ofd_attempts),       // RASR % (of att.) card
      multi_att_del_pct_of_shipments: pctOf(k.delivered_multi, total),// Multi-Att Del card sub-value
      attempted_pct_of_shipments: pctOf(k.total_ofd_attempts, total), // Total Attempted card sub-value
      z_rto_pct_of_shipments: pctOf(k.z_rto, total),                  // Z-RTO card + courier table "Z-RTO %"
      z_rto_pct_of_rto: pctOf(k.z_rto, k.rto),                        // Delivery quality "Zero Attempt RTO"
      first_attempt_pct_of_delivered: pctOf(k.delivered_1attempt, k.delivered), // Delivery quality "1st Attempt Delivery"
      multi_attempt_pct_of_delivered: pctOf(k.delivered_multi, k.delivered),    // Delivery quality "Multi Attempt Delivery"
      on_time_pct_of_delivered: hasSla ? pctOf(k.on_time, k.delivered) : null,  // "On-Time Delivery"
      sla_breach_pct: hasSla ? pctOf(k.sla_breach, total) : null,               // "SLA Breach" card (÷ all shipments)
      edd_breach_pct: (num(k.on_time) || num(k.sla_breach)) ? pctOf(k.sla_breach, num(k.on_time) + num(k.sla_breach)) : null, // tables "EDD Breach %"
      cancel_pct: pctOf(k.cancelled, total),                          // tables "Cancel %"
      ...ndrPct(k),                                                    // NDR % and NDR resolved % (one definition, see ndrPct)
    },
    tat_days: {
      avg_processing: days(k.avg_processing), avg_pickup: days(k.avg_pickup), avg_intransit_s2d: days(k.avg_intransit),
      avg_fulfilment_o2d: days(k.avg_fulfilment), avg_rto_tat: days(k.avg_rto_tat), avg_s2a: days(k.avg_s2a), avg_committed_sla: days(k.avg_sla),
    },
    tat_buckets_pct: {
      intransit_0_2d_2_4d_4_5d_over5d: tc.slice(1).map(x => pctOf(x, tc[0])),
      pickup_0_12h_12_24h_24_48h_over48h: share(['proc_0_12h', 'proc_12_24h', 'proc_24_48h', 'proc_48plus']),
      processing_0_1d_2_3d_4_5d_over5d: share(['op_0_1', 'op_2_3', 'op_4_5', 'op_5plus']),
      fulfilment_0_1d_2_3d_4_5d_over5d: share(['ord_0_1', 'ord_2_3', 'ord_4_5', 'ord_5plus']),
    },
  };
}

// Per-courier rows of the courier table (FASR / RASR / RTO / Z-RTO / cancel / EDD breach), same formulas as the page.
export function courierRows(data) {
  return (data?.byCourier || []).map(r => ({
    courier: r.courier_group, shipments: num(r.total),
    delivered_pct: pctOf(r.delivered, r.total), rto_pct: pctOf(r.rto, r.total),
    fasr_pct: pctOf(r.d1, r.ofd_total), rasr_pct: pctOf(r.rasr_num || 0, r.ofd_total),
    z_rto_pct: pctOf(r.z_rto, r.total), cancel_pct: pctOf(r.cancelled, r.total),
    edd_breach_pct: (num(r.on_time) || num(r.sla_breach)) ? pctOf(r.sla_breach, num(r.on_time) + num(r.sla_breach)) : null,
  })).sort((a, b) => b.shipments - a.shipments);
}

const r2 = v => (v == null ? null : +Number(v).toFixed(2));
export function overviewPageMetrics(data) {
  const m = overviewLogisticsMetrics(data);
  return {
    counts: { total_shipments: m.lTotal, delivered: m.lDelivered, rto: m.lRto, z_rto: m.lZRto, sla_breach: m.lSla, ndr_shipments: ndrN(data?.kpis || {}), ndr_later_delivered: num(data?.kpis?.delivered_multi), shipments_with_1plus_attempt: num(data?.kpis?.total_ofd_attempts) },
    pct: {
      delivered_pct: r2(m.lDelPct), rto_pct: r2(m.lRtoPct), sla_breach_pct: r2(m.lSlaPct), z_rto_pct: r2(m.lZRtoPct), fasr_pct: r2(m.lFasr), rasr_pct: r2(m.lRasr),
      ...ndrPct(data?.kpis || {}), // NOT the copy's lNdrPct / lNdrResolvedPct (old >= 2 attempts definition, replaced by fix/ndr-definition)
      sla_processed_within_24h_pct: r2(m.lProcessedWithin24hPct), sla_picked_up_within_24h_pct: r2(m.lPickedUpWithin24hPct),
      sla_delivered_within_3d_of_pickup_pct: r2(m.lDeliveredWithin3dPickupPct), sla_delivered_within_5d_of_order_pct: r2(m.lDeliveredWithin5dOrderPct),
      sla_rto_delivered_within_5d_of_mark_pct: r2(m.lRtoDeliveredWithin5dMarkPct), sla_rto_delivered_within_10d_of_mark_pct: r2(m.lRtoDeliveredWithin10dMarkPct),
      sla_rvp_done_within_2d_pct: r2(m.lRvpDoneWithin2dPct), sla_rvp_delivered_within_5d_pct: r2(m.lRvpDeliveredWithin5dPct),
    },
    tat_days: {
      order_to_awb: r2(m.lAvgProcessing), awb_to_pickup: r2(m.lAvgPickup), pickup_to_delivery: r2(m.lAvgIntransit), order_to_delivery: r2(m.lAvgFul),
      awb_to_rto_mark: r2(m.lAvgAwbToRtoMark), rto_mark_to_rto_delivered: r2(m.lAvgRtoTat), awb_to_rto_delivered: r2(m.lAvgAwbToRtoDelivered),
      rvp_to_pickup: r2(m.lAvgRvpCreatedToPickup), rvp_pickup_to_delivery: r2(m.lAvgRvpPickupToDelivery), rvp_to_delivery: r2(m.lAvgRvpTat),
    },
  };
}

const SCOPE_TEXT = {
  logistics: 'Logistics → Performance page scope',
  overview: 'Overview → Logistics & Ops strip scope: EVERY direction (forward + reverse), as the Overview page queries it; FASR/RASR/RTO here differ from the Logistics page (forward). Use this only when the user asks about the Overview page',
};

// One NDR definition for every scope, stated next to the numbers so the model never builds another one.
const NDR_LABEL = 'NDR: quote ndr_pct as "NDR %" = shipments whose first delivery attempt failed ÷ shipments with at least 1 delivery attempt, and ndr_resolved_pct as "NDR resolved %" = NDR shipments later delivered ÷ NDR shipments. This is the only NDR definition (Logistics and Overview pages). Never quote another NDR count or %.';

function block(title, obj, unit, seen) {
  const lines = Object.entries(obj).map(([k, v]) => {
    let s;
    if (v == null) s = 'n/a (no data for this range)';
    else if (Array.isArray(v)) s = v.map(x => (x == null ? 'n/a' : `${x}${unit}`)).join(' | ');
    else s = unit === '' ? Number(v).toLocaleString('en-IN') : `${v}${unit}`;
    if (seen && v != null && !Array.isArray(v)) { seen.add(String(v)); if (unit === '') seen.add(Number(v).toLocaleString('en-IN')); }
    return `${k}\t${s}`;
  });
  return [`-- ${title}`, ...lines].join('\n');
}

// Text block put at the top of every logistics result. shipmentType: the direction actually queried.
export function logisticsMetricsText(data, { scope = 'logistics', shipmentType = 'forward', range, prevRange, previous } = {}, seen) {
  const m = scope === 'overview' ? overviewPageMetrics(data) : logisticsPageMetrics(data);
  const dir = scope === 'overview' ? 'all directions' : (shipmentType || 'all');
  const out = [
    'PAGE METRICS (computed by the connector with the dashboard page\'s own formulas). Quote these values as they are; never divide counts yourself and never say a metric shown here is not available.',
    `scope: ${SCOPE_TEXT[scope]} · shipments: ${dir}${range ? ` · range ${range}` : ''}`,
    NDR_LABEL,
    block('percentages (%)', m.pct, '%', seen),
    block('averages (days)', m.tat_days, ' d', seen),
  ];
  if (m.tat_buckets_pct) out.push(block('TAT buckets (% of shipments in each bucket)', m.tat_buckets_pct, '%', seen));
  out.push(block('counts', m.counts, '', seen));
  if (scope === 'logistics') {
    const rows = courierRows(data).slice(0, 12);
    if (rows.length) out.push(['-- by courier (page courier table)', 'courier\tshipments\tdelivered_pct\trto_pct\tfasr_pct\trasr_pct\tz_rto_pct\tcancel_pct\tedd_breach_pct',
      ...rows.map(r => { for (const v of Object.values(r)) if (typeof v === 'number') seen?.add(String(v)); return [r.courier, r.shipments.toLocaleString('en-IN'), r.delivered_pct, r.rto_pct, r.fasr_pct, r.rasr_pct, r.z_rto_pct, r.cancel_pct, r.edd_breach_pct].map(v => v ?? 'n/a').join('\t'); })].join('\n'));
  }
  if (previous?.kpis) {
    const p = scope === 'overview' ? overviewPageMetrics(previous) : logisticsPageMetrics(previous);
    out.push(block(`previous period${prevRange ? ` ${prevRange}` : ''} — percentages (%)`, p.pct, '%', seen));
  }
  return out.join('\n');
}

// Which scope / direction a logistics call or file stands for.
export function logisticsScope(endpoint, args = {}) {
  if (endpoint === 'logistics') {
    if (args.scope === 'overview') return { scope: 'overview', shipmentType: null };
    const st = String(args.params?.shipmentType || 'forward').toLowerCase();
    return { scope: 'logistics', shipmentType: ['forward', 'reverse', 'all'].includes(st) ? st : 'forward' };
  }
  const m = /^logistics-data(?:-(forward|reverse))?(?:-(cod|prepaid|lastmonth))?$/.exec(endpoint);
  if (!m) return null;
  if (!m[1]) return { scope: 'overview', shipmentType: null, file: true };
  return { scope: 'logistics', shipmentType: m[1] + (m[2] === 'lastmonth' ? ' (last full month)' : m[2] ? ` (${m[2]} only)` : ''), file: true };
}
