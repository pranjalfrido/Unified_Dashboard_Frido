import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { authFetch } from '../authFetch.js'

// Product Cost → Review & sign-off (2026-12-06), shared by the laptop and phone views. Reviewers only (admins and the
// 'pnl:product-cost:review' key): the summary says so with d.review.canReview. Every action needs a reason; after it the
// summary, the queue and the open drill-down load again, so the numbers on screen are always the adjusted ones.
const API = import.meta.env.VITE_API_URL || ''
const post = body => authFetch(`${API}/api/product-cost`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  .then(r => r.json().then(j => (r.ok ? j : Promise.reject(new Error(j.error || `HTTP ${r.status}`)))))

export function usePcReview({ source, d, reload }) {
  const can = !!d?.review?.canReview && !d.review.error
  const base = useMemo(() => (d ? { source, startMonth: d.startMonth, endMonth: d.endMonth } : null), [d, source])
  const month = d?.review?.month || d?.endMonth || null
  const [open, setOpen] = useState(false) // review list visible (laptop drawer / phone full-screen list)
  const [want, setWant] = useState(false) // a SKU's review block asked for the queue (opened from the table)
  const ensure = useCallback(() => setWant(true), [])
  const [q, setQ] = useState({ key: null, data: null, error: null })
  const [busy, setBusy] = useState(false)
  const [ver, setVer] = useState(0) // bumps after every action: the drill-down's request key includes it
  const qKey = base && can ? `${source}|${base.startMonth}|${base.endMonth}|${month}|${ver}|${d?.loadedAt || ''}` : null
  const live = useRef(true)
  useEffect(() => () => { live.current = false }, [])

  // The queue loads when the list (or a SKU's review block) is opened, and again after an action.
  useEffect(() => {
    if (!(open || want) || !qKey || q.key === qKey) return
    let ok = true
    post({ ...base, action: 'review', month }).then(r => ok && setQ({ key: qKey, data: r, error: null }), e => ok && setQ({ key: qKey, data: null, error: e.message }))
    return () => { ok = false }
  }, [open, want, qKey]) // eslint-disable-line react-hooks/exhaustive-deps -- qKey covers base and month

  const act = useCallback(async body => {
    if (!base) return null
    setBusy(true)
    try {
      const r = await post({ ...base, month, ...body })
      if (live.current) { setVer(v => v + 1); reload?.() }
      return r
    } finally { if (live.current) setBusy(false) }
  }, [base, month, reload])

  const api = useMemo(() => ({
    approve: (skus, note) => act({ action: 'approve', skus, note }),
    unapprove: skus => act({ action: 'approve', skus, undo: true }),
    exclude: (line, reason) => act({ action: 'adjust', kind: 'exclude_line', ledger: line.ledger, lineKey: line.lk, sku: line.sku, lineInfo: { date: line.date, voucher: line.voucher, name: line.name, vendor: line.vendor, qty: line.qty, value: line.value }, reason }),
    override: ({ skuKind, sku, rate, fromMonth, toMonth, reason }) => act({ action: 'adjust', kind: 'override_rate', skuKind, sku, rate, fromMonth, toMonth: toMonth || null, reason }),
    undo: (id, reason) => act({ action: 'unadjust', id, reason }),
    signoff: note => act({ action: 'signoff', note }),
    reopen: reason => act({ action: 'reopen', reason }),
  }), [act])

  const data = q.key === qKey ? q.data : null
  const items = data?.queue || []
  const itemOf = k => items.find(x => x.k === k) || null
  // "Approve & next": the next open item after k in the list order (open items first).
  // "Approve & next": the next item at the same level (to review → also flagged), then any open one.
  const nextOpen = k => { const i = items.findIndex(x => x.k === k), cur = items[i]; const ok = x => x.status === 'open' && x.k !== k && x.tier === (cur?.tier || 'check'); return items.slice(i + 1).find(ok) || items.find(ok) || items.find(x => x.status === 'open' && x.k !== k) || null }
  return { can, isAdmin: !!d?.review?.isAdmin, summary: d?.review || null, month, open, setOpen, data, loading: (open || want) && !!qKey && !data && !q.error, error: q.key === qKey ? q.error : null,
    items, itemOf, nextOpen, busy, ver, ensure, retry: () => setVer(v => v + 1), ...api }
}

// Plain one-line text for an adjustment (log, trail).
export function adjText(a) {
  if (a.kind === 'exclude_line') {
    const i = a.line_info || {}
    return `Excluded ${a.ledger} line: ${[i.date, i.voucher, i.name].filter(Boolean).join(' · ')}${i.qty ? ` · ${Number(i.qty).toLocaleString('en-IN')} × ₹${(Number(i.value) / Number(i.qty)).toFixed(2)}` : ''}`
  }
  return `${a.sku_kind === 'packaging' ? 'Packaging' : 'Product'} rate ₹${Number(a.rate).toFixed(2)} from ${a.from_month}${a.to_month ? ` to ${a.to_month}` : ' until a new purchase is uploaded'}`
}
