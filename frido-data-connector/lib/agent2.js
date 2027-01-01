// Agent answer lift, batch 2 (1 Jan 2027, behind NAVAI_AGENT2=1; off = today's behaviour exactly). The seven causes from the
// 00205 QA run (agent answers ~62/100): missing figures read as "not available", bare channel questions, "why?" on totals,
// COGS headline ≠ table, gross/net drift inside one chat, answer clutter, QA judge noise. Each helper here is pure and tested
// in scripts/test-agent2.mjs; server.js / lib/fastLane.js call them only when agent2On().
export const agent2On = (env = process.env) => env.NAVAI_AGENT2 === '1';
