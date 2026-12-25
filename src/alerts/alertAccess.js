// Which bell alerts a person may see. An alert's `requiredPermission` is one key, an array (any one grants it) or 'admin'.
// FAIL CLOSED, like the Actions panel (src/actions/actionModel.js visibleActions): an alert with no key is for admins only, and
// permissions that are not known yet (tabs not an array) grant nothing.
import { makeCan } from '../actions/actionModel.js'

export function filterAlertsByAccess(alerts, { isAdmin = false, tabs = null } = {}) {
  const can = makeCan({ isAdmin, tabs })
  return (alerts || []).filter(a => {
    const req = a?.requiredPermission
    if (req === 'admin') return can.admin
    const keys = (Array.isArray(req) ? req : [req]).filter(Boolean)
    if (!keys.length) return can.admin
    return keys.some(k => can(k))
  })
}
