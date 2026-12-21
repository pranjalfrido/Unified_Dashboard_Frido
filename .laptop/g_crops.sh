#!/bin/sh
# before (port 5250 = clean checkout of the commit before agent G) / after (port 5240)
O=C:/wt-revamp-baseline/laptop/g_crops; mkdir -p $O
shot() { # name route sel [extra]
  n=$1; r=$2; s=$3; shift 3
  node .laptop/g_shot.mjs $r $O/$n.before.png --sel "$s" --port 5250 "$@" &
  node .laptop/g_shot.mjs $r $O/$n.after.png --sel "$s" --port 5240 "$@" &
  wait
}
shot a1_pc_quick pnl/product-cost/domestic '[aria-label="Quick filter"]'
shot a1_inv_status inventory/inventory_health '[aria-label="Stock status"]'
shot a1_ads_products ads/D2C '[aria-label="Product filters"]'
shot a4_pnl_product pnl/shopify '.ptv2'
shot a6_return_byproduct sales/shopify/return_analysis 'section[aria-label="By product"]'
shot a7_geo_reverse logistics/performance_analytics '.xg-geo' --tab Reverse
shot a8_ads_months ads 'section[aria-label="Last 6 months"]'
shot a2_best_sellers sales/all '.ws:has(.lst), .ws:nth-of-type(2)'
