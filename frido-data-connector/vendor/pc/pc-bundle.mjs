import { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);

// .pc-src/src/config/cogsBands.js
var COGS_BANDS = [
  { upTo: 500, pct: 0.08, label: "\u2264 \u20B9500" },
  { upTo: 1e3, pct: 0.08, label: "\u20B9500 \u2013 1K" },
  { upTo: 2e3, pct: 0.08, label: "\u20B91K \u2013 2K" },
  { upTo: 5e3, pct: 0.07, label: "\u20B92K \u2013 5K" },
  { upTo: 1e4, pct: 0.06, label: "\u20B95K \u2013 10K" },
  { upTo: 25e3, pct: 0.03, label: "\u20B910K \u2013 25K" },
  { upTo: Infinity, pct: 0.015, label: "> \u20B925K" }
];
function bandFor(base) {
  if (!(base > 0)) return null;
  return COGS_BANDS.find((b) => base <= b.upTo);
}

// .pc-src/src/config/productCostVendors.js
var EXCLUDED_VENDORS = [
  // 'Example Distributors Pvt Ltd',
];
var norm = (s) => String(s || "").trim().replace(/\s+/g, " ").toLowerCase();
var LISTED = new Set(EXCLUDED_VENDORS.map(norm));
function vendorExclusion(vendor, list = null) {
  if (/stockist/i.test(String(vendor || ""))) return "vendor is a stockist";
  const set = list ? new Set(list.map(norm)) : LISTED;
  return set.has(norm(vendor)) ? "vendor on the exclusion list" : null;
}

