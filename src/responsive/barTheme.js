import { C } from '../utils.js'
import { BAR_ONE, SERIES } from '../shell/seriesPalette.js'
const M = C.m
// N1: theme greens (shell/seriesPalette.js). One series = BAR_ONE; stacked series take the 5-shade ramp in stack order;
// a status colour (red / amber) a caller passes on purpose is kept.
const PHONE_GREENS = new Set([M.green, M.g2, M.g3, M.g4, '#1f5a3d', '#5f8f75', '#9cc4ad', '#d5dbd7', '#eeebe4', '#2f7a55', '#5e9a78', '#8fb8a0', '#c4dccd'])
// 2 or 3 stacked series skip the neighbouring shades (#1f5a3d next to #2f7a55 cannot be told apart on a phone)
const SPREAD = { 2: [0, 2], 3: [0, 2, 3] }
export function barColors(series) {
  const out = {}
  series.forEach((s, i) => { out[s.key] = !s.color || PHONE_GREENS.has(s.color) ? (series.length === 1 ? BAR_ONE : SERIES[(SPREAD[series.length] || [])[i] ?? i % SERIES.length]) : s.color })
  return out
}
