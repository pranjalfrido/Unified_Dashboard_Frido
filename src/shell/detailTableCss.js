// Shared look of every detail / matrix / day-by-day table on the desktop layout (Round 4, item 1).
// Plain: dark-grey right-aligned numbers, subtle row lines, bold Total row and Total column, sticky header + sticky name column with
// SOLID backgrounds (nothing shows through or peeks below). No heat colouring: the only colour is a small soft red/amber pill for a
// value past a limit (<span class="dpill bad|warn">).
// Use:  <div className="dtx"><table>…</table></div>  and inject DETAIL_TABLE_CSS once per card (<style>{DETAIL_TABLE_CSS}</style>).
//   first column  = <th>/<td> first-child (sticky left, fits its longest name up to 260 px, then truncates; put title="full name" on it)
//   total column  = class "tot" on th/td     total row = <tr class="sum"> (last row of tbody, sticky bottom)
//   child rows    = <tr class="sub">         numbers = plain text; pills = .dpill.warn / .dpill.bad
export const DETAIL_TABLE_CSS = `
.dtx{max-height:480px;overflow:auto;scrollbar-width:thin;scrollbar-gutter:stable;background:#fff;position:relative}
.dtx table{border-collapse:separate;border-spacing:0;width:100%;table-layout:auto;font-variant-numeric:tabular-nums}
.dtx th,.dtx td{font-family:var(--font,inherit);text-align:right;white-space:nowrap;padding:9px 12px;border-bottom:1px solid #eef1ef;color:#2b3430;background:#fff}
.dtx th{position:sticky;top:0;z-index:3;font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#76807b;border-bottom:1px solid #d6e3db;padding:9px 12px}
.dtx td{font-size:12.5px;font-weight:400}
.dtx th:first-child,.dtx td:first-child{text-align:left;position:sticky;left:0;z-index:2;max-width:260px;overflow:hidden;text-overflow:ellipsis;box-shadow:3px 0 4px -2px rgba(24,34,29,.16)}
.dtx th:first-child{z-index:5}
.dtx td:first-child{font-weight:600;color:#18221d}
.dtx .sub td:first-child{font-weight:500;padding-left:30px}
.dtx .sub td{color:#4a5550}
.dtx th.tot,.dtx td.tot{font-weight:700;color:#18221d;border-left:1px solid #e6ebe8}
.dtx tbody tr:hover td{background:#f8faf9}
.dtx tr.sum td{position:sticky;bottom:0;z-index:3;font-weight:700;color:#18221d;background:#f3f6f4;border-top:1px solid #d6e3db;border-bottom:0}
.dtx tr.sum td:first-child{z-index:5;left:0}
.dtx tr.sum:hover td{background:#f3f6f4}
.dtx .dpill{display:inline-block;font-size:11.5px;font-weight:700;border-radius:999px;padding:1px 8px;line-height:18px}
.dtx .dpill.warn{background:#fbf0d9;color:#9a6a12}.dtx .dpill.bad{background:#fbe5e2;color:#c0392b}
.dtx .mut{color:#9aa39e}
`
