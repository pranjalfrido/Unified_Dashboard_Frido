// Folds one status event into the step list (same id = the same step, its latest state wins).
export function addStep(steps = [], ev) {
  const i = steps.findIndex(s => s.id === ev.id);
  const step = { id: ev.id, text: ev.text, state: ev.state, ms: ev.ms };
  if (i < 0) return [...steps, step];
  const next = [...steps];
  next[i] = { ...next[i], ...step };
  return next;
}
