// One look for every action card, desktop and phone. Same family as the existing insight cards (.iv-ins / .xg-ins): white card, 4 px severity edge.
export const ACTION_CSS = `
.ac-list{display:flex;flex-direction:column;gap:10px;margin:0 0 16px}
.ac-head{display:flex;align-items:baseline;gap:10px;margin:0 0 2px}.ac-head h2,.ac-head h3{margin:0;font-size:15px;font-weight:700;color:#18221d}.ac-head span{font-size:12px;color:#76807b}
.ac{--e:#b7791f;position:relative;background:#fff;border:1px solid #e3e9e5;border-left:4px solid var(--e);border-radius:12px;padding:8px 14px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 14px;align-items:center;min-width:0;font-size:13px;line-height:1.45;color:#18221d}
.ac.bad{--e:#c0392b}.ac.warn{--e:#b7791f}.ac.good{--e:#1f8a4c}.ac.data{--e:#9aa39e;background:#f6f8f7}
.ac-p{font-weight:700;font-size:13px;min-width:0}
.ac-w{grid-column:1;font-size:12px;color:#76807b;min-width:0}
.ac-a{grid-column:1;color:#2b3631;min-width:0}.ac-a b{font-weight:700}
.ac-m{grid-column:1;display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center;margin-top:2px}
.ac-own{font-size:11px;font-weight:700;border-radius:999px;padding:1px 8px;background:#e6f0ea;color:#1f5a3d}
.ac.data .ac-own{background:#e5e9e7;color:#5b6660}
.ac-imp{font-size:11.5px;font-weight:700;color:#c0392b}.ac.good .ac-imp{color:#1f8a4c}
.ac-tag{font-size:10.5px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#76807b}
.ac-btn{grid-column:2;grid-row:1 / span 4;align-self:center;font:inherit;font-size:12.5px;font-weight:600;color:#1f5a3d;background:#fff;border:1px solid #cfe0d6;border-radius:9px;padding:6px 12px;cursor:pointer;white-space:nowrap}
.ac-btn:hover{background:#eef6f1}.ac-btn:focus-visible,.ac-more:focus-visible,.ac-ph:focus-visible{outline:2px solid #1f5a3d;outline-offset:2px}
.ac-more{align-self:flex-start;font:inherit;font-size:12.5px;font-weight:600;color:#1f5a3d;background:#e6f0ea;border:0;border-radius:999px;padding:4px 12px;cursor:pointer}
.ac-from{font-size:11px;color:#76807b}
/* phone: Problem + Action + Button; tap the card for Why / Owner / ₹ */
.ac.ph{display:block;padding:12px 14px;border-radius:14px}
.ac.ph .ac-ph{display:block;width:100%;text-align:left;background:none;border:0;padding:0;font:inherit;color:inherit;cursor:pointer}
.ac.ph .ac-p{font-size:14px}.ac.ph .ac-a{font-size:13.5px;margin-top:2px}
.ac.ph .ac-m{display:flex;margin-top:6px}
.ac.ph .ac-rest{margin-top:8px;padding-top:8px;border-top:1px solid #eef1ef;display:flex;flex-direction:column;gap:4px}
.ac.ph .ac-btn{display:block;width:100%;margin-top:8px;min-height:40px;text-align:center;font-size:13.5px}
.ac.ph .ac-chev{float:right;color:#76807b;font-size:12px;margin-left:8px}
`
