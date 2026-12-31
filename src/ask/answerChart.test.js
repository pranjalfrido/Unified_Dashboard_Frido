// @vitest-environment jsdom
// Trend chart under a NavAI answer (connector NAVAI_CHARTS=1): kept by sendMessage, drawn by AnswerChart on desktop and phone,
// nothing at all when the answer has no chart.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import AnswerChart from './AnswerChart.jsx'
import { fmtValue, validChart } from './answerChartUtil.js'
import { sendMessage } from './mockData.js'

afterEach(() => vi.unstubAllGlobals())
const CHART = { type: 'line', title: 'Daily', x: ['26 Dec', '27 Dec', '28 Dec', '29 Dec'], series: [{ name: 'Gross revenue', unit: '₹', values: [12000000, 11000000, 13000000, 14000000] }] }

describe('AnswerChart', () => {
  it('draws a titled chart for a valid line chart', () => {
    const m = renderToStaticMarkup(h(AnswerChart, { chart: CHART }))
    expect(m).toContain('data-testid="nx-chart"')
    expect(m).toContain('Daily')
  })
  it('draws nothing without a valid chart (switch off / older connector)', () => {
    expect(renderToStaticMarkup(h(AnswerChart, { chart: null }))).toBe('')
    expect(renderToStaticMarkup(h(AnswerChart, { chart: { ...CHART, series: [{ name: 'x', values: [1, 2] }] } }))).toBe('')
    expect(validChart({ ...CHART, type: 'bar' })).toBe(false)
  })
  it('formats ₹ in Indian units, % and x', () => {
    expect(fmtValue(12000000, '₹')).toBe('₹1.20 Cr')
    expect(fmtValue(-250000, '₹')).toBe('−₹2.50 L')
    expect(fmtValue(12.5, '%')).toBe('12.5%')
    expect(fmtValue(2.345, 'x')).toBe('2.35x')
  })
})

describe('sendMessage keeps the chart', () => {
  const reply = data => vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, headers: { get: () => 'application/json' }, json: async () => data })))
  it('chart from the connector is kept on the message', async () => {
    reply({ text: 'Revenue', chart: CHART })
    expect((await sendMessage([{ role: 'user', text: 'daily revenue' }], 't')).chart).toEqual(CHART)
  })
  it('no chart → null', async () => {
    reply({ text: 'Revenue' })
    expect((await sendMessage([{ role: 'user', text: 'x' }], 't')).chart).toBeNull()
  })
  it('desktop and phone threads render it', () => {
    expect(readFileSync('src/ask/ChatThread.jsx', 'utf8')).toMatch(/<AnswerChart chart=\{msg\.chart\} \/>/)
    expect(readFileSync('src/ask/PulseMobile.jsx', 'utf8')).toMatch(/<AnswerChart chart=\{msg\.chart\} className="pm-chart" \/>/)
  })
})
