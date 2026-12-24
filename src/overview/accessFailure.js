// Overview: when the server's admin check failed, say so instead of drawing an empty card (live feedback 3, item 5).
// The server (api/_overviewGate.js) adds `_access: { stripped: [...], reason }` to a trimmed /api/bq answer. This is the client rule:
// a section card that WOULD be drawn (the person's section access says yes) is replaced by the failure message when the marker says
// that section was stripped AND either the admin check failed (reason below) or this person is an admin per their own profile.
// A person who is simply not permitted keeps the existing behaviour: the section flag is off and the card is not drawn.
import { ADMIN_CHECK_FAILURES } from '../../api/_overviewSections.js'

export const ACCESS_FAILED_TEXT = 'Access check failed. Contact admin'

export function accessFailedFor(section, { marker, isAdmin = false, sections = {} } = {}) {
  if (!sections?.[section]) return false                       // card not drawn anyway: nothing to replace
  const stripped = marker?.stripped
  if (!Array.isArray(stripped) || !stripped.includes(section)) return false
  return ADMIN_CHECK_FAILURES.includes(marker.reason) || !!isAdmin
}
