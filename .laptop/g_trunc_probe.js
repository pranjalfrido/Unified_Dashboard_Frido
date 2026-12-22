() => {
  const res = []
  const trunc = e => e.scrollWidth > e.clientWidth + 1 && /ellipsis/.test(getComputedStyle(e).textOverflow)
  const seen = new Set()
  for (const t of document.querySelectorAll('table')) {
    const rows = [...t.querySelectorAll('tbody tr')].slice(0, 12); if (!rows.length) continue
    const ncol = Math.max(...rows.map(r => r.cells.length)); let tr = 0, spare = 0, nm = ''
    for (let c = 0; c < ncol; c++) {
      let tcount = 0, minSlack = 1e9, w = 0
      for (const r of rows) { const td = r.cells[c]; if (!td) continue; const el = [td, ...td.querySelectorAll('*')].find(trunc); if (el) { tcount++; nm = nm || td.textContent.trim().slice(0, 30) } }
      if (tcount) tr += tcount
    }
    if (!tr) continue
    // spare: other columns whose content is much narrower than the cell
    for (let c = 0; c < ncol; c++) { const sl = rows.map(r => r.cells[c]).filter(Boolean).map(td => { const w = td.clientWidth - (parseFloat(getComputedStyle(td).paddingLeft) + parseFloat(getComputedStyle(td).paddingRight)); const r = document.createRange(); r.selectNodeContents(td); return w - r.getBoundingClientRect().width }); spare += Math.max(0, Math.min(...sl) - 12) }
    const cls = String(t.className).split(' ')[0] + '<' + String(t.parentElement.className).split(' ')[0]
    res.push({ table: cls, truncatedCells: tr, spareInOtherCols: Math.round(spare), sample: nm })
  }
  return res
}
