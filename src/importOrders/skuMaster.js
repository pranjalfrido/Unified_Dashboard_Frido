// SKU master on screen: the master list (loaded once per page visit) and the badge colours.
import { useEffect, useState } from "react";
import { skuMasterList } from "./api.js";
import { buildMaster } from "./skuCheck.js";

let cache = null;
export function loadSkuMaster({ fresh = false } = {}) {
  if (!cache || fresh) {
    cache = skuMasterList()
      .then((r) => buildMaster(r?.available === false ? null : r?.skus || []))
      .catch(() => { cache = null; return buildMaster(null); });
  }
  return cache;
}

// null while loading, then { available, map, list }
export function useSkuMaster() {
  const [m, setM] = useState(null);
  useEffect(() => {
    let live = true;
    loadSkuMaster().then((x) => live && setM(x));
    return () => { live = false; };
  }, []);
  return m;
}

const TONE = {
  found: { bg: "#F0FDF4", fg: "#166534", bd: "#BBF7D0", text: "Found in SKU master" },
  missing: { bg: "#FEF2F2", fg: "#991B1B", bd: "#FCA5A5", text: "Not in SKU master" },
  inactive: { bg: "#FFFBEB", fg: "#92400E", bd: "#FDE68A", text: "Inactive in SKU master" },
  blank: { bg: "#FFFBEB", fg: "#92400E", bd: "#FDE68A", text: "SKU not assigned" },
  unknown: { bg: "#F9FAFB", fg: "#6B7280", bd: "#E5E7EB", text: "SKU check not available" },
};
export const skuTone = (status) => TONE[status] ?? TONE.unknown;
