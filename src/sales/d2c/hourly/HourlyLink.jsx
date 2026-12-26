// "Today's hourly sales" link to /sales/shopify/hourly. A real <a> (open in new tab works), routed in-app on a plain click.
// stopPropagation so it can sit inside a clickable row/card without also firing the row's own click.
import { navigateAction } from '../../../actions/actionNav.js'
import { HOURLY_PATH, HOURLY_NAV } from './hourlyModel.js'

// live: a pulsing green dot before the text (the page's CSS styles .lvd).
// bare: no icon and no inline look, so a page's own button class (e.g. Sales > D2C's pill row) styles it.
export default function HourlyLink({ children = 'Hourly today', title = "Check today's hourly D2C sales", style, className, bare = false, live = false }) {
  const onClick = e => {
    e.stopPropagation()
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
    e.preventDefault()
    navigateAction(HOURLY_NAV)
  }
  return (
    <a href={HOURLY_PATH} onClick={onClick} onKeyDown={e => e.stopPropagation()} title={title} className={className}
      style={bare ? { textDecoration: 'none', whiteSpace: 'nowrap', ...style } : { color: 'var(--acc,#1F6F5C)', fontSize: 11.5, fontWeight: 600, textDecoration: 'none', whiteSpace: 'nowrap', ...style }}>
      {live && <i className="lvd" aria-hidden="true" />}{bare ? `${children} →` : <>⏱ {children} →</>}
    </a>
  )
}
