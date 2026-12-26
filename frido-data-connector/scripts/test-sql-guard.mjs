// Offline tests for lib/sqlGuard.js (items 13 and 23).
import assert from 'node:assert/strict';
import { sqlGuard, MAX_SQL } from '../lib/sqlGuard.js';
const chan = "WITH fx AS (SELECT f.Channel, f.OrderDate AS d, f.SellingPrice_Inc_GST AS rev, f.Order_Status AS st FROM t f) SELECT Channel, SUM(CASE WHEN st IN ('RTO','Return') THEN rev END) FROM fx GROUP BY Channel";
assert.ok(sqlGuard(chan, { question: 'D2C returns breakdown last month' }), 'channel-level returns SQL is refused');
assert.equal(sqlGuard("SELECT masterskucode, SUM(CASE WHEN Order_Status='RTO' THEN 1 END) FROM t GROUP BY masterskucode", { question: 'which SKUs have the most returns' }), null, 'SKU-level returns SQL runs');
assert.equal(sqlGuard(chan, { question: 'net revenue by channel' }), null, 'not a returns question');
assert.ok(/Not run: 3 data queries/.test(sqlGuard('SELECT 1', { question: 'x', sqlCount: MAX_SQL })), 'cap after 3 queries');
assert.equal(sqlGuard('SELECT 1', { question: 'x', sqlCount: 2 }), null);
console.log('test-sql-guard: All checks passed');
