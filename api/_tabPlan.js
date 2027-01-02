// Team members → save a member's tabs (api/auth-admin.js setTabs): which keys to store, from the editor's list and what they had.
// Pure; no imports. One NavAI permission (1 Jan 2027, src/permissionTree.js RETIRED_KEYS):
//   - NavAI ('ask') is granted or removed only by the NavAI owners (canPulse); otherwise it stays as it was.
//   - Retired keys are never added and never removed here (the editor no longer shows them), so a save never takes away a
//     grant someone still relies on while they move over (overview:targets → Targets, cs:escalation → escalation finder).
export const NAVAI_KEYS = ['ask']
export const RETIRED = ['ask:sql', 'ask:files', 'cs:escalation', 'overview:targets']
export function planTabs(had, tabs, canPulse) {
  const h = Array.isArray(had) ? had : []
  let want = [...new Set((Array.isArray(tabs) ? tabs : []).filter(t => typeof t === 'string' && t))]
  if (!canPulse) want = [...want.filter(t => !NAVAI_KEYS.includes(t)), ...h.filter(t => NAVAI_KEYS.includes(t))]
  want = [...new Set([...want.filter(t => !RETIRED.includes(t)), ...h.filter(t => RETIRED.includes(t))])]
  return { want, add: want.filter(t => !h.includes(t)), drop: h.filter(t => !want.includes(t)) }
}
