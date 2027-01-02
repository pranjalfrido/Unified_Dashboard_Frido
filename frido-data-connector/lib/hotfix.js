// NAVAI_HOTFIX_LISTS=1: the 2 Jan 2027 list hotfix (follow-up hijack, channel-wise lane, WhatsApp big tables, loss-list polish). Off = unchanged.
export const hotfixOn = (env = process.env) => env.NAVAI_HOTFIX_LISTS === '1';