// .pc-src/api/_productCostCalc.js
function normName(s) {
  return String(s || "").replace(/ï¿½|�/g, " ").toLowerCase().replace(/['’′`]/g, "").replace(/[-_]/g, "-").replace(/\s*-\s*/g, "-").replace(/[^a-z0-9-]+/g, "").trim();
}
var skuKey = (s) => String(s || "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
var monthOf = (ymd) => String(ymd).slice(0, 7);
function addMonths(ym, n) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
function monthsBetween(a, b) {
  const out = [];
  for (let m = a; m <= b; m = addMonths(m, 1)) out.push(m);
  return out;
}
function addDays(ymd, n) {
  const d = /* @__PURE__ */ new Date(`${String(ymd).slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function correctedDate(date, insertedAt, fixAt) {
  if (!date) return null;
  const d = String(date).slice(0, 10);
  if (fixAt && insertedAt && new Date(insertedAt) >= new Date(fixAt)) return d;
  return addDays(d, 1);
}
var isPkgSku = (sku, pkgMasterKeys) => /-PKG$/i.test(sku) || pkgMasterKeys.has(skuKey(sku));
function buildResolver(mappingRows, pkgMasterKeys) {
  const exact = /* @__PURE__ */ new Map(), idx = /* @__PURE__ */ new Map();
  const add = (m, k, sku) => {
    if (!k) return;
    if (!m.has(k)) m.set(k, /* @__PURE__ */ new Set());
    m.get(k).add(sku);
  };
  for (const r of mappingRows) {
    const sku = String(r.masterskucode || "").trim();
    if (!sku || sku.toLowerCase() === "not found") continue;
    add(exact, String(r.productid || "").trim(), sku);
    add(idx, normName(r.productid), sku);
  }
  const multi = /* @__PURE__ */ new Map();
  const memo = /* @__PURE__ */ new Map();
  function resolve(name, kind) {
    const mk = `${kind}|${name}`;
    if (memo.has(mk)) return memo.get(mk);
    const set = exact.get(String(name || "").trim()) || idx.get(normName(name));
    let out;
    if (!set || !set.size) out = { sku: null, reason: "unmapped" };
    else if (set.size === 1) out = { sku: [...set][0] };
    else {
      const skus = [...set];
      const pick = skus.filter((s) => kind === "packaging" ? isPkgSku(s, pkgMasterKeys) : !isPkgSku(s, pkgMasterKeys));
      const sku = pick.length === 1 ? pick[0] : null;
      const k = String(name).trim();
      const e = multi.get(k) || { name: k, skus, chosen: {} };
      e.chosen[kind] = sku || "unresolved (left out)";
      multi.set(k, e);
      out = sku ? { sku, multi: true } : { sku: null, reason: "ambiguous" };
    }
    memo.set(mk, out);
    return out;
  }
  return { resolve, multi };
}
var isStockistBuyback = (r, list = null) => vendorExclusion(r.vendor_name, list) != null;
var lineKey = (ledger, date, r) => [ledger, date, String(r.voucher_no || "").trim(), String(r.product_name || "").trim(), Number(r.quantity), Math.round(Number(r.line_item_gross_total_exc_gst) * 100) / 100].join("|");
var REVERSAL_VALUE_TOL = 0.01;
function debitReversals(raw, fixAt) {
  const k = (r) => `${normName(r.product_name)}|${normName(r.vendor_name)}|${Math.abs(Number(r.quantity))}`;
  const notes = /* @__PURE__ */ new Map();
  for (const r of raw) {
    if (String(r.voucher_type || "").trim() !== "Debit Note") continue;
    const q = Math.abs(Number(r.quantity)), v = Math.abs(Number(r.line_item_gross_total_exc_gst));
    if (!(q > 0) || !(v > 0)) continue;
    const key = k(r);
    if (!notes.has(key)) notes.set(key, []);
    notes.get(key).push({ date: correctedDate(r.date, r.inserted_at, fixAt), voucher: String(r.voucher_no || "").trim(), value: v, used: false });
  }
  const out = /* @__PURE__ */ new Map();
  if (!notes.size) return out;
  for (const list of notes.values()) list.sort((a, b) => a.date < b.date ? -1 : 1);
  const purchases = raw.filter((r) => String(r.voucher_type || "").trim() === "Purchase" && Number(r.quantity) > 0 && notes.has(k(r))).map((r) => ({ r, date: correctedDate(r.date, r.inserted_at, fixAt), value: Number(r.line_item_gross_total_exc_gst) })).sort((a, b) => a.date < b.date ? -1 : 1);
  for (const p of purchases) {
    const n = notes.get(k(p.r)).find((x) => !x.used && x.date <= p.date && Math.abs(x.value - p.value) <= REVERSAL_VALUE_TOL * x.value);
    if (n) {
      n.used = true;
      out.set(p.r, n);
    }
  }
  return out;
}
function prepareLines(raw, resolver, kind, fixAt, { excludeStockist = false, excludedVendors = null, reviewExclude = null, ledger = kind === "packaging" ? "packaging" : "domestic" } = {}) {
  const lines = [];
  const unmapped = /* @__PURE__ */ new Map();
  const excluded = /* @__PURE__ */ new Map();
  const reviewExcluded = [];
  const reversals = [];
  const matched = debitReversals(raw, fixAt), firstBuy = /* @__PURE__ */ new Map(), reversed = /* @__PURE__ */ new Map();
  for (const r of raw) {
    if (matched.has(r) || String(r.voucher_type || "").trim() !== "Purchase" || !(Number(r.quantity) > 0)) continue;
    const { sku } = resolver.resolve(r.product_name, kind);
    if (!sku) continue;
    const d = correctedDate(r.date, r.inserted_at, fixAt), k = skuKey(sku);
    if (!firstBuy.has(k) || d < firstBuy.get(k)) firstBuy.set(k, d);
  }
  for (const [r, n] of matched) {
    const { sku } = resolver.resolve(r.product_name, kind), f = sku ? firstBuy.get(skuKey(sku)) : null;
    if (f && f <= correctedDate(r.date, r.inserted_at, fixAt)) reversed.set(r, n);
  }
  for (const r of raw) {
    if (String(r.voucher_type || "").trim() !== "Purchase") continue;
    const qty = Number(r.quantity);
    const value = Number(r.line_item_gross_total_exc_gst);
    if (!(qty > 0) || !Number.isFinite(value)) continue;
    const date = correctedDate(r.date, r.inserted_at, fixAt);
    const lk = lineKey(ledger, date, r);
    if (reversed.has(r)) {
      const n = reversed.get(r), { sku: sku2 } = resolver.resolve(r.product_name, kind);
      reversals.push({ ledger, date, vendor: String(r.vendor_name || "").trim() || "(no vendor)", voucher: String(r.voucher_no || "").trim(), name: String(r.product_name || "").trim(), sku: sku2 || null, qty, value, rate: value / qty, noteDate: n.date, noteVoucher: n.voucher, reason: `Re-books debit note ${n.voucher} of ${n.date}` });
      continue;
    }
    if (reviewExclude?.has(lk)) {
      const { sku: sku2 } = resolver.resolve(r.product_name, kind);
      reviewExcluded.push({ lk, ledger, sku: sku2, key: sku2 ? skuKey(sku2) : null, date, month: monthOf(date), name: String(r.product_name || "").trim(), vendor: String(r.vendor_name || "").trim() || "(no vendor)", voucher: String(r.voucher_no || "").trim(), qty, value, adj: reviewExclude.get(lk) });
      continue;
    }
    if (excludeStockist && isStockistBuyback(r, excludedVendors)) {
      const k = `${date}|${String(r.voucher_no || "").trim()}`;
      const e = excluded.get(k) || { date, vendor: String(r.vendor_name || "").trim(), voucher: String(r.voucher_no || "").trim(), lines: 0, qty: 0, value: 0, reason: vendorExclusion(r.vendor_name, excludedVendors) };
      e.lines += 1;
      e.qty += qty;
      e.value += value;
      excluded.set(k, e);
      continue;
    }
    const { sku, reason } = resolver.resolve(r.product_name, kind);
    if (!sku) {
      const k = String(r.product_name || "").trim();
      const u = unmapped.get(k) || { name: k, reason, value: 0, qty: 0, lines: 0, lastDate: null };
      u.value += value;
      u.qty += qty;
      u.lines += 1;
      if (!u.lastDate || date > u.lastDate) u.lastDate = date;
      unmapped.set(k, u);
      continue;
    }
    lines.push({ sku, key: skuKey(sku), date, month: monthOf(date), name: String(r.product_name || "").trim(), vendor: String(r.vendor_name || "").trim() || "(no vendor)", voucher: String(r.voucher_no || "").trim(), qty, value, unit: String(r.unit_of_measure || "").trim() || null, lk, ins: r.inserted_at || null });
  }
  return { lines, unmapped: [...unmapped.values()].sort((a, b) => b.value - a.value), excluded: [...excluded.values()].sort((a, b) => a.date < b.date ? 1 : -1), reviewExcluded, reversals: reversals.sort((a, b) => a.date < b.date ? 1 : -1) };
}
function overrideAt(list, m, bought) {
  if (!list?.length) return null;
  let best = null;
  for (const o of list) {
    if (m < o.from_month) continue;
    if (o.to_month) {
      if (m > o.to_month) continue;
    } else if ([...bought || /* @__PURE__ */ new Map()].some(([b, ins]) => b >= o.from_month && b <= m && ins && o.created_at && String(ins) > String(o.created_at))) continue;
    if (!best || String(o.created_at || "") > String(best.created_at || "")) best = o;
  }
  return best;
}
var boughtOf = (byMonth) => new Map([...byMonth || /* @__PURE__ */ new Map()].filter(([, e]) => e.qty > 0).map(([m, e]) => [m, e.lastIns || null]));
function rateOutliers(lines, hi = 2, lo = 0.5) {
  const bySku = /* @__PURE__ */ new Map();
  for (const l of lines) {
    if (!bySku.has(l.key)) bySku.set(l.key, []);
    bySku.get(l.key).push(l);
  }
  const med = (a) => {
    const s = [...a].sort((x, y) => x - y), n = s.length;
    return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  };
  const out = [];
  for (const list of bySku.values()) {
    if (list.length < 3) continue;
    const usual = med(list.map((o) => o.value / o.qty));
    for (const l of list) {
      const rate = l.value / l.qty, ratio = usual > 0 ? rate / usual : null;
      if (ratio != null && (ratio > hi || ratio < lo)) out.push({ date: l.date, vendor: l.vendor, voucher: l.voucher, name: l.name, sku: l.sku, qty: l.qty, rate, usualRate: usual, ratio });
    }
  }
  return out.sort((a, b) => Math.abs(Math.log(b.ratio)) - Math.abs(Math.log(a.ratio)));
}
function monthly(lines) {
  const by = /* @__PURE__ */ new Map();
  for (const l of lines) {
    if (!by.has(l.key)) by.set(l.key, /* @__PURE__ */ new Map());
    const m = by.get(l.key);
    const e = m.get(l.month) || { qty: 0, value: 0, vendors: /* @__PURE__ */ new Map(), lastDate: null };
    e.qty += l.qty;
    e.value += l.value;
    const v = e.vendors.get(l.vendor) || { qty: 0, value: 0 };
    v.qty += l.qty;
    v.value += l.value;
    e.vendors.set(l.vendor, v);
    if (!e.lastDate || l.date > e.lastDate) e.lastDate = l.date;
    if (l.ins && (!e.lastIns || l.ins > e.lastIns)) e.lastIns = l.ins;
    m.set(l.month, e);
  }
  return by;
}
function rateSeries(byMonth, lastMonth) {
  const out = /* @__PURE__ */ new Map();
  const first = [...byMonth.keys()].sort()[0];
  if (!first) return out;
  let carry = null;
  for (const m of monthsBetween(first, lastMonth > first ? lastMonth : first)) {
    const e = byMonth.get(m);
    if (e && e.qty > 0) {
      carry = { rate: e.value / e.qty, from: m, vendors: e.vendors };
      out.set(m, { rate: carry.rate, basis: "ledger", from: m, qty: e.qty, value: e.value, vendors: e.vendors });
    } else if (carry) {
      out.set(m, { rate: carry.rate, basis: "carried", from: carry.from, qty: 0, value: 0, vendors: carry.vendors });
    }
  }
  return out;
}
var toNum = (v) => {
  if (v == null || v === "") return null;
  const n = Number(String(v).replace(/[^0-9.-]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
};
var BASIS_RANK = { ledger: 0, override: 1, carried: 1, master: 2, missing: 3 };
function packagingContext({ pkgLines, pkgMasterByKey, bom, lastMonth, overrides = null }) {
  const pkgMonthly = monthly(pkgLines);
  const pkgSeries = new Map([...pkgMonthly].map(([k, m]) => [k, rateSeries(m, lastMonth)]));
  function pkgCost(key, month) {
    const o = overrides?.get(key) ? overrideAt(overrides.get(key), month, boughtOf(pkgMonthly.get(key))) : null;
    if (o) return { cost: Number(o.rate), basis: "override", from: o.from_month, adjId: o.id };
    const s = pkgSeries.get(key)?.get(month);
    if (s) return { cost: s.rate, basis: s.basis, from: s.from };
    const master = toNum(pkgMasterByKey.get(key)?.cost_per_unit);
    if (master != null) return { cost: master, basis: "master", from: null };
    return { cost: null, basis: "missing", from: null };
  }
  const bomByKey = /* @__PURE__ */ new Map();
  for (const b of bom) {
    const k = skuKey(b.product_code);
    if (!k) continue;
    if (!bomByKey.has(k)) bomByKey.set(k, []);
    bomByKey.get(k).push({ pkgSku: String(b.packaging_sku || "").trim(), pkgKey: skuKey(b.packaging_sku), qty: Number(b.qty_per_unit) || 0 });
  }
  function packagingFor(key, month) {
    const lines = bomByKey.get(key);
    if (!lines || !lines.length) return { cost: 0, basis: "noBom", lines: [] };
    let cost = 0, worst = "ledger";
    const detail = lines.map((l) => {
      const c = pkgCost(l.pkgKey, month);
      if (c.cost != null) cost += c.cost * l.qty;
      if (BASIS_RANK[c.basis] > BASIS_RANK[worst]) worst = c.basis;
      const pm = pkgMasterByKey.get(l.pkgKey);
      return { pkgSku: l.pkgSku, pkgKey: l.pkgKey, name: pm?.packaging_name || null, type: pm?.packaging_type || null, qty: l.qty, cost: c.cost, basis: c.basis, from: c.from, ...c.adjId ? { adjId: c.adjId } : {} };
    });
    return { cost, basis: worst, lines: detail };
  }
  return { pkgSeries, bomByKey, packagingFor, pkgCost };
}
var PKG_WORDS = /\b(box|boxes|carton|cartons|packag\w*|packing|mailer|polybag|poly bag|corrugat\w*|thermocol|epe|bubble|stretch film|bopp|label|labels|lable|sticker|stickers|pouch)\b/i;
var BULK_UNITS = /^(kg|kgs|rol|roll|rolls|box|boxes|set|sets|bundle|bundles|mtr|meter|meters)$/i;
var HIGH_SHARE = 0.3;
var MASTER_ONLY_MIN = 40;
function bookingChecks({ pkgLines, domLines, pkgMasterByKey, pkgSeries, bomByKey, packagingFor, rateAt, itemMaster, sales60, month }) {
  const keys = new Set(pkgMasterByKey.keys());
  const r22 = (x) => Math.round(x * 100) / 100;
  const group = (lines, extra) => {
    const m = /* @__PURE__ */ new Map();
    for (const l of lines) {
      const e = m.get(l.name) || { name: l.name, mapsTo: l.sku, vendors: /* @__PURE__ */ new Set(), qty: 0, value: 0, lastDate: null, ...extra(l) };
      e.vendors.add(l.vendor);
      e.qty += l.qty;
      e.value += l.value;
      if (!e.lastDate || l.date > e.lastDate) e.lastDate = l.date;
      m.set(l.name, e);
    }
    return [...m.values()].map((e) => ({ ...e, vendors: [...e.vendors].join(", "), vendor: [...e.vendors][0], value: r22(e.value) })).sort((a, b) => b.value - a.value);
  };
  const productAsPackaging = group(pkgLines.filter((l) => !isPkgSku(l.sku, keys)), (l) => {
    const im = itemMaster.get(l.key) || {};
    return { sub: im.sub_category || null, cat: im.category || null, reason: `Maps to product SKU ${l.sku}` };
  });
  const packagingAsProduct = group(domLines.filter((l) => isPkgSku(l.sku, keys) || PKG_WORDS.test(l.name)), (l) => ({
    reason: isPkgSku(l.sku, keys) ? `Maps to packaging SKU ${l.sku}` : `Name looks like packaging (maps to ${l.sku})`
  }));
  const pkgOnly = pkgLines.filter((l) => isPkgSku(l.sku, keys));
  const pkgOddRate = rateOutliers(pkgOnly).map((o) => ({ ...o, pkgSku: o.sku, reason: `${o.ratio.toFixed(1)}\xD7 the usual rate` }));
  const bulk = /* @__PURE__ */ new Map();
  for (const l of pkgOnly) {
    if (!l.unit || !BULK_UNITS.test(l.unit)) continue;
    const k = `${l.name}|${l.unit}`;
    const e = bulk.get(k) || { date: l.date, vendor: l.vendor, voucher: l.voucher, name: l.name, sku: l.sku, pkgSku: l.sku, unit: l.unit, qty: 0, value: 0 };
    e.qty += l.qty;
    e.value += l.value;
    if (l.date > e.date) Object.assign(e, { date: l.date, vendor: l.vendor, voucher: l.voucher });
    bulk.set(k, e);
  }
  for (const e of bulk.values()) pkgOddRate.push({ ...e, rate: e.value / e.qty, usualRate: null, ratio: null, reason: `Bought per ${e.unit} \u2014 read as the cost of one item` });
  pkgOddRate.sort((a, b) => b.rate * b.qty - a.rate * a.qty);
  const byName = /* @__PURE__ */ new Map();
  for (const l of pkgOnly) {
    const m = byName.get(l.key) || /* @__PURE__ */ new Map();
    const e = m.get(l.name) || { qty: 0, value: 0, last: null };
    e.qty += l.qty;
    e.value += l.value;
    if (!e.last || l.month > e.last) e.last = l.month;
    m.set(l.name, e);
    byName.set(l.key, m);
  }
  const pkgMixedItems = [];
  for (const [k, m] of byName) {
    if (m.size < 2) continue;
    const names = [...m].map(([name, e]) => ({ name, rate: r22(e.value / e.qty), qty: e.qty, last: e.last })).sort((a, b) => a.rate - b.rate);
    const ratio = names.at(-1).rate / names[0].rate;
    if (ratio > 1.5) pkgMixedItems.push({ pkgSku: pkgMasterByKey.get(k)?.packaging_sku || pkgOnly.find((l) => l.key === k)?.sku || k, name: pkgMasterByKey.get(k)?.packaging_name || null, ratio: r22(ratio), names, reason: names.map((n) => `${n.name} \u20B9${n.rate}`).join(" \xB7 ") });
  }
  pkgMixedItems.sort((a, b) => b.ratio - a.ratio);
  const pkgMasterOnly = [];
  const usersOf = /* @__PURE__ */ new Map();
  for (const [code, lines] of bomByKey) for (const l of lines) {
    if (!usersOf.has(l.pkgKey)) usersOf.set(l.pkgKey, /* @__PURE__ */ new Set());
    usersOf.get(l.pkgKey).add(code);
  }
  for (const [pk, codes] of usersOf) {
    if (pkgSeries.get(pk)?.get(month)) continue;
    const pm = pkgMasterByKey.get(pk), cost = toNum(pm?.cost_per_unit);
    if (cost == null || cost < MASTER_ONLY_MIN) continue;
    let units60 = 0;
    const subs = /* @__PURE__ */ new Set();
    const same = [];
    for (const c of codes) {
      units60 += sales60.get(c)?.qty || 0;
      const im = itemMaster.get(c);
      if (im?.sub_category) subs.add(im.sub_category);
      const g = rateAt(c, month);
      if (g && Math.abs(g - cost) / cost < 5e-3) same.push(im?.sku || c);
    }
    pkgMasterOnly.push({
      pkgSku: pm.packaging_sku,
      name: pm.packaging_name || null,
      cost,
      codes: codes.size,
      units60,
      subs: [...subs].join(", "),
      samePriceAs: same.slice(0, 3).join(", ") || null,
      reason: same.length ? `Equals the purchase rate of ${same[0]} \u2014 a product price, not a box` : "No Tally purchase \u2014 master cost used as is"
    });
  }
  pkgMasterOnly.sort((a, b) => !!b.samePriceAs - !!a.samePriceAs || b.cost * b.units60 - a.cost * a.units60);
  const pkgHighShare = [];
  for (const code of bomByKey.keys()) {
    const goods = rateAt(code, month);
    if (!(goods > 0)) continue;
    const p = packagingFor(code, month);
    if (!(p.cost > HIGH_SHARE * goods)) continue;
    const im = itemMaster.get(code) || {}, s = sales60.get(code);
    const top = [...p.lines].filter((l) => l.cost != null).sort((a, b) => b.cost * b.qty - a.cost * a.qty)[0];
    pkgHighShare.push({
      sku: im.sku || code,
      sub: im.sub_category || null,
      cat: im.category || null,
      goods: r22(goods),
      pack: r22(p.cost),
      share: p.cost / goods,
      revenue60: s?.revenue || 0,
      units60: s?.qty || 0,
      lines: p.lines.map((l) => `${l.pkgSku} \xD7${l.qty} @ ${l.cost == null ? "\u2014" : `\u20B9${r22(l.cost)}`} (${l.basis})`).join("; "),
      reason: `Packaging ${Math.round(p.cost / goods * 100)}% of goods${top ? ` \xB7 biggest: ${top.pkgSku} \u20B9${r22(top.cost * top.qty)}` : ""}`
    });
  }
  pkgHighShare.sort((a, b) => b.revenue60 - a.revenue60);
  return { productAsPackaging, packagingAsProduct, pkgOddRate, pkgMixedItems, pkgMasterOnly, pkgHighShare };
}
function cogsOf(goods, extras, pack) {
  const base = goods + pack;
  const band = bandFor(base);
  const dexp = band ? base * band.pct : 0;
  return { band: band ? band.pct : null, dexp, cogs: base + extras + dexp };
}
function computeDomestic({ domesticRaw, packagingRaw, mapping, pkgMaster, bom, itemMaster, sales60, current, startMonth, endMonth, fixAt = null, excludedVendors = null, adj = null }) {
  const pkgMasterByKey = new Map(pkgMaster.map((p) => [skuKey(p.packaging_sku), p]));
  const resolver = buildResolver(mapping, new Set(pkgMasterByKey.keys()));
  const dom = prepareLines(domesticRaw, resolver, "product", fixAt, { excludeStockist: true, excludedVendors, reviewExclude: adj?.exclude });
  const pkg = prepareLines(packagingRaw, resolver, "packaging", fixAt, { reviewExclude: adj?.exclude });
  const dataMonths = [...dom.lines, ...pkg.lines].map((l) => l.month).sort();
  const latestDataMonth = dom.lines.map((l) => l.month).sort().at(-1) || null;
  const lastMonth = [endMonth, dataMonths.at(-1)].filter(Boolean).sort().at(-1);
  const range = startMonth && endMonth ? monthsBetween(startMonth, endMonth) : [];
  let lastDataDate = null;
  for (const r of domesticRaw) {
    const d = correctedDate(r.date, r.inserted_at, fixAt);
    if (d && (!lastDataDate || d > lastDataDate)) lastDataDate = d;
  }
  const monthEnd = (ym) => addDays(`${addMonths(ym, 1)}-01`, -1);
  const coverage = {};
  for (const m of range) {
    if (!lastDataDate || m > monthOf(lastDataDate)) coverage[m] = { partial: true, noData: true, lastDate: lastDataDate };
    else if (m === monthOf(lastDataDate) && lastDataDate < monthEnd(m)) coverage[m] = { partial: true, noData: false, lastDate: lastDataDate };
    else coverage[m] = { partial: false };
  }
  const latestCompleteMonth = lastDataDate ? lastDataDate < monthEnd(monthOf(lastDataDate)) ? addMonths(monthOf(lastDataDate), -1) : monthOf(lastDataDate) : null;
  const { pkgSeries, bomByKey, packagingFor } = packagingContext({ pkgLines: pkg.lines, pkgMasterByKey, bom, lastMonth, overrides: adj?.packaging });
  const domMonthly = monthly(dom.lines);
  const skuName = /* @__PURE__ */ new Map();
  for (const l of dom.lines) if (!skuName.has(l.key)) skuName.set(l.key, l.sku);
  const curByKeyMonth = /* @__PURE__ */ new Map();
  for (const c of current || []) curByKeyMonth.set(`${skuKey(c.sku)}|${monthOf(c.month)}`, { cogs: Number(c.cogs), source: c.cogs_source });
  const cogsAt = /* @__PURE__ */ new Map();
  for (const [key, byMonth] of domMonthly) {
    const series = rateSeries(byMonth, lastMonth);
    const im = itemMaster.get(key) || {};
    const ovr = adj?.product?.get(key), bought = ovr ? boughtOf(byMonth) : null;
    for (const [m, s0] of series) {
      const o = ovr ? overrideAt(ovr, m, bought) : null;
      const s = o ? { ...s0, rate: Number(o.rate), basis: "override", from: o.from_month, adjId: o.id } : s0;
      const p = packagingFor(key, m);
      const base = s.rate + p.cost;
      const band = bandFor(base);
      const dexp = band ? base * band.pct : 0;
      const vendors2 = [...s.vendors].sort((a, b) => b[1].value - a[1].value);
      cogsAt.set(`${key}|${m}`, {
        sku: skuName.get(key),
        key,
        name: im.name || null,
        cat: im.category || null,
        sub: im.sub_category || null,
        m,
        qty: s.qty,
        spend: s.value,
        rate: s.rate,
        rateBasis: s.basis,
        rateFrom: s.from,
        ...o ? { ledgerRate: s0.rate, adjId: o.id } : {},
        pack: p.cost,
        packBasis: p.basis,
        base,
        bandPct: band ? band.pct : null,
        dexp,
        cogs: base + dexp,
        vendor: vendors2[0]?.[0] || null,
        vendors: vendors2.map((v) => v[0])
      });
    }
  }
  const r42 = (x) => x == null ? null : Math.round(x * 1e4) / 1e4;
  const rows = [], skus = {};
  for (const r of cogsAt.values()) {
    if (!range.includes(r.m)) continue;
    const prev = cogsAt.get(`${r.key}|${addMonths(r.m, -1)}`);
    const cur = curByKeyMonth.get(`${r.key}|${r.m}`);
    if (!skus[r.key]) {
      const s = sales60.get(r.key);
      skus[r.key] = { sku: r.sku, name: r.name, cat: r.cat, sub: r.sub, rev60: s ? Math.round(s.revenue) : 0, qty60: s ? s.qty : 0, rev30: s ? Math.round(s.revenue30 || 0) : 0, qty30: s ? s.qty30 || 0 : 0 };
    }
    rows.push({
      k: r.key,
      m: r.m,
      qty: r.qty,
      spend: Math.round(r.spend),
      rate: r42(r.rate),
      rb: r.rateBasis,
      rf: r.rateFrom,
      ...r.adjId ? { lr: r42(r.ledgerRate) } : {},
      pack: r42(r.pack),
      pb: r.packBasis,
      band: r.bandPct,
      dexp: r42(r.dexp),
      cogs: r42(r.cogs),
      vendor: r.vendor,
      nv: r.vendors.length,
      prev: prev ? r42(prev.cogs) : null,
      prevRate: prev ? r42(prev.rate) : null,
      prevPack: prev ? r42(prev.pack) : null,
      prevBand: prev ? prev.bandPct : null,
      prevVendor: prev ? prev.vendor : null,
      cur: cur ? r42(cur.cogs) : null,
      curSrc: cur ? cur.source : null
    });
  }
  rows.sort((a, b) => a.k < b.k ? -1 : a.k > b.k ? 1 : a.m < b.m ? -1 : 1);
  const spend = new Map(range.map((m) => [m, { mapped: 0, unmapped: 0, excluded: 0, skus: /* @__PURE__ */ new Set() }]));
  for (const l of dom.lines) {
    const s = spend.get(l.month);
    if (s) {
      s.mapped += l.value;
      s.skus.add(l.key);
    }
  }
  for (const r of domesticRaw) {
    if (String(r.voucher_type || "").trim() !== "Purchase" || !(Number(r.quantity) > 0)) continue;
    const m = monthOf(correctedDate(r.date, r.inserted_at, fixAt));
    const s = spend.get(m);
    if (!s) continue;
    if (isStockistBuyback(r, excludedVendors)) s.excluded += Number(r.line_item_gross_total_exc_gst) || 0;
    else if (!resolver.resolve(r.product_name, "product").sku) s.unmapped += Number(r.line_item_gross_total_exc_gst) || 0;
  }
  const spendByMonth = range.map((m) => ({ m, domestic: spend.get(m).mapped, unmappedDomestic: spend.get(m).unmapped, excludedDomestic: spend.get(m).excluded, skus: spend.get(m).skus.size }));
  const vend = /* @__PURE__ */ new Map(), skuVend = /* @__PURE__ */ new Map();
  for (const l of dom.lines) {
    if (!range.includes(l.month)) continue;
    const v = vend.get(l.vendor) || { vendor: l.vendor, spend: 0, skus: /* @__PURE__ */ new Set(), lastDate: null };
    v.spend += l.value;
    v.skus.add(l.key);
    if (!v.lastDate || l.date > v.lastDate) v.lastDate = l.date;
    vend.set(l.vendor, v);
    if (!skuVend.has(l.key)) skuVend.set(l.key, /* @__PURE__ */ new Map());
    const sv = skuVend.get(l.key).get(l.vendor) || { qty: 0, value: 0 };
    sv.qty += l.qty;
    sv.value += l.value;
    skuVend.get(l.key).set(l.vendor, sv);
  }
  const vendors = [...vend.values()].map((v) => ({ vendor: v.vendor, spend: v.spend, skus: v.skus.size, lastDate: v.lastDate })).sort((a, b) => b.spend - a.spend);
  const multiVendor = [], singleVendor = [];
  for (const [key, vm] of skuVend) {
    const list = [...vm].map(([vendor, x]) => ({ vendor, qty: x.qty, spend: x.value, rate: x.value / x.qty })).sort((a, b) => a.rate - b.rate);
    const total = list.reduce((a, x) => a + x.spend, 0);
    const im = itemMaster.get(key) || {};
    const base = { sku: skuName.get(key), key, name: im.name || null, sub: im.sub_category || null, cat: im.category || null, spend: total };
    if (list.length > 1) {
      const best = list[0].rate;
      multiVendor.push({ ...base, vendors: list.map((x) => ({ ...x, gapPct: best > 0 ? (x.rate - best) / best : null })), saving: list.reduce((a, x) => a + (x.rate - best) * x.qty, 0) });
    } else singleVendor.push({ ...base, vendor: list[0].vendor, rate: list[0].rate });
  }
  multiVendor.sort((a, b) => b.saving - a.saving);
  singleVendor.sort((a, b) => b.spend - a.spend);
  const pkgItems = /* @__PURE__ */ new Map();
  for (const r of packagingRaw) {
    if (String(r.voucher_type || "").trim() !== "Purchase" || !(Number(r.quantity) > 0)) continue;
    const m = monthOf(correctedDate(r.date, r.inserted_at, fixAt));
    if (!range.includes(m)) continue;
    const sku = resolver.resolve(r.product_name, "packaging").sku;
    const k = sku ? skuKey(sku) : `name:${String(r.product_name).trim()}`;
    const e = pkgItems.get(k) || { pkgSku: sku, name: sku ? pkgMasterByKey.get(skuKey(sku))?.packaging_name || String(r.product_name).trim() : String(r.product_name).trim(), type: sku ? pkgMasterByKey.get(skuKey(sku))?.packaging_type || null : null, spend: 0, qty: 0 };
    e.spend += Number(r.line_item_gross_total_exc_gst) || 0;
    e.qty += Number(r.quantity) || 0;
    pkgItems.set(k, e);
  }
  const packagingTop = [...pkgItems.values()].map((e) => ({ ...e, rate: e.qty > 0 ? e.spend / e.qty : null })).sort((a, b) => b.spend - a.spend).slice(0, 25);
  const coverageKeys = /* @__PURE__ */ new Set([...rows.map((r) => r.k), ...[...sales60.keys()]]);
  const bomCoverage = [...coverageKeys].map((key) => {
    const im = itemMaster.get(key) || {};
    const s = sales60.get(key);
    return { sku: im.sku || skuName.get(key) || key, key, name: im.name || null, sub: im.sub_category || null, cat: im.category || null, hasBom: bomByKey.has(key), revenue60: s?.revenue || 0, qty60: s?.qty || 0 };
  }).filter((x) => x.cat !== "Packaging").sort((a, b) => b.revenue60 - a.revenue60);
  const costedKeys = new Set([...cogsAt.values()].filter((r) => r.m === endMonth).map((r) => r.key));
  const soldNoCost = [...sales60].filter(([key, s]) => !costedKeys.has(key) && s.revenue > 0).map(([key, s]) => {
    const im = itemMaster.get(key) || {};
    return { sku: im.sku || key, key, name: im.name || null, sub: im.sub_category || null, cat: im.category || null, revenue60: s.revenue, qty60: s.qty, current: curByKeyMonth.get(`${key}|${endMonth}`)?.cogs ?? null };
  }).filter((x) => x.cat !== "Packaging").sort((a, b) => b.revenue60 - a.revenue60);
  const boughtPkg = /* @__PURE__ */ new Map();
  for (const l of pkg.lines) {
    const e = boughtPkg.get(l.key) || { pkgSku: l.sku, spend: 0, names: /* @__PURE__ */ new Set() };
    e.spend += l.value;
    e.names.add(l.name);
    boughtPkg.set(l.key, e);
  }
  const pkgNotInMaster = [...boughtPkg].filter(([k]) => !pkgMasterByKey.has(k)).map(([, e]) => ({ pkgSku: e.pkgSku, spend: e.spend, tallyNames: [...e.names].join(" | ") })).sort((a, b) => b.spend - a.spend);
  const bomPkgKeys = new Set([...bomByKey.values()].flat().map((l) => l.pkgKey));
  const pkgNoCost = [.../* @__PURE__ */ new Set([...bomPkgKeys, ...pkgMasterByKey.keys()])].filter((k) => !pkgSeries.has(k) && toNum(pkgMasterByKey.get(k)?.cost_per_unit) == null).map((k) => {
    const pm = pkgMasterByKey.get(k);
    return { pkgSku: pm?.packaging_sku || k, name: pm?.packaging_name || null, type: pm?.packaging_type || null, inBom: bomPkgKeys.has(k), inMaster: !!pm };
  }).sort((a, b) => b.inBom - a.inBom || String(a.pkgSku).localeCompare(String(b.pkgSku)));
  return {
    rows,
    skus,
    range,
    latestDataMonth,
    latestCompleteMonth,
    lastDataDate,
    coverage,
    spendByMonth,
    vendors,
    multiVendor,
    singleVendor: singleVendor.slice(0, 200),
    packagingTop,
    bomCoverage: bomCoverage.slice(0, 500),
    // Product SKUs sold in the last 60 days (revenue > 0) and how many of them have a packaging BOM.
    bomSold: {
      sold: bomCoverage.filter((x) => x.revenue60 > 0).length,
      withBom: bomCoverage.filter((x) => x.revenue60 > 0 && x.hasBom).length,
      revenue: bomCoverage.reduce((a, x) => a + (x.revenue60 > 0 ? x.revenue60 : 0), 0),
      revenueWithBom: bomCoverage.reduce((a, x) => a + (x.revenue60 > 0 && x.hasBom ? x.revenue60 : 0), 0)
    },
    // Display only: how many SKUs have a single vendor and their spend (the list itself is cut at 200).
    singleVendorTotal: { n: singleVendor.length, spend: singleVendor.reduce((a, x) => a + x.spend, 0) },
    gaps: {
      unmappedDomestic: dom.unmapped,
      unmappedPackaging: pkg.unmapped,
      soldNoCost,
      noBom: bomCoverage.filter((x) => !x.hasBom && x.revenue60 > 0),
      pkgNotInMaster,
      pkgNoCost,
      multiSku: [...resolver.multi.values()],
      stockistExcluded: dom.excluded,
      excludedByVendor: byVendor(dom.excluded),
      rateOutliers: rateOutliers(dom.lines),
      debitReversals: [...dom.reversals, ...pkg.reversals],
      ...bookingChecks({
        pkgLines: pkg.lines,
        domLines: dom.lines,
        pkgMasterByKey,
        pkgSeries,
        bomByKey,
        packagingFor,
        rateAt: (key, m) => cogsAt.get(`${key}|${m}`)?.rate ?? null,
        itemMaster,
        sales60,
        month: endMonth
      })
    },
    // Internals for the per-SKU detail call (not sent in the summary).
    _detail: { domLines: dom.lines, pkgLines: pkg.lines, reviewExcluded: [...dom.reviewExcluded, ...pkg.reviewExcluded], cogsAt, packagingFor, domMonthly, skuName, lastMonth, resolver, bomByKey, curByKeyMonth }
  };
}
function byVendor(excluded) {
  const m = /* @__PURE__ */ new Map();
  for (const e of excluded) {
    const v = m.get(e.vendor) || { vendor: e.vendor, reason: e.reason, vouchers: 0, lines: 0, qty: 0, value: 0, lastDate: null };
    v.vouchers += 1;
    v.lines += e.lines;
    v.qty += e.qty;
    v.value += e.value;
    if (!v.lastDate || e.date > v.lastDate) v.lastDate = e.date;
    m.set(e.vendor, v);
  }
  return [...m.values()].sort((a, b) => b.value - a.value);
}

// .pc-src/src/config/importCost.js
var IMPORT_INCLUDE_JOURNALS = true;
var DUTY_EXEMPT_SKUS = [];
var LINK_MAX_DAYS = 7;
var FLAG_CHARGE_PCT = 0.6;
var SAMPLE_QTY_SHARE = 0.1;
var IMPORT_FIRST_MONTH = "2026-04";
var GOODS_LEDGER = "Import of Goods";
var CHARGE_LEDGERS = {
  "Custom Duty": "customDuty",
  "SWS- Social Welfare Service": "sws",
  "CAIDC": "caidc",
  "Cess on Import": "cess",
  "Freight Charges ( Import of Goods)": "freight",
  "CHA Charges (Import)": "cha"
};
var DUTY_PARTS = ["customDuty", "sws", "caidc", "cess"];
var JOURNAL_LEDGERS = ["freight", "cha"];

// .pc-src/api/_importCostCalc.js
var OPTIONAL_ZERO = /* @__PURE__ */ new Set(["duty", "fc", "dq", "iq", "qty", "spend"]);
var PARTS = ["customDuty", "sws", "caidc", "cess", "freight", "cha"];
var dayNo = (ymd) => Date.parse(`${ymd}T00:00:00Z`) / 864e5;
var zeroParts = () => Object.fromEntries(PARTS.map((p) => [p, 0]));
var dutyOf = (o) => DUTY_PARTS.reduce((a, p) => a + (o[p] || 0), 0);
var r4 = (x) => x == null || !Number.isFinite(x) ? null : Math.round(x * 1e4) / 1e4;
var r2 = (x) => x == null || !Number.isFinite(x) ? null : Math.round(x * 100) / 100;
function prepareImport(raw, resolver, fixAt, { includeJournals = IMPORT_INCLUDE_JOURNALS } = {}) {
  const goods = [], charges = [], unknownLedgers = /* @__PURE__ */ new Map();
  const journals = { included: includeJournals, freight: 0, cha: 0, lines: 0, vouchers: /* @__PURE__ */ new Set() };
  for (const r of raw) {
    const ledger = String(r.ledger_name || "").trim();
    const part = ledger === GOODS_LEDGER ? "goods" : CHARGE_LEDGERS[ledger];
    const value = Number(r.gross_total_rs);
    if (!part) {
      unknownLedgers.set(ledger, (unknownLedgers.get(ledger) || 0) + (Number.isFinite(value) ? value : 0));
      continue;
    }
    if (!Number.isFinite(value)) continue;
    const type = String(r.voucher_type || "").trim();
    const date = correctedDate(r.date, r.inserted_at, fixAt);
    const voucher = String(r.voucher_no || "").trim();
    if (part !== "goods" && JOURNAL_LEDGERS.includes(part) && type === "Journal") {
      journals[part] += value;
      journals.lines += 1;
      journals.vouchers.add(`${ledger}|${date}|${voucher}`);
      if (!includeJournals) continue;
    }
    const name = String(r.product_name || "").trim();
    const { sku } = resolver.resolve(name, "product");
    const key = sku ? skuKey(sku) : `NAME:${normName(name)}`;
    const base = { id: r.id, part, ledger, type, date, month: monthOf(date), voucher, vendor: String(r.vendor_name || "").trim() || "(no vendor)", name, sku: sku || null, key, value };
    if (part === "goods") goods.push({ ...base, qty: Number(r.quantity) || 0, usd: Number(r.gross_total_usd) || 0, roe: Number(r.roe) || null, parts: zeroParts(), alloc: [] });
    else charges.push(base);
  }
  return { goods, charges, journals: { ...journals, vouchers: journals.vouchers.size }, unknownLedgers: [...unknownLedgers].map(([ledger, value]) => ({ ledger, value })) };
}
function linkCharges(goods, charges, { firstMonth = IMPORT_FIRST_MONTH, maxDays = LINK_MAX_DAYS, flagPct = FLAG_CHARGE_PCT, dutyExempt = DUTY_EXEMPT_SKUS } = {}) {
  const exempt = new Set(dutyExempt.map(skuKey));
  const shipMap = /* @__PURE__ */ new Map();
  for (const g of goods) {
    const id = `${g.date} ${g.voucher}`;
    if (!shipMap.has(id)) shipMap.set(id, { id, date: g.date, month: g.month, voucher: g.voucher, vendor: g.vendor, lines: [], keys: /* @__PURE__ */ new Set() });
    const s = shipMap.get(id);
    s.lines.push(g);
    s.keys.add(g.key);
  }
  const ships = [...shipMap.values()].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.voucher < b.voucher ? -1 : 1);
  const vMap = /* @__PURE__ */ new Map();
  for (const c of charges) {
    const k = `${c.ledger}|${c.date}|${c.type}|${c.voucher}`;
    if (!vMap.has(k)) vMap.set(k, { ledger: c.ledger, part: c.part, type: c.type, date: c.date, voucher: c.voucher, vendor: c.vendor, lines: [] });
    vMap.get(k).lines.push(c);
  }
  const vouchers = [...vMap.values()].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.ledger < b.ledger ? -1 : a.ledger > b.ledger ? 1 : a.voucher < b.voucher ? -1 : 1);
  const claimed = /* @__PURE__ */ new Set();
  const isDuty = (v) => DUTY_PARTS.includes(v.part);
  const claim = (v) => {
    if (isDuty(v)) {
      for (const s of v.group) for (const k of v.keys) if (s.keys.has(k)) claimed.add(`${v.part}|${s.id}|${k}`);
    }
  };
  const pending = [];
  for (const v of vouchers) {
    v.keys = [...new Set(v.lines.map((x) => x.key))];
    v.value = v.lines.reduce((a, x) => a + x.value, 0);
    const same = ships.filter((s) => s.date === v.date && v.keys.some((k) => s.keys.has(k)));
    if (same.length && v.keys.every((k) => same.some((s) => s.keys.has(k)))) {
      v.group = same;
      v.days = 0;
      v.how = "same date";
      claim(v);
    } else pending.push(v);
  }
  for (const v of pending) {
    const cand = ships.map((s) => ({ s, lag: dayNo(v.date) - dayNo(s.date) })).filter((x) => x.lag >= 0 && x.lag <= maxDays && v.keys.some((k) => x.s.keys.has(k) && !(isDuty(v) && claimed.has(`${v.part}|${x.s.id}|${k}`))));
    if (!cand.length) continue;
    const best = Math.min(...cand.map((x) => x.lag));
    v.group = cand.filter((x) => x.lag === best).map((x) => x.s);
    v.days = best;
    v.how = `nearest, ${best}d after goods`;
    claim(v);
  }
  const firstDay = `${firstMonth}-01`;
  const hasEarlyShips = ships.some((s) => s.date < firstDay);
  const links = [], unallocated = [];
  for (const v of vouchers) {
    let linked = 0;
    const lost = (x, reason) => unallocated.push({ ledger: v.ledger, part: v.part, type: v.type, voucher: v.voucher, date: v.date, vendor: v.vendor, name: x.name, sku: x.sku, value: x.value, reason });
    if (v.group) {
      v.rule = v.group.every((s) => s.date < firstDay) ? "L3" : v.days === 0 ? "L1" : "L2";
      for (const x of v.lines) {
        const gl = v.group.flatMap((s) => s.lines.filter((y) => y.key === x.key));
        if (!gl.length) {
          lost(x, "product not on the linked shipment");
          continue;
        }
        const tq = gl.reduce((a, y) => a + (y.qty > 0 ? y.qty : 0), 0);
        for (const y of gl) {
          const share = x.value * (tq ? (y.qty > 0 ? y.qty : 0) / tq : 1 / gl.length);
          y.parts[v.part] += share;
          y.alloc.push({ link: links.length, part: v.part, value: share });
        }
        linked += x.value;
      }
    } else {
      v.rule = null;
      const early = !hasEarlyShips && v.date < addDays(firstDay, maxDays);
      for (const x of v.lines) lost(x, early ? `shipment likely before ${firstDay} (upload the earlier import export to link it)` : `no shipment of this product on the same date or up to ${maxDays} days earlier`);
    }
    const goodsOf = v.group ? v.group.flatMap((s) => s.lines.filter((y) => v.keys.includes(y.key))).reduce((a, y) => a + y.value, 0) : 0;
    const ratio = goodsOf ? v.value / goodsOf : null;
    const flag = ratio != null && ratio > flagPct ? "over60" : v.group && linked + 0.01 < v.value ? "partial" : null;
    links.push({
      ledger: v.ledger,
      part: v.part,
      type: v.type,
      voucher: v.voucher,
      date: v.date,
      vendor: v.vendor,
      value: v.value,
      linked,
      rule: v.rule,
      how: v.how || null,
      days: v.days ?? null,
      shipments: v.group ? v.group.map((s) => s.id) : [],
      goodsOf,
      ratio,
      flag
    });
  }
  for (const s of ships) {
    s.goods = s.lines.reduce((a, y) => a + y.value, 0);
    s.usd = s.lines.reduce((a, y) => a + y.usd, 0);
    s.roe = s.usd ? s.goods / s.usd : null;
    s.parts = zeroParts();
    for (const y of s.lines) for (const p of PARTS) s.parts[p] += y.parts[p];
    s.duty = dutyOf(s.parts);
    s.landed = s.goods + s.duty + s.parts.freight + s.parts.cha;
    s.flagged = links.some((l) => l.flag === "over60" && l.shipments.includes(s.id));
    const mapped = s.lines.filter((y) => y.sku);
    s.exempt = mapped.length > 0 && mapped.every((y) => exempt.has(y.key));
    s.pending = !(s.duty > 0) && !s.exempt;
    s.status = s.pending ? "pending" : s.flagged ? "flagged" : "complete";
  }
  return { ships, links, unallocated, vouchers };
}
function markSamples(ships, { share = SAMPLE_QTY_SHARE, flagPct = FLAG_CHARGE_PCT } = {}) {
  const byKey = /* @__PURE__ */ new Map();
  for (const s of ships) {
    const per = /* @__PURE__ */ new Map();
    for (const g of s.lines) {
      if (!g.sku || !(g.qty > 0)) continue;
      const e = per.get(g.key) || { ship: s, key: g.key, sku: g.sku, lines: [], qty: 0, goods: 0, charges: 0 };
      e.lines.push(g);
      e.qty += g.qty;
      e.goods += g.value;
      e.charges += PARTS.reduce((a, p) => a + g.parts[p], 0);
      per.set(g.key, e);
    }
    for (const e of per.values()) {
      if (!byKey.has(e.key)) byKey.set(e.key, []);
      byKey.get(e.key).push(e);
    }
  }
  const med = (a) => {
    const s = [...a].sort((x, y) => x - y), n = s.length;
    return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  };
  const out = [];
  for (const list of byKey.values()) {
    if (list.length < 2) continue;
    const usual = med(list.map((e) => e.qty));
    const hits = list.filter((e) => e.qty < share * usual && e.goods > 0 && e.charges / e.goods > flagPct);
    if (hits.length === list.length) continue;
    for (const e of hits) {
      for (const g of e.lines) g.sample = true;
      out.push({
        date: e.ship.date,
        voucher: e.ship.voucher,
        vendor: e.ship.vendor,
        shipment: e.ship.id,
        sku: e.sku,
        key: e.key,
        qty: e.qty,
        usualQty: usual,
        goods: r2(e.goods),
        charges: r2(e.charges),
        ratio: r4(e.charges / e.goods),
        landedRate: r2((e.goods + e.charges) / e.qty),
        reason: `${e.qty} units vs usual ${usual}; charges ${Math.round(e.charges / e.goods * 100)}% of goods`
      });
    }
  }
  return out.sort((a, b) => b.charges - a.charges);
}
function importMonthly(goods) {
  const by = /* @__PURE__ */ new Map();
  for (const g of goods) {
    if (!g.sku || !(g.qty > 0) || g.sample) continue;
    if (!by.has(g.key)) by.set(g.key, /* @__PURE__ */ new Map());
    const m = by.get(g.key);
    const e = m.get(g.month) || { qty: 0, goods: 0, ...zeroParts(), vendors: /* @__PURE__ */ new Map(), ships: /* @__PURE__ */ new Set(), pending: /* @__PURE__ */ new Set() };
    e.qty += g.qty;
    e.goods += g.value;
    for (const p of PARTS) e[p] += g.parts[p];
    const landed = g.value + PARTS.reduce((a, p) => a + g.parts[p], 0);
    const v = e.vendors.get(g.vendor) || { qty: 0, value: 0 };
    v.qty += g.qty;
    v.value += landed;
    e.vendors.set(g.vendor, v);
    e.ships.add(g.shipId);
    m.set(g.month, e);
  }
  return by;
}
function carrySeries(byMonth, lastMonth, has = (e) => e && e.qty > 0) {
  const out = /* @__PURE__ */ new Map();
  const first = [...byMonth.keys()].sort()[0];
  if (!first) return out;
  let carry = null;
  for (const m of monthsBetween(first, lastMonth > first ? lastMonth : first)) {
    const e = byMonth.get(m);
    if (has(e)) {
      carry = { e, from: m };
      out.set(m, { e, basis: "ledger", from: m });
    } else if (carry) out.set(m, { e: carry.e, basis: "carried", from: carry.from });
  }
  return out;
}
function coverageFor(range, lastDataDate) {
  const monthEnd = (ym) => addDays(`${addMonths(ym, 1)}-01`, -1);
  const coverage = {};
  for (const m of range) {
    if (!lastDataDate || m > monthOf(lastDataDate)) coverage[m] = { partial: true, noData: true, lastDate: lastDataDate };
    else if (m === monthOf(lastDataDate) && lastDataDate < monthEnd(m)) coverage[m] = { partial: true, noData: false, lastDate: lastDataDate };
    else coverage[m] = { partial: false };
  }
  const latestCompleteMonth = lastDataDate ? lastDataDate < monthEnd(monthOf(lastDataDate)) ? addMonths(monthOf(lastDataDate), -1) : monthOf(lastDataDate) : null;
  return { coverage, latestCompleteMonth };
}
function computeImport({ importRaw, packagingRaw, mapping, pkgMaster, bom, itemMaster, sales60, current, startMonth, endMonth, fixAt = null, includeJournals = IMPORT_INCLUDE_JOURNALS, firstMonth = IMPORT_FIRST_MONTH, dutyExempt = DUTY_EXEMPT_SKUS, adj = null }) {
  const pkgMasterByKey = new Map(pkgMaster.map((p) => [skuKey(p.packaging_sku), p]));
  const resolver = buildResolver(mapping, new Set(pkgMasterByKey.keys()));
  const prep = prepareImport(importRaw, resolver, fixAt, { includeJournals });
  const { ships, links, unallocated } = linkCharges(prep.goods, prep.charges, { firstMonth, dutyExempt });
  const exemptKeys = new Set(dutyExempt.map(skuKey));
  for (const s of ships) for (const g of s.lines) g.shipId = s.id;
  const samples = markSamples(ships);
  const shipById = new Map(ships.map((s) => [s.id, s]));
  const pkg = prepareLines(packagingRaw, resolver, "packaging", fixAt, { reviewExclude: adj?.exclude });
  const range = startMonth && endMonth ? monthsBetween(startMonth, endMonth) : [];
  const goodsMonths = prep.goods.map((g) => g.month).sort();
  const latestDataMonth = goodsMonths.at(-1) || null;
  const lastMonth = [endMonth, goodsMonths.at(-1), ...pkg.lines.map((l) => l.month)].filter(Boolean).sort().at(-1);
  let lastDataDate = null;
  for (const r of importRaw) {
    const d = correctedDate(r.date, r.inserted_at, fixAt);
    if (d && (!lastDataDate || d > lastDataDate)) lastDataDate = d;
  }
  const { coverage, latestCompleteMonth } = coverageFor(range, lastDataDate);
  const { bomByKey, packagingFor } = packagingContext({ pkgLines: pkg.lines, pkgMasterByKey, bom, lastMonth, overrides: adj?.packaging });
  const byKey = importMonthly(prep.goods);
  for (const m of byKey.values()) for (const e of m.values()) e.prov = [...e.ships].some((id) => shipById.get(id)?.pending);
  const skuName = /* @__PURE__ */ new Map();
  for (const g of prep.goods) if (g.sku && !skuName.has(g.key)) skuName.set(g.key, g.sku);
  const curByKeyMonth = /* @__PURE__ */ new Map();
  for (const c of current || []) curByKeyMonth.set(`${skuKey(c.sku)}|${monthOf(c.month)}`, { cogs: Number(c.cogs), source: c.cogs_source });
  const cogsAt = /* @__PURE__ */ new Map();
  for (const [key, byMonth] of byKey) {
    const im = itemMaster.get(key) || {};
    for (const [m, s] of carrySeries(byMonth, lastMonth)) {
      const e = s.e, q = e.qty;
      const gRate = e.goods / q, duty = dutyOf(e) / q, frt = e.freight / q, cha = e.cha / q;
      const p = packagingFor(key, m);
      const c = cogsOf(gRate, duty + frt + cha, p.cost);
      const vendors2 = [...e.vendors].sort((a, b) => b[1].value - a[1].value);
      cogsAt.set(`${key}|${m}`, {
        key,
        sku: skuName.get(key),
        name: im.name || null,
        cat: im.category || null,
        sub: im.sub_category || null,
        m,
        qty: s.basis === "ledger" ? q : 0,
        goods: s.basis === "ledger" ? e.goods : 0,
        rate: gRate,
        duty,
        frt,
        cha,
        landed: gRate + duty + frt + cha,
        parts: { customDuty: e.customDuty / q, sws: e.sws / q, caidc: e.caidc / q, cess: e.cess / q },
        rateBasis: s.basis,
        rateFrom: s.from,
        pack: p.cost,
        packBasis: p.basis,
        ...c,
        prov: e.prov,
        nsh: e.ships.size,
        vendor: vendors2[0]?.[0] || null,
        vendors: vendors2.map((v) => v[0])
      });
    }
  }
  const rows = [], skus = {};
  for (const r of cogsAt.values()) {
    if (!range.includes(r.m)) continue;
    const prev = cogsAt.get(`${r.key}|${addMonths(r.m, -1)}`);
    const cur = curByKeyMonth.get(`${r.key}|${r.m}`);
    if (!skus[r.key]) {
      const s = sales60.get(r.key);
      skus[r.key] = { sku: r.sku, name: r.name, cat: r.cat, sub: r.sub, rev60: s ? Math.round(s.revenue) : 0, qty60: s ? s.qty : 0, rev30: s ? Math.round(s.revenue30 || 0) : 0, qty30: s ? s.qty30 || 0 : 0 };
    }
    rows.push({
      k: r.key,
      m: r.m,
      qty: r.qty,
      spend: Math.round(r.goods),
      rate: r4(r.rate),
      duty: r4(r.duty),
      frt: r4(r.frt),
      cha: r4(r.cha),
      landed: r4(r.landed),
      rb: r.rateBasis,
      rf: r.rateFrom,
      pack: r4(r.pack),
      pb: r.packBasis,
      band: r.band,
      dexp: r4(r.dexp),
      cogs: r4(r.cogs),
      prov: r.prov,
      nsh: r.nsh,
      vendor: r.vendor,
      nv: r.vendors.length,
      prev: prev ? r4(prev.cogs) : null,
      prevRate: prev ? r4(prev.rate) : null,
      prevPack: prev ? r4(prev.pack) : null,
      prevBand: prev ? prev.band : null,
      prevVendor: prev ? prev.vendor : null,
      prevLanded: prev ? r4(prev.landed) : null,
      cur: cur ? r4(cur.cogs) : null,
      curSrc: cur ? cur.source : null
    });
  }
  rows.sort((a, b) => a.k < b.k ? -1 : a.k > b.k ? 1 : a.m < b.m ? -1 : 1);
  const monthly2 = new Map(range.map((m) => [m, { m, goods: 0, ...zeroParts(), duty: 0, mappedGoods: 0, unmappedGoods: 0, shipments: 0, pending: 0, flagged: 0, usd: 0 }]));
  for (const s of ships) {
    const e = monthly2.get(s.month);
    if (!e) continue;
    e.goods += s.goods;
    e.usd += s.usd;
    e.shipments += 1;
    if (s.pending) e.pending += 1;
    if (s.flagged) e.flagged += 1;
    for (const p of PARTS) e[p] += s.parts[p];
    e.duty += s.duty;
    for (const g of s.lines) {
      if (g.sku) e.mappedGoods += g.value;
      else e.unmappedGoods += g.value;
    }
  }
  const skusByMonth = /* @__PURE__ */ new Map();
  for (const r of rows) if (r.rb === "ledger") skusByMonth.set(r.m, (skusByMonth.get(r.m) || 0) + 1);
  const landedByMonth = [...monthly2.values()].map((e) => ({ ...e, landed: e.goods + e.duty + e.freight + e.cha, skus: skusByMonth.get(e.m) || 0 }));
  const shipList = ships.filter((s) => range.includes(s.month)).map((s) => ({
    id: s.id,
    date: s.date,
    voucher: s.voucher,
    vendor: s.vendor,
    usd: r2(s.usd),
    roe: r4(s.roe),
    goods: r2(s.goods),
    duty: r2(s.duty),
    freight: r2(s.parts.freight),
    cha: r2(s.parts.cha),
    landed: r2(s.landed),
    mult: s.goods ? r4(s.landed / s.goods) : null,
    status: s.status,
    lines: s.lines.length,
    skus: [...new Set(s.lines.map((g) => g.sku || g.name))].slice(0, 6),
    unmappedGoods: r2(s.lines.filter((g) => !g.sku).reduce((a, g) => a + g.value, 0))
  })).sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : a.voucher < b.voucher ? 1 : -1);
  const sub = /* @__PURE__ */ new Map();
  for (const g of prep.goods) {
    if (!range.includes(g.month)) continue;
    const im = g.sku ? itemMaster.get(g.key) || {} : {};
    const k = g.sku ? im.sub_category || "(no sub-category)" : "(unmapped names)";
    const e = sub.get(k) || { sub: k, cat: g.sku ? im.category || null : null, goods: 0, duty: 0, freight: 0, cha: 0, skus: /* @__PURE__ */ new Set() };
    e.goods += g.value;
    e.duty += dutyOf(g.parts);
    e.freight += g.parts.freight;
    e.cha += g.parts.cha;
    e.skus.add(g.key);
    sub.set(k, e);
  }
  const bySub = [...sub.values()].map((e) => ({ ...e, skus: e.skus.size, dutyPct: e.goods ? e.duty / e.goods : null, fcPct: e.goods ? (e.freight + e.cha) / e.goods : null, mult: e.goods ? (e.goods + e.duty + e.freight + e.cha) / e.goods : null })).sort((a, b) => b.goods - a.goods);
  const fxInvoices = ships.filter((s) => s.usd > 0 && s.month >= addMonths(range[0] || firstMonth, -1) && (!range.length || s.month <= range.at(-1))).map((s) => ({ date: s.date, voucher: s.voucher, vendor: s.vendor, usd: r2(s.usd), roe: r4(s.roe), goods: r2(s.goods) }));
  const fxBy = /* @__PURE__ */ new Map();
  for (const s of ships) {
    if (!(s.usd > 0)) continue;
    const e = fxBy.get(s.month) || { usd: 0, inr: 0, n: 0 };
    e.usd += s.usd;
    e.inr += s.goods;
    e.n += 1;
    fxBy.set(s.month, e);
  }
  const fxMonthly = range.map((m) => {
    const e = fxBy.get(m), p = fxBy.get(addMonths(m, -1));
    const roe = e ? e.inr / e.usd : null, prevRoe = p ? p.inr / p.usd : null;
    return { m, usd: e ? r2(e.usd) : 0, invoices: e ? e.n : 0, roe: r4(roe), prevRoe: r4(prevRoe), impact: roe != null && prevRoe != null ? r2(e.usd * (roe - prevRoe)) : null, impactPct: roe != null && prevRoe ? r4((roe - prevRoe) / prevRoe) : null };
  });
  const ledgers = [GOODS_LEDGER, ...Object.keys(CHARGE_LEDGERS)];
  const linking = ledgers.map((L) => {
    if (L === GOODS_LEDGER) {
      const up2 = prep.goods.reduce((a, g) => a + g.value, 0);
      return { ledger: L, part: "goods", uploaded: r2(up2), L1: null, L2: null, L3: null, unallocated: 0, check: 0, vouchers: ships.length };
    }
    const part = CHARGE_LEDGERS[L];
    const up = prep.charges.filter((c) => c.ledger === L).reduce((a, c) => a + c.value, 0);
    const ls = links.filter((l) => l.ledger === L);
    const by = (rule) => ls.filter((l) => l.rule === rule).reduce((a, l) => a + l.linked, 0);
    const un = unallocated.filter((u) => u.ledger === L).reduce((a, u) => a + u.value, 0);
    const n = (rule) => ls.filter((l) => l.rule === rule).length;
    return {
      ledger: L,
      part,
      uploaded: r2(up),
      L1: r2(by("L1")),
      L2: r2(by("L2")),
      L3: r2(by("L3")),
      unallocated: r2(un),
      check: r2(by("L1") + by("L2") + by("L3") + un - up),
      vouchers: ls.length,
      nL1: n("L1"),
      nL2: n("L2"),
      nL3: n("L3"),
      nNone: n(null),
      journalExcluded: prep.journals.included ? 0 : r2(prep.journals[part] || 0)
    };
  });
  const vend = /* @__PURE__ */ new Map();
  for (const s of ships) {
    if (!range.includes(s.month)) continue;
    const v = vend.get(s.vendor) || { vendor: s.vendor, goods: 0, landed: 0, shipments: 0, skus: /* @__PURE__ */ new Set(), lastDate: null };
    v.goods += s.goods;
    v.landed += s.landed;
    v.shipments += 1;
    s.lines.forEach((g) => v.skus.add(g.key));
    if (!v.lastDate || s.date > v.lastDate) v.lastDate = s.date;
    vend.set(s.vendor, v);
  }
  const vendors = [...vend.values()].map((v) => ({ ...v, skus: v.skus.size, spend: v.goods })).sort((a, b) => b.goods - a.goods);
  const unm = /* @__PURE__ */ new Map();
  for (const g of prep.goods) {
    if (g.sku) continue;
    const e = unm.get(g.name) || { name: g.name, value: 0, charges: 0, qty: 0, lines: 0, lastDate: null, reason: resolver.resolve(g.name, "product").reason || "unmapped" };
    e.value += g.value;
    e.charges += PARTS.reduce((a, p) => a + g.parts[p], 0);
    e.qty += g.qty;
    e.lines += 1;
    if (!e.lastDate || g.date > e.lastDate) e.lastDate = g.date;
    unm.set(g.name, e);
  }
  const unmappedImport = [...unm.values()].sort((a, b) => b.value - a.value);
  const zd = /* @__PURE__ */ new Map();
  for (const g of prep.goods) {
    if (!g.sku || !range.includes(g.month)) continue;
    const e = zd.get(g.key) || { sku: g.sku, key: g.key, goods: 0, duty: 0, qty: 0, ships: /* @__PURE__ */ new Set(), pendingShips: /* @__PURE__ */ new Set() };
    e.goods += g.value;
    e.duty += dutyOf(g.parts);
    e.qty += g.qty;
    e.ships.add(g.shipId);
    if (shipById.get(g.shipId)?.pending) e.pendingShips.add(g.shipId);
    zd.set(g.key, e);
  }
  const zeroDuty = [...zd.values()].filter((e) => !(e.duty > 0) && e.goods > 0).map((e) => {
    const im = itemMaster.get(e.key) || {};
    return { sku: e.sku, key: e.key, name: im.name || null, sub: im.sub_category || null, goods: e.goods, qty: e.qty, shipments: e.ships.size, pendingShipments: e.pendingShips.size, exempt: exemptKeys.has(e.key) };
  }).sort((a, b) => b.goods - a.goods);
  const costedKeys = new Set(rows.filter((r) => r.m === endMonth).map((r) => r.k));
  const noBom = [...costedKeys].filter((k) => !bomByKey.has(k)).map((k) => {
    const im = itemMaster.get(k) || {}, s = sales60.get(k);
    return { sku: skuName.get(k) || k, key: k, name: im.name || null, sub: im.sub_category || null, cat: im.category || null, revenue60: s?.revenue || 0 };
  }).sort((a, b) => b.revenue60 - a.revenue60);
  const linkOut = (l) => ({ ledger: l.ledger, part: l.part, type: l.type, voucher: l.voucher, date: l.date, vendor: l.vendor, value: r2(l.value), linked: r2(l.linked), rule: l.rule, how: l.how, days: l.days, shipments: l.shipments, ratio: r4(l.ratio), flag: l.flag });
  return {
    rows,
    skus,
    range,
    latestDataMonth,
    latestCompleteMonth,
    lastDataDate,
    coverage,
    landedByMonth,
    shipments: shipList,
    bySub,
    fxInvoices,
    fxMonthly,
    linking,
    vendors,
    journals: prep.journals,
    settings: { includeJournals, maxDays: LINK_MAX_DAYS, flagPct: FLAG_CHARGE_PCT, firstMonth, dutyExempt: [...exemptKeys] },
    totals: { uploaded: r2(prep.goods.reduce((a, g) => a + g.value, 0) + prep.charges.reduce((a, c) => a + c.value, 0)) },
    gaps: {
      unmappedImport,
      unallocated: unallocated.map((u) => ({ ...u, value: r2(u.value) })).sort((a, b) => b.value - a.value),
      flagged: links.filter((l) => l.flag === "over60").map(linkOut).sort((a, b) => b.ratio - a.ratio),
      partial: links.filter((l) => l.flag === "partial").map(linkOut),
      zeroDuty,
      pending: shipList.filter((s) => s.status === "pending"),
      noBom,
      multiSku: [...resolver.multi.values()],
      unknownLedgers: prep.unknownLedgers,
      sampleShipments: samples
    },
    _detail: { goods: prep.goods, links, shipById, cogsAt, packagingFor, byKey, skuName, lastMonth, linkOut, ships, pkgLines: pkg.lines, reviewExcluded: pkg.reviewExcluded }
  };
}
function computeOverall({ dom, imp, packagingRaw, mapping, pkgMaster, bom, itemMaster, sales60, current, startMonth, endMonth, fixAt = null, adj = null }) {
  const pkgMasterByKey = new Map(pkgMaster.map((p) => [skuKey(p.packaging_sku), p]));
  const resolver = buildResolver(mapping, new Set(pkgMasterByKey.keys()));
  const pkg = prepareLines(packagingRaw, resolver, "packaging", fixAt, { reviewExclude: adj?.exclude });
  const lastMonth = [dom._detail.lastMonth, imp._detail.lastMonth, endMonth].filter(Boolean).sort().at(-1);
  const { bomByKey, packagingFor } = packagingContext({ pkgLines: pkg.lines, pkgMasterByKey, bom, lastMonth, overrides: adj?.packaging });
  const range = monthsBetween(startMonth, endMonth);
  const dM = dom._detail.domMonthly, iM = imp._detail.byKey;
  const skuName = new Map([...imp._detail.skuName, ...dom._detail.skuName]);
  const curByKeyMonth = /* @__PURE__ */ new Map();
  for (const c of current || []) curByKeyMonth.set(`${skuKey(c.sku)}|${monthOf(c.month)}`, { cogs: Number(c.cogs), source: c.cogs_source });
  const cogsAt = /* @__PURE__ */ new Map();
  for (const key of /* @__PURE__ */ new Set([...dM.keys(), ...iM.keys()])) {
    const d = dM.get(key) || /* @__PURE__ */ new Map(), i = iM.get(key) || /* @__PURE__ */ new Map();
    const merged = /* @__PURE__ */ new Map();
    for (const m of /* @__PURE__ */ new Set([...d.keys(), ...i.keys()])) {
      const a = d.get(m), b = i.get(m);
      const dq = a?.qty || 0, iq = b?.qty || 0;
      if (!(dq + iq > 0)) continue;
      const iCharges = b ? dutyOf(b) + b.freight + b.cha : 0;
      const vendors2 = /* @__PURE__ */ new Map();
      for (const [v, x] of a?.vendors || []) vendors2.set(v, { value: x.value, src: "domestic" });
      for (const [v, x] of b?.vendors || []) vendors2.set(v, { value: (vendors2.get(v)?.value || 0) + x.value, src: "import" });
      merged.set(m, { qty: dq + iq, dq, iq, dVal: a?.value || 0, iGoods: b?.goods || 0, iDuty: b ? dutyOf(b) : 0, iFc: b ? b.freight + b.cha : 0, iCharges, vendors: vendors2, prov: !!b?.prov });
    }
    const im = itemMaster.get(key) || {};
    const ovr = adj?.product?.get(key), bought = ovr ? new Map([...d].filter(([, e]) => e.qty > 0).map(([m, e]) => [m, e.lastIns || null])) : null;
    for (const [m, s0] of carrySeries(merged, lastMonth)) {
      const e = s0.e, q = e.qty;
      const o = ovr ? overrideAt(ovr, m, bought) : null;
      const s = o ? { ...s0, basis: "override", from: o.from_month } : s0;
      const ledgerRate = (e.dVal + e.iGoods) / q;
      const rate = o ? Number(o.rate) : ledgerRate, duty = e.iDuty / q, fc = e.iFc / q;
      const p = packagingFor(key, m);
      const c = cogsOf(rate, duty + fc, p.cost);
      const vendors2 = [...e.vendors].sort((x, y) => y[1].value - x[1].value);
      cogsAt.set(`${key}|${m}`, {
        key,
        sku: skuName.get(key),
        name: im.name || null,
        cat: im.category || null,
        sub: im.sub_category || null,
        m,
        qty: s.basis === "ledger" ? q : 0,
        dq: s.basis === "ledger" ? e.dq : 0,
        iq: s.basis === "ledger" ? e.iq : 0,
        spend: s.basis === "ledger" ? e.dVal + e.iGoods + e.iCharges : 0,
        rate,
        duty,
        fc,
        dRate: e.dq ? e.dVal / e.dq : null,
        iRate: e.iq ? (e.iGoods + e.iCharges) / e.iq : null,
        src: e.dq && e.iq ? "both" : e.dq ? "domestic" : "import",
        rateBasis: s.basis,
        rateFrom: s.from,
        pack: p.cost,
        packBasis: p.basis,
        ...c,
        prov: e.prov,
        ...o ? { ledgerRate, adjId: o.id } : {},
        vendor: vendors2[0]?.[0] || null,
        vendors: vendors2.map((v) => v[0])
      });
    }
  }
  const rows = [], skus = {};
  for (const r of cogsAt.values()) {
    if (!range.includes(r.m)) continue;
    const prev = cogsAt.get(`${r.key}|${addMonths(r.m, -1)}`);
    const cur = curByKeyMonth.get(`${r.key}|${r.m}`);
    if (!skus[r.key]) {
      const s = sales60.get(r.key);
      skus[r.key] = { sku: r.sku, name: r.name, cat: r.cat, sub: r.sub, rev60: s ? Math.round(s.revenue) : 0, qty60: s ? s.qty : 0, rev30: s ? Math.round(s.revenue30 || 0) : 0, qty30: s ? s.qty30 || 0 : 0 };
    }
    rows.push({
      k: r.key,
      m: r.m,
      qty: r.qty,
      dq: r.dq,
      iq: r.iq,
      spend: Math.round(r.spend),
      rate: r4(r.rate),
      duty: r4(r.duty),
      fc: r4(r.fc),
      dRate: r4(r.dRate),
      iRate: r4(r.iRate),
      src: r.src,
      rb: r.rateBasis,
      rf: r.rateFrom,
      ...r.adjId ? { lr: r4(r.ledgerRate) } : {},
      pack: r4(r.pack),
      pb: r.packBasis,
      band: r.band,
      dexp: r4(r.dexp),
      cogs: r4(r.cogs),
      prov: r.prov,
      vendor: r.vendor,
      nv: r.vendors.length,
      prev: prev ? r4(prev.cogs) : null,
      prevRate: prev ? r4(prev.rate) : null,
      prevPack: prev ? r4(prev.pack) : null,
      prevBand: prev ? prev.band : null,
      prevVendor: prev ? prev.vendor : null,
      cur: cur ? r4(cur.cogs) : null,
      curSrc: cur ? cur.source : null
    });
  }
  rows.sort((a, b) => a.k < b.k ? -1 : a.k > b.k ? 1 : a.m < b.m ? -1 : 1);
  for (const r of rows) for (const f of Object.keys(r)) if (r[f] == null || OPTIONAL_ZERO.has(f) && r[f] === 0 || f === "prov" && !r[f] || f === "rf" && r.rb === "ledger" || f === "prevVendor" && r[f] === r.vendor) delete r[f];
  const iBy = new Map(imp.landedByMonth.map((x) => [x.m, x]));
  const skusBy = /* @__PURE__ */ new Map();
  for (const r of rows) if (r.rb === "ledger") skusBy.set(r.m, (skusBy.get(r.m) || 0) + 1);
  const spendByMonth = dom.spendByMonth.map((x) => {
    const i = iBy.get(x.m);
    const iMapped = i ? i.landed * (i.goods ? i.mappedGoods / i.goods : 0) : 0;
    const iUnm = i ? i.landed - iMapped : 0;
    return {
      m: x.m,
      domestic: x.domestic,
      import: iMapped,
      unmappedDomestic: x.unmappedDomestic,
      unmappedImport: iUnm,
      excludedDomestic: x.excludedDomestic,
      total: x.domestic + iMapped,
      unmappedTotal: x.unmappedDomestic + iUnm,
      skus: skusBy.get(x.m) || 0
    };
  });
  const vendors = [...dom.vendors.map((v) => ({ ...v, source: "Domestic" })), ...imp.vendors.map((v) => ({ vendor: v.vendor, spend: v.landed, skus: v.skus, lastDate: v.lastDate, source: "Import" }))].sort((a, b) => b.spend - a.spend);
  const skuVend = /* @__PURE__ */ new Map(), both = /* @__PURE__ */ new Map();
  const addSV = (key, vendor, src, qty, value) => {
    if (!skuVend.has(key)) skuVend.set(key, /* @__PURE__ */ new Map());
    const e = skuVend.get(key).get(vendor) || { qty: 0, value: 0, src };
    e.qty += qty;
    e.value += value;
    skuVend.get(key).set(vendor, e);
    const b = both.get(key) || { dq: 0, dv: 0, iq: 0, iv: 0, ig: 0 };
    if (src === "domestic") {
      b.dq += qty;
      b.dv += value;
    } else {
      b.iq += qty;
      b.iv += value;
    }
    both.set(key, b);
  };
  for (const l of dom._detail.domLines) if (range.includes(l.month)) addSV(l.key, l.vendor, "domestic", l.qty, l.value);
  for (const g of imp._detail.goods) if (g.sku && g.qty > 0 && range.includes(g.month)) {
    addSV(g.key, g.vendor, "import", g.qty, g.value + PARTS.reduce((a, p) => a + g.parts[p], 0));
    both.get(g.key).ig += g.value;
  }
  const multiVendor = [], singleVendor = [], bothSources = [];
  for (const [key, vm] of skuVend) {
    const list = [...vm].map(([vendor, x]) => ({ vendor, source: x.src, qty: x.qty, spend: x.value, rate: x.value / x.qty })).sort((a, b2) => a.rate - b2.rate);
    const im = itemMaster.get(key) || {};
    const base = { sku: skuName.get(key), key, name: im.name || null, sub: im.sub_category || null, cat: im.category || null, spend: list.reduce((a, x) => a + x.spend, 0) };
    if (list.length > 1) {
      const best = list[0].rate;
      multiVendor.push({ ...base, vendors: list.map((x) => ({ ...x, gapPct: best > 0 ? (x.rate - best) / best : null })), saving: list.reduce((a, x) => a + (x.rate - best) * x.qty, 0) });
    } else singleVendor.push({ ...base, vendor: list[0].vendor, source: list[0].source, rate: list[0].rate });
    const b = both.get(key);
    if (b && b.dq > 0 && b.iq > 0) {
      const dRate = b.dv / b.dq, iRate = b.iv / b.iq;
      bothSources.push({ ...base, dq: b.dq, dRate, iq: b.iq, iRate, iGoodsRate: b.ig / b.iq, gap: iRate - dRate, gapPct: dRate ? (iRate - dRate) / dRate : null });
    }
  }
  multiVendor.sort((a, b) => b.saving - a.saving);
  singleVendor.sort((a, b) => b.spend - a.spend);
  bothSources.sort((a, b) => b.spend - a.spend);
  const coverageKeys = /* @__PURE__ */ new Set([...rows.map((r) => r.k), ...sales60.keys()]);
  const bomCoverage = [...coverageKeys].map((key) => {
    const im = itemMaster.get(key) || {}, s = sales60.get(key);
    return { sku: im.sku || skuName.get(key) || key, key, name: im.name || null, sub: im.sub_category || null, cat: im.category || null, hasBom: bomByKey.has(key), revenue60: s?.revenue || 0, qty60: s?.qty || 0 };
  }).filter((x) => x.cat !== "Packaging").sort((a, b) => b.revenue60 - a.revenue60);
  const costedKeys = new Set([...cogsAt.values()].filter((r) => r.m === endMonth).map((r) => r.key));
  const soldNoCost = [...sales60].filter(([key, s]) => !costedKeys.has(key) && s.revenue > 0).map(([key, s]) => {
    const im = itemMaster.get(key) || {};
    return { sku: im.sku || key, key, name: im.name || null, sub: im.sub_category || null, cat: im.category || null, revenue60: s.revenue, qty60: s.qty, current: curByKeyMonth.get(`${key}|${endMonth}`)?.cogs ?? null };
  }).filter((x) => x.cat !== "Packaging").sort((a, b) => b.revenue60 - a.revenue60);
  const lastDataDate = [dom.lastDataDate, imp.lastDataDate].filter(Boolean).sort()[0] || null;
  const { coverage, latestCompleteMonth } = coverageFor(range, lastDataDate);
  const multi = new Map([...dom.gaps.multiSku, ...imp.gaps.multiSku].map((x) => [x.name, x]));
  return {
    rows,
    skus,
    range,
    latestDataMonth: [dom.latestDataMonth, imp.latestDataMonth].filter(Boolean).sort().at(-1) || null,
    latestCompleteMonth,
    lastDataDate,
    coverage,
    spendByMonth,
    vendors,
    multiVendor,
    singleVendor: singleVendor.slice(0, 200),
    bothSources: bothSources.slice(0, 300),
    packagingTop: dom.packagingTop,
    bomCoverage: bomCoverage.slice(0, 500),
    bomSold: {
      sold: bomCoverage.filter((x) => x.revenue60 > 0).length,
      withBom: bomCoverage.filter((x) => x.revenue60 > 0 && x.hasBom).length,
      revenue: bomCoverage.reduce((a, x) => a + (x.revenue60 > 0 ? x.revenue60 : 0), 0),
      revenueWithBom: bomCoverage.reduce((a, x) => a + (x.revenue60 > 0 && x.hasBom ? x.revenue60 : 0), 0)
    },
    // Display only: how many SKUs have a single vendor and their spend (the list itself is cut at 200).
    singleVendorTotal: { n: singleVendor.length, spend: singleVendor.reduce((a, x) => a + x.spend, 0) },
    journals: imp.journals,
    gaps: {
      unmappedDomestic: dom.gaps.unmappedDomestic,
      unmappedPackaging: dom.gaps.unmappedPackaging,
      unmappedImport: imp.gaps.unmappedImport,
      soldNoCost,
      noBom: bomCoverage.filter((x) => !x.hasBom && x.revenue60 > 0),
      pkgNotInMaster: dom.gaps.pkgNotInMaster,
      pkgNoCost: dom.gaps.pkgNoCost,
      multiSku: [...multi.values()],
      stockistExcluded: dom.gaps.stockistExcluded,
      excludedByVendor: dom.gaps.excludedByVendor,
      rateOutliers: dom.gaps.rateOutliers,
      unallocated: imp.gaps.unallocated,
      flagged: imp.gaps.flagged,
      zeroDuty: imp.gaps.zeroDuty,
      pending: imp.gaps.pending,
      sampleShipments: imp.gaps.sampleShipments,
      debitReversals: dom.gaps.debitReversals,
      // Booking checks (packaging / domestic ledgers, goods rate = domestic): the same lists as the Domestic tab.
      productAsPackaging: dom.gaps.productAsPackaging,
      packagingAsProduct: dom.gaps.packagingAsProduct,
      pkgOddRate: dom.gaps.pkgOddRate,
      pkgMixedItems: dom.gaps.pkgMixedItems,
      pkgMasterOnly: dom.gaps.pkgMasterOnly,
      pkgHighShare: dom.gaps.pkgHighShare
    },
    _detail: { cogsAt, packagingFor, pkgLines: pkg.lines, reviewExcluded: [...dom._detail.reviewExcluded, ...pkg.reviewExcluded] }
  };
}

// .pc-src/api/_pcReview.js
function adjFrom(rows) {
  const active = (rows || []).filter((r) => !r.removed_at);
  const exclude = /* @__PURE__ */ new Map(), product = /* @__PURE__ */ new Map(), packaging = /* @__PURE__ */ new Map();
  for (const a of active) {
    if (a.kind === "exclude_line" && a.line_key) exclude.set(a.line_key, { id: a.id, reason: a.reason, by: a.created_by_email, at: a.created_at });
    if (a.kind === "override_rate" && a.sku && Number(a.rate) > 0) {
      const m = a.sku_kind === "packaging" ? packaging : product;
      const k = skuKey(a.sku);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(a);
    }
  }
  const stamp = (rows || []).reduce((s, r) => [s, r.created_at, r.removed_at].filter(Boolean).sort().at(-1), "");
  return { exclude, product, packaging, version: `${(rows || []).length}:${active.length}:${stamp}` };
}

// .pc-src/api/product-cost.js
import { BigQuery as BigQuery2 } from "@google-cloud/bigquery";

// .pc-src/api/_bq.js
import { BigQuery } from "@google-cloud/bigquery";

// .pc-src/api/_intlFx.js
var FX_TABLE = "`frido-429506.Frido_BigQuery.fx_usd_inr_daily`";
var INTL_FX_CTES = `intl_fx AS (
  SELECT FORMAT_DATE('%Y-%m', rate_date) AS mon, AVG(IF(rate_date = source_date, usd_inr, NULL)) AS usd
  FROM (SELECT rate_date, source_date, ARRAY_AGG(usd_inr ORDER BY fetched_at DESC LIMIT 1)[OFFSET(0)] AS usd_inr FROM ${FX_TABLE} GROUP BY 1, 2)
  GROUP BY 1 HAVING usd IS NOT NULL
),
intl_fx_edge AS (
  SELECT MIN(mon) AS first_mon,
    ARRAY_AGG(usd ORDER BY mon LIMIT 1)[OFFSET(0)] AS first_usd,
    ARRAY_AGG(usd ORDER BY mon DESC LIMIT 1)[OFFSET(0)] AS last_usd
  FROM intl_fx
),`;

// .pc-src/src/config/packagingVendorAliases.js
var PACKAGING_VENDOR_ALIASES = [
  ["Asul Mg", "Asul Mg Creative Private Limited"]
];

// .pc-src/api/_packagingTab.js
var baseKey = (name) => String(name || "").toLowerCase().replace(/[.,()]/g, " ").replace(/\s*-\s*(cr|creditor|creditors)\s*$/, "").replace(/\b(cr|creditor|creditors)\s*$/, "").replace(/\bprivate\b/g, "pvt").replace(/\blimited\b/g, "ltd").replace(/[^a-z0-9]+/g, "") || "(no vendor)";
var aliasMap = (list = PACKAGING_VENDOR_ALIASES) => new Map(list.map(([from, to]) => [baseKey(from), baseKey(to)]));
var ALIAS = aliasMap();

// .pc-src/api/product-cost.js
var PARSER_DATE_FIX_AT = "2026-12-04T06:36:58Z";
var TTL_MS = 10 * 60 * 1e3;
var BQ_TTL_MS = 6 * 60 * 60 * 1e3;
var BQ_SQL = {
  mapping: "SELECT TRIM(productid) AS productid, TRIM(masterskucode) AS masterskucode FROM `frido-429506.sharepoint_to_gcp.Frido_Item_Master__productid_sku_mapping`",
  items: `
      SELECT REGEXP_REPLACE(UPPER(TRIM(Product_Code)), r'[^A-Z0-9-]', '') AS sku_key, ANY_VALUE(TRIM(Product_Code)) AS sku, ANY_VALUE(TRIM(Name)) AS name,
        CASE WHEN LOWER(ANY_VALUE(Category_Name)) LIKE '%spare%' THEN 'Others' ELSE ANY_VALUE(TRIM(Category_Name)) END AS category,
        CASE WHEN LOWER(ANY_VALUE(Category_Name)) LIKE '%spare%' THEN 'Others' ELSE ANY_VALUE(TRIM(Sub_category)) END AS sub_category
      FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master\`
      WHERE Product_Code IS NOT NULL AND TRIM(Product_Code) != '' GROUP BY sku_key`,
  // Last 60 days of sales, ex-GST (same window and statuses as api/cogs-context.js), plus the last 30 days of the same rows
  // for the selling price (ASP): conditional sums in the same scan, so the bytes read don't change.
  sales: (start, start30) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(start30)) throw new Error("bad sales window start");
    return `
      SELECT REGEXP_REPLACE(UPPER(TRIM(masterskucode)), r'[^A-Z0-9-]', '') AS sku_key, SUM(CAST(ItemQty AS FLOAT64)) AS qty, SUM(SellingPrice_Exc_GST) AS revenue,
        SUM(IF(OrderDate >= DATE '${start30}', CAST(ItemQty AS FLOAT64), 0)) AS qty30, SUM(IF(OrderDate >= DATE '${start30}', SellingPrice_Exc_GST, 0)) AS revenue30
      FROM \`frido-429506.production.fact_all_platform_sales_report\`
      WHERE OrderDate >= DATE '${start}' AND Order_Status NOT IN ('Cancelled', 'RTO', 'Return', 'CIR')
        AND masterskucode IS NOT NULL AND TRIM(masterskucode) != ''
      GROUP BY sku_key`;
  }
};
BQ_SQL.salesRange = `
      SELECT REGEXP_REPLACE(UPPER(TRIM(masterskucode)), r'[^A-Z0-9-]', '') AS sku_key, SUM(CAST(ItemQty AS FLOAT64)) AS qty, SUM(SellingPrice_Exc_GST) AS revenue
      FROM \`frido-429506.production.fact_all_platform_sales_report\`
      WHERE OrderDate BETWEEN @start AND @end AND Order_Status NOT IN ('Cancelled', 'RTO', 'Return', 'CIR')
        AND masterskucode IS NOT NULL AND TRIM(masterskucode) != ''
      GROUP BY sku_key`;
export {
  BQ_SQL,
  PARSER_DATE_FIX_AT,
  addMonths,
  adjFrom,
  computeDomestic,
  computeImport,
  computeOverall,
  monthOf,
  monthsBetween,
  skuKey
};
