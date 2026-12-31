// Status / link-status pill.
import { STATUS_TONE } from "./ui.js";
export function Chip({ value }) {
  if (!value) return null;
  const t = STATUS_TONE[value] ?? { bg: "#F3F4F6", fg: "#374151" };
  return <span style={{ display: "inline-block", fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 999, background: t.bg, color: t.fg, whiteSpace: "nowrap" }}>{value}</span>;
}
