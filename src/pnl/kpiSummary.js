import { netRevenueOf, getCogsForRange } from './pnlUtils.js'

// The tab's cost summary (whole-range ₹ and %-of-covered-net), a pure function of one channel view's inputs. Moved unchanged out of PnLPage's
// kpiSummary memo so the Overall comparison can run it for every channel; the only addition is cm1ExcRev (ex-GST revenue of the CM1-covered rows).
export function kpiSummaryOf({ inProgress, activeData, activeSndBySku, activeAdSpendMap, cogsMonthlyMap, activeMobilityNetBySubCat, activeNetScale, filters, offlineOverride = false }) {
    if (inProgress) {
      return { net: activeData?.net ?? 0, cogs: null, gm: null, snd: null, cm1: null, spend: null, cm2: null, roas: null, cogsPct: null, gmPct: null, sndPct: null, cm1Pct: null, spendPct: null, cm2Pct: null }
    }
    let net = 0, grossExcRev = 0, netCovered = 0, cogs = 0, anyCosted = false, snd = 0, sndNetCovered = 0, anySnd = false, spend = 0
    let cm1 = 0, cm1NetCovered = 0, anyCm1 = false, cm2NetCovered = 0, cm1ExcRev = 0
    if (!activeData) {
      return { net, cogs: null, gm: null, snd: null, cm1: null, spend, cm2: null, roas: null, cogsPct: null, gmPct: null, sndPct: null, cm1Pct: null, spendPct: null, cm2Pct: null }
    }
    // Ad spend is keyed by SubCategory name only (activeAdSpendMap[sc]) — sum it once per unique
    // sc, NOT once per (cat, sc) iteration below, or any SubCategory name that appears under 2+
    // Categories gets its spend added multiple times (this previously inflated D2C's "All" Mktg
    // Spend/CM2 by counting "Mouse Wrist Support"/"Sparepart" — both shared across categories —
    // 2x). PnLFinancialTable.jsx's totSpend avoids this the same way, by summing Object.entries
    // (adSpendMap) directly instead of accumulating inside the per-row loop.
    const visibleScSet = new Set()
    Object.values(activeData.subCatData || {}).forEach(scMap => Object.keys(scMap).forEach(sc => visibleScSet.add(sc)))
    Array.from(visibleScSet).forEach(sc => { spend += activeAdSpendMap?.[sc] || 0 })
    Object.entries(activeData.subCatData || {}).forEach(([cat, scMap]) => {
      Object.entries(scMap).forEach(([sc, d]) => {
        // Net Revenue via the shared netRevenueOf() formula (./pnlUtils.js) — previously this
        // block hand-rolled its own totalReturn = cancelRev+rtoRev+cirRev+returnRev WITHOUT
        // subtracting codCancelRev, unlike netRevenueOf()/netOf() (which the KPI card's own
        // "Net Revenue" figure, the Financial View Total row, and the trend chart all use). COD
        // cancellations are pre-dispatch drops, not true returns, so omitting the exclusion here
        // overstated Returns and understated Net Revenue for D2C specifically (the only channel
        // with real cod_cancel_rev) versus every other number on this exact same KPI row.
        const rowR = netRevenueOf(d, sc, activeMobilityNetBySubCat, cat, activeNetScale)
        const rowNet = rowR.net
        const excRev = d.excRev || 0
        net += rowNet
        grossExcRev += excRev

        let rowCogs = 0, rowNetCovered = 0, rowAnyCosted = false, rowSnd = 0, rowSndNetCovered = 0, rowAnySnd = false
        const skuEntriesForRow = Object.entries(activeData.skuData?.[cat]?.[sc] || {})
        // Mobility whitelist net is a SUBCATEGORY-level override — distribute it proportionally
        // across this subcategory's SKUs by each SKU's own standard-formula net share, exactly
        // like PnLFinancialTable.jsx's costsForSkus() does (same whitelistNet/standardNetTotal
        // pattern). Without this, kpiSummary summed each SKU's un-overridden netRevenueOf(sd).net
        // directly — since that call passes no scName/catName, the whitelist guard is a permissive
        // no-op there, so every Mobility SKU's COGS/GM/CM1 silently used the standard formula
        // instead of the manager-defined whitelist net the Financial Table's Total row correctly
        // uses, producing a real KPI-vs-Total CM1%/CM2% mismatch confirmed live (58.6% vs 38.4%
        // for the same date range).
        const rowWhitelistNet = activeMobilityNetBySubCat[`${cat}::${sc}`] != null ? activeMobilityNetBySubCat[`${cat}::${sc}`] : null
        const rowStandardNetTotal = rowWhitelistNet != null ? skuEntriesForRow.reduce((s, [, sd]) => s + netRevenueOf(sd, undefined, {}, undefined, activeNetScale).net, 0) : 0
        skuEntriesForRow.forEach(([sku, sd]) => {
          const skRStandard = netRevenueOf(sd, undefined, {}, undefined, activeNetScale)
          const skR = rowWhitelistNet != null && rowStandardNetTotal > 0
            ? { ...skRStandard, net: rowWhitelistNet * (skRStandard.net / rowStandardNetTotal) }
            : skRStandard
          const skNet = skR.net
          const netUnits = skR.netUnits
          // Month-aware COGS, split proportionally across the months this date range touches
          // (same as PnLFinancialTable.jsx's costsForSkus() and this file's own amzDailyPnL),
          // falling back to the ASP-based estimate for any sku+month missing a real entry —
          // without this fallback, this block silently dropped uncosted SKUs from both cogs and
          // netCovered instead of estimating them, so kpiSummary's COGS%/GM%/CM1%/CM2% covered a
          // DIFFERENT set of SKUs than the Financial View table's identical-looking %s for the
          // same date range.
          const skUnits = skR.units || 0
          const skAsp = skUnits > 0 ? skR.gross / skUnits : 0
          const perUnitCogs = getCogsForRange({ sku, units: skUnits, startDate: filters.start, endDate: filters.end, cogsMonthlyMap, asp: skAsp, offlineOverride }).perUnitBlended
          if (perUnitCogs > 0 || netUnits > 0) { rowCogs += perUnitCogs * netUnits; rowNetCovered += skNet; rowAnyCosted = true }
          if (activeSndBySku && activeSndBySku[sku] != null) { rowSnd += activeSndBySku[sku]; rowSndNetCovered += skNet; rowAnySnd = true }
        })
        if (rowAnyCosted) { cogs += rowCogs; netCovered += rowNetCovered; anyCosted = true }
        if (rowAnySnd) { snd += rowSnd; sndNetCovered += rowSndNetCovered; anySnd = true }
        // CM1 is computed and gated PER ROW (rowGm - rowSnd, only when BOTH costs are known for
        // this row) then summed — exactly like PnLFinancialTable.jsx's tot.cm1 (which sums only
        // rows where r.cm1Covered is true). Previously this derived CM1 from whole-range
        // accumulators (netCovered - cogs - snd) gated on whole-range anyCosted/anySnd flags,
        // which let a row that's COGS-covered but NOT SnD-covered (or vice versa) leak its COGS/
        // net into the global gm term even though the table correctly excludes that exact row
        // from CM1 — a genuine per-row-vs-aggregate mismatch, not just a rounding difference.
        if (rowAnyCosted && rowAnySnd) {
          const rowGm = rowNetCovered - rowCogs
          cm1 += rowGm - rowSnd
          // Product-level net (same base as COGS%/GM%) — rowNet also counts revenue with no product
          // detail (Flipkart/Myntra estimated days), which put CM1%/CM2% on a different base from
          // GM% on the same card (fix/pnl-data item 2).
          cm1NetCovered += rowNetCovered
          cm1ExcRev += excRev // gross ex GST of the CM1-covered rows only: numerator of the tab's breakeven ROAS
          cm2NetCovered += rowNetCovered
          anyCm1 = true
        }
      })
    })
    const gm = anyCosted ? netCovered - cogs : null
    const cm1Covered = anyCm1
    const cm1Final = cm1Covered ? cm1 : null
    // No ad-spend source for this channel (CRED, Firstcry, Myntra, …): spend is unknown, not ₹0 —
    // so Mktg shows "Not available" and CM2 stays — (fix/pnl-data 4d).
    const hasSpendSource = activeAdSpendMap != null
    const cm2 = cm1Covered && hasSpendSource ? cm1 - spend : null
    return {
      net, cogs: anyCosted ? cogs : null, gm, snd: anySnd ? snd : null, cm1: cm1Final, spend: hasSpendSource ? spend : null, cm2,
      // Net Revenue the margin lines are measured on (product-level rows only) — below `net` when
      // part of the period has no product detail (Flipkart/Myntra estimated days, fix/pnl-data item 2).
      actualNet: anyCosted ? netCovered : null,
      // ROAS = Gross Revenue (Ex GST, before returns) ÷ Marketing Spend — same formula and same
      // numerator base ("Revenue (Ex GST) / Spend") the Ads tab's own Overall ROAS card uses, so
      // this always matches that number exactly rather than drifting via a different revenue base.
      roas: spend > 0 ? grossExcRev / spend : null,
      cogsPct: anyCosted && netCovered > 0 ? (cogs / netCovered * 100) : null,
      gmPct: gm != null && netCovered > 0 ? (gm / netCovered * 100) : null,
      sndPct: anySnd && sndNetCovered > 0 ? (snd / sndNetCovered * 100) : null,
      cm1Pct: cm1Final != null && cm1NetCovered > 0 ? (cm1Final / cm1NetCovered * 100) : null,
      spendPct: hasSpendSource && net > 0 ? (spend / net * 100) : null,
      cm2Pct: cm2 != null && cm2NetCovered > 0 ? (cm2 / cm2NetCovered * 100) : null,
      cm1ExcRev: cm1Final != null ? cm1ExcRev : null,
      // covered-net bases of the CM1 / CM2 % (exposed so a total over several channels can divide by the same base)
      cm1NetCovered: cm1Final != null ? cm1NetCovered : null,
      cm2NetCovered: cm2 != null ? cm2NetCovered : null,
    }
}

