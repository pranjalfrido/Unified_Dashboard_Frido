// Box for the list tables. No inner scrollbars: the page scrolls and the header row sticks to the
// top of it. If the table still can't fit the width (narrow window), the box scrolls sideways
// instead of cutting columns off; only then does the header stop sticking.
import { useEffect, useRef, useState } from "react";
import { tableBox } from "./ui.js";

export default function TableBox({ children }) {
  const ref = useRef(null);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const box = ref.current;
    if (!box || typeof ResizeObserver === "undefined") return undefined;
    const check = () => { const t = box.querySelector("table"); setWide(!!t && t.scrollWidth > box.clientWidth + 1); };
    const ro = new ResizeObserver(check);
    ro.observe(box);
    const t = box.querySelector("table");
    if (t) ro.observe(t);
    check();
    return () => ro.disconnect();
  }, []);
  return <div ref={ref} style={{ ...tableBox, overflowX: wide ? "auto" : "clip" }}>{children}</div>;
}
