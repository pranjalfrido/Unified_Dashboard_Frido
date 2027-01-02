// One NavAI permission (1 Jan 2027). Every NavAI feature comes with 'ask'; what data NavAI shows is decided only by the person's
// dashboard tabs and the admin role. Free SQL (run_command) is admins only, by role (lib/pageAccess.js checkRawSql). The old
// behaviour offered run_command to everyone and refused it at run time for non-admins ("Custom analysis isn't enabled for your
// account"), which cost a model turn and read as a refusal. Behind NAVAI_ONE_PERM=1 a non-admin's agent never sees run_command
// and is told to answer from the verified tools instead. Off = today's tool list exactly.
export const onePermOn = (env = process.env) => env.NAVAI_ONE_PERM === '1';
// admins (and calls with no access info: MCP / internal, which the page checks already treat as unrestricted) may run SQL
export const maySql = user => !user?.access || user.access.isAdmin === true;
export function toolsFor(tools, user, env = process.env) {
  if (!onePermOn(env) || maySql(user)) return tools;
  return tools.filter(t => t.name !== 'run_command');
}
export const NO_SQL_NOTE = `Custom SQL is for admins only, so run_command is not available in this chat. Answer from the verified tools: dashboard_api (the dashboard pages this person can open), period_compare (two periods side by side, with the why), pnl, inventory_products, find_product, oos_loss, cn_received, inventory_cost / inventory_opportunity and load_knowledge. Combine them for cross-page questions (e.g. sales from dashboard_api + stock from inventory_products). If a figure is on none of them, say which dashboard page shows it and give the closest figure you do have, labelled. Never say "custom analysis isn't enabled" or mention SQL or tools.`;
export function noSqlBlock(user, env = process.env) {
  if (!onePermOn(env) || maySql(user)) return null;
  return { type: 'text', text: NO_SQL_NOTE };
}
