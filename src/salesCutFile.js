// Which static copy of the sales cut a person loads. The cut holds the ad-spend fields (ads, pnlAdSpendMap, pnlRawAdSpend);
// a CDN file cannot be trimmed per person, so the hourly job writes a second copy without them ('-noads') and people who
// may not read ad data load that one. Same rule as the server (api/_overviewSections.js mayReadAdsData, used by /api/bq).
// Server side the file route requires the same keys (api/_permissionMap.js).
import { mayReadAdsData } from '../api/_overviewSections.js'

// tabs null = access not loaded yet / unrestricted preview: treated like hasAdsAccess(null), the full copy.
export function salesCutFiles({ isAdmin = false, tabs = null } = {}) {
  const ads = isAdmin || !tabs || mayReadAdsData({ admin: false, tabs })
  return ads
    ? { cur: '/sales-data.json', last: '/sales-data-lastmonth.json', noAds: false }
    : { cur: '/sales-data-noads.json', last: '/sales-data-lastmonth-noads.json', noAds: true }
}

// Module-level choice for code that has no access to the person's permissions (useLastMonth). Set by App on render.
let current = salesCutFiles()
export const setSalesCutFiles = f => { current = f }
export const currentSalesCutFiles = () => current
