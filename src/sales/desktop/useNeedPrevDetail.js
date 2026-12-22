import { useEffect, useRef } from 'react'

// Below-the-fold cards (movers, what sold, where) need the previous period's region / tier / SKU rows (the big
// `sales_detail` response). Attach the returned ref to the card's root: when the card is within ~400 px of the
// screen it tells the Sales page to load that data (once). Without IntersectionObserver it asks straight away.
export function useNeedPrevDetail(prevState) {
  const ref = useRef(null)
  const need = prevState?.needDetail
  useEffect(() => {
    if (!need) return
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') { need(); return }
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { need(); io.disconnect() } }, { rootMargin: '400px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [need])
  return ref
}
