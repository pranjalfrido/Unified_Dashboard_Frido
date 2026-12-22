// Pieces of the new layout's page header for Logistics › Cost analytics (placed by DesktopHeaderV2's slots in App.jsx).
export function CostInvoicesText({ invoicesTo, asOf }) {
  if (!invoicesTo) return null
  const d = asOf ? new Date(asOf) : null
  const calc = d && !isNaN(d) ? ` · calculated ${d.getDate()} ${d.toLocaleString('en-GB', { month: 'short' })}, ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase()}` : ''
  return <>Invoices to {invoicesTo}{calc}</>
}
// Right half of the month control: what every change arrow on the page compares with.
export function CostVsPrev({ prev }) {
  if (!prev) return null
  return <div className="r" title="The comparison every change arrow on this page uses">vs <b>{prev}</b></div>
}
