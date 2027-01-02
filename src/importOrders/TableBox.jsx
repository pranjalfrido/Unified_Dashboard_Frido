// Box for the list tables. No inner scrollbars: the page scrolls and the header row sticks to the
// top of it. If the table still can't fit the width (narrow window), the box scrolls sideways
// instead of cutting columns off; only then does the header stop sticking.
// th() in ui.js reads --io-stick for its sticky top.
import { useEffect, useRef, useState } from "react";
import { tableBox } from "./ui.js";

export default function TableBox({ children }) {
  const ref = useRef(null);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const box = ref.current;
    if (!box || typeof ResizeObserver === "undefined") return undefined;
    const check = () => {
      const t = box.querySelector("table");
      setWide(!!t && t.scrollWidth > box.clientWidth + 1);
      // The header sticks inside the page's scroll area, below its top padding, so rows showed
      // through that gap. Pull it up by the padding so it sits on the very top edge.
      let el = box.parentElement;
      while (el && el !== document.body && !/(auto|scroll)/.test(getComputedStyle(el).overflowY)) el = el.parentElement;
      const pad = el && el !== document.body ? parseFloat(getComputedStyle(el).paddingTop) || 0 : 0;
      box.style.setProperty("--io-stick", `-${pad}px`);
    };
    const ro = new ResizeObserver(check);
    ro.observe(box);
    const t = box.querySelector("table");
    if (t) ro.observe(t);
    check();
    return () => ro.disconnect();
  }, []);
  return <div ref={ref} style={{ ...tableBox, overflowX: wide ? "auto" : "clip" }}>{children}</div>;
}
