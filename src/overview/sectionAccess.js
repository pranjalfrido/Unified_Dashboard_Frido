// Overview section access for the app: one source with the server (api/_overviewSections.js, pure JS).
// null tabs = the person's access is not loaded yet / unrestricted preview: every section (same as hasAdsAccess(null)).
import { overviewSections, OVERVIEW_SECTION_KEYS } from '../../api/_overviewSections.js'
export { OVERVIEW_SECTION_KEYS }
export const OVERVIEW_ALL_SECTIONS = { sales: true, ads: true, customers: true, inventory: true, logistics: true }
export const overviewSectionsFor = ({ isAdmin, tabs }) => (isAdmin || !tabs ? OVERVIEW_ALL_SECTIONS : overviewSections({ admin: false, tabs }))
