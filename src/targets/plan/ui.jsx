const CSS = `
.tp-c{--g900:#123d29;--g800:#1f5a3d;--g700:#2f7a55;--g500:#5e9a78;--g200:#cfe3d6;--g100:#e8f2ec;--g50:#f4f9f6;--ink:#1d2520;--ink2:#4b5650;--ink3:#7c8781;--line:#e6ebe8;--red:#c0392b;--redbg:#fbe9e7;--amb:#b7791f;--ambbg:#fdf3e1;color:var(--ink);font-size:13px;font-variant-numeric:tabular-nums}
.tp-c *{box-sizing:border-box}
.tp-card{background:#fff;border-radius:18px;border:1px solid #e3e9e5;padding:var(--card-pad,20px 22px);min-width:0;box-shadow:0 1px 2px rgba(15,42,29,.03),0 8px 24px rgba(15,42,29,.04)}
.tp-card.cp{padding:14px}
.tp-h{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:10px}.tp-h h3{margin:0;font-size:15.5px;font-weight:700;letter-spacing:-.01em}
.tp-muted{color:var(--ink3);font-size:11.5px}.tp-link{color:var(--g800);font-weight:600;font-size:12px;background:none;border:0;padding:0;cursor:pointer;font-family:inherit}.tp-link:hover{text-decoration:underline}
.tp-neg{color:var(--red)}.tp-pos{color:var(--g700)}
.tp-chip{display:inline-block;border-radius:5px;padding:1px 7px;font-size:11px;font-weight:650;white-space:nowrap}
.tp-bad{background:var(--redbg);color:var(--red)}.tp-ok{background:var(--g100);color:var(--g700)}.tp-warn{background:var(--ambbg);color:var(--amb)}
.tp-svg{display:block;width:100%;height:auto}.tp-ax{font-size:10.5px;fill:#8a958f}.tp-ax2{font-size:10.5px;fill:#4b5650}.tp-lb{fill:#1d2520;font-weight:600;font-size:11.5px}.tp-bv{font-size:11.5px;font-weight:700}
.tp-callout{background:var(--g50);border-radius:10px;padding:10px 12px;font-size:12.5px;color:var(--ink2);margin-top:8px;line-height:1.45}
.tp-cr{display:grid;grid-template-columns:150px 1fr 52px 84px;align-items:center;gap:10px;padding:9px 0;border-top:1px solid var(--line)}.tp-cr:first-child{border-top:0}
.tp-cn{font-weight:600;font-size:12.8px}.tp-cg{text-align:right;font-weight:650;font-size:12.5px}
.tp-track{position:relative;height:10px;background:#edf1ef;border-radius:6px}.tp-fill{position:absolute;left:0;top:0;bottom:0;border-radius:6px}.tp-hund{position:absolute;top:-4px;bottom:-4px;width:2px;background:var(--ink)}
.tp-c.sm .tp-cr{grid-template-columns:96px 1fr 70px;gap:8px}.tp-c.sm .tp-cp,.tp-c.sm .tp-cn .tp-muted{display:none}
.tp-lv{background:#fff;border:1px solid #e3e9e5;border-radius:18px;box-shadow:0 1px 2px rgba(15,42,29,.03),0 8px 24px rgba(15,42,29,.04);padding:var(--card-pad,16px 18px);display:flex;flex-direction:column;gap:6px;min-width:0}
.tp-lvh{display:flex;justify-content:space-between;align-items:center}.tp-lvv{font-size:clamp(20px,1.6vw,24px);font-weight:700;letter-spacing:-.02em;color:var(--g700)}
.tp-own{font-size:10.5px;background:var(--g100);color:var(--g800);border-radius:4px;padding:2px 6px;font-weight:700}
.tp-lvt{font-weight:650;font-size:13.5px}.tp-lvd{font-size:12px;color:var(--ink2);line-height:1.45;flex:1}
.tp-btn{align-self:flex-start;border:1px solid var(--line);border-radius:7px;padding:5px 10px;font-size:11.5px;background:#fff;color:var(--g800);font-weight:600;margin-top:4px;cursor:pointer;font-family:inherit}.tp-btn:hover,.tp-btn:focus-visible{background:var(--g50);border-color:var(--g200)}
.tp-tip{position:relative;display:inline-flex}.tp-tipb{width:16px;height:16px;border-radius:50%;border:1px solid var(--line);background:#fff;color:var(--ink3);font-size:10px;font-weight:700;cursor:help;padding:0;line-height:1;font-family:inherit}
.tp-tipt{display:none;position:absolute;right:0;top:22px;z-index:20;width:260px;background:var(--ink);color:#fff;font-size:11.5px;line-height:1.45;padding:9px 11px;border-radius:8px;font-weight:400;box-shadow:0 6px 18px rgba(0,0,0,.2)}
.tp-tip:hover .tp-tipt,.tp-tip:focus-within .tp-tipt{display:block}
.tp-pr{display:grid;grid-template-columns:1fr auto;gap:10px;padding:10px 0;border-top:1px solid var(--line);align-items:center}.tp-pr:first-of-type{border-top:0}
.tp-pn{font-weight:600;font-size:12.8px}.tp-mini{position:relative;height:6px;background:#edf1ef;border-radius:4px;margin-top:6px;width:88%}
.tp-mini i{position:absolute;left:0;top:0;bottom:0;background:var(--g500);border-radius:4px}.tp-mini b{position:absolute;top:-3px;bottom:-3px;width:2px;background:var(--ink)}
.tp-pr .tp-neg{font-weight:700;font-size:13px;margin-bottom:3px;text-align:right}
.tp-sr{display:grid;grid-template-columns:100px 1fr 104px;gap:10px;align-items:center;padding:7px 0}.tp-sn{font-weight:600;font-size:12.5px}.tp-sl{text-align:right;font-size:11.5px;font-weight:650}
.tp-nfs{font-size:11.5px;color:var(--ink3);background:#f6f7f6;border:1px dashed #d5dcd8;border-radius:8px;padding:7px 10px;margin-top:6px}.tp-nfs b{color:var(--ink2)}
.tp-year{display:flex;align-items:flex-end;gap:7px;height:170px;padding-top:6px}
.tp-ym{flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:3px;background:none;border:0;padding:0;cursor:pointer;font-family:inherit}
.tp-ym span{font-size:10px;color:var(--ink3)}.tp-ym em{font-style:normal;font-size:10.5px;color:var(--ink3)}
.tp-yb{width:100%;background:#e3eae6;border-radius:4px 4px 0 0;position:relative}.tp-ym.cur .tp-yb{outline:2px solid var(--g800);outline-offset:1px}.tp-ym.cur em{color:var(--g800);font-weight:700}
.tp-yp{position:absolute;left:0;right:0;bottom:0;background:repeating-linear-gradient(135deg,#8fbca2 0 4px,#b9d6c4 4px 8px);border-radius:4px 4px 0 0}
.tp-ya{position:absolute;left:0;right:0;bottom:0;background:var(--g800);border-radius:4px 4px 0 0}
.tp-ys{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:12px 0 8px;padding-top:10px;border-top:1px solid var(--line)}.tp-ys em,.tp-kp em{display:block;font-style:normal;font-size:11px;color:var(--ink3);margin-bottom:2px}.tp-ys b{font-size:15px}
.tp-hero{display:grid;grid-template-columns:400px 1fr;gap:26px;align-items:center}
.tp-status{display:inline-block;font-size:11px;font-weight:700;letter-spacing:.3px;padding:3px 9px;border-radius:20px}
.tp-hbig{font-size:clamp(34px,2.6vw,44px);font-weight:700;letter-spacing:-.03em;line-height:1.05;margin:10px 0 2px}.tp-hbig span{font-size:16px;font-weight:500;color:var(--ink3);letter-spacing:0}
.tp-c.sm .tp-hbig{font-size:28px;margin-top:8px}.tp-c.sm .tp-hbig span{font-size:13px}
.tp-hsub{font-size:13.5px;color:var(--ink2);margin-bottom:16px}
.tp-kpis{display:grid;grid-template-columns:1fr 1fr;gap:12px 18px;padding-top:14px;border-top:1px solid var(--line)}
.tp-kp em{display:block;font-style:normal;font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#76807b;margin-bottom:2px}.tp-kp b{font-size:clamp(20px,1.6vw,24px);font-weight:700;letter-spacing:-.02em}.tp-kp span{display:block;font-size:11.5px;color:var(--ink3)}.tp-kp span.tp-neg{color:var(--red)}
.tp-c.sm .tp-kp b{font-size:20px}
.tp-legend{margin-top:16px;font-size:11.5px;color:var(--ink2);display:flex;align-items:center;gap:6px;flex-wrap:wrap}.tp-legend i{display:inline-block;width:18px;height:0;border-top:2.5px solid;margin-left:8px}.tp-legend i:first-child{margin-left:0}
.tp-eq>.tp-c{display:flex;flex-direction:column;min-width:0}.tp-eq>.tp-c>.tp-card{flex:1}
.tp-eq>.tp-eqcol{display:flex;flex-direction:column;gap:16px;min-width:0}.tp-eqcol>.tp-c:first-child{flex:1;display:flex;flex-direction:column}.tp-eqcol>.tp-c>.tp-card{flex:1}
.tp-ml{margin-top:10px;border-top:1px solid var(--line)}.tp-mr{display:grid;grid-template-columns:1fr 64px 104px 40px;gap:8px;align-items:center;height:25px;font-size:12px;border-bottom:1px solid #f0f3f1}.tp-mr:last-child{border-bottom:0}.tp-mr>span:not(:first-child){text-align:right;white-space:nowrap}.tp-mr.h{height:24px;font-size:10.5px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#76807b}.tp-mr.cur{font-weight:700;background:var(--g50)}.tp-mr .k{font-size:10.5px;color:#76807b;font-weight:500}
.tp-skel{background:linear-gradient(90deg,#edf1ef,#f6f8f7,#edf1ef);border-radius:10px}
`
export function PlanStyles() { return <style data-tp>{CSS}</style> }
export const Tip = ({ text }) => <span className="tp-tip"><button type="button" className="tp-tipb" aria-label={`How this is worked out: ${text}`}>i</button><span role="tooltip" className="tp-tipt">{text}</span></span>
export const Wrap = ({ compact, children, style, className = '' }) => <div className={`tp-c ${compact ? 'sm' : ''} ${className}`} style={style}><PlanStyles />{children}</div>
