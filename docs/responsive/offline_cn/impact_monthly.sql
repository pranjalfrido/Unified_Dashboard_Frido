-- Step 3 (read-only): Offline gross / credit notes / net by month, app filters (buildQuery: _EX orders out).
-- Offline net today = Sales ex-GST minus Credit Note ex-GST (api/bq.js offlineTotals + chMap override).
SELECT lbl,
  CASE WHEN SubChannel LIKE 'Offline_B2B%' THEN 'B2B' WHEN SubChannel LIKE 'Stockist%' THEN 'Stockist' ELSE 'Other' END AS grp,
  SUM(IF(Order_Status='Sales', SellingPrice_Inc_GST, 0)) AS gross_inc,
  SUM(IF(Order_Status='Sales', SellingPrice_Exc_GST, 0)) AS gross_exc,
  SUM(IF(Order_Status='Credit Note', SellingPrice_Inc_GST, 0)) AS cn_inc,
  SUM(IF(Order_Status='Credit Note', SellingPrice_Exc_GST, 0)) AS cn_exc,
  COUNTIF(Order_Status='Credit Note') AS cn_lines,
  COUNT(DISTINCT IF(Order_Status='Credit Note', OrderId, NULL)) AS cn_docs,
  SUM(IF(COALESCE(Order_Status,'') NOT IN ('Sales','Credit Note'), SellingPrice_Exc_GST, 0)) AS other_status_exc,
  SUM(IF(Order_Status='Credit Note' AND SellingPrice_Exc_GST < 0, 1, 0)) AS neg_cn_lines
FROM `frido-429506.production.fact_all_platform_sales_report`,
  UNNEST([FORMAT_DATE('%Y-%m', OrderDate), IF(OrderDate BETWEEN '2026-11-16' AND '2026-11-30', 'Nov16-30', NULL)]) AS lbl
WHERE Channel = 'offline_sales' AND OrderDate BETWEEN '2026-06-01' AND '2026-12-15'
  AND NOT (OrderId LIKE '%_EX%') AND lbl IS NOT NULL
GROUP BY lbl, grp ORDER BY lbl, grp
