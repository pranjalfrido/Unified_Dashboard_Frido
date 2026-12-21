import { useEffect, useState } from 'react';

// While NavAI works: the status lines streamed by the connector (NavAI Phase 2, P2.9). The current step in strong text with
// the dots, finished steps with a tick and their seconds; after 10 s the running time is shown. Without any status line
// (old connector, streaming off) it is the three dots as before. Used on desktop (ChatThread) and phone (PulseMobile).
export default function ThinkingSteps({ steps = [], startedAt }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const secs = startedAt ? Math.max(0, Math.round((now - startedAt) / 1000)) : 0;
  const dots = <div className="af-thinking"><span /><span /><span /></div>;
  if (!steps.length) return dots;
  const current = [...steps].reverse().find(s => s.state !== 'done');
  return (
    <div className="af-steps" aria-live="polite">
      {steps.filter(s => s.state === 'done').map(s => (
        <div key={s.id} className="af-step af-step-done">
          <span className="af-step-tick" aria-hidden="true">✓</span>
          <span>{s.text}</span>
          {s.ms >= 1000 && <span className="af-step-ms">{(s.ms / 1000).toFixed(1)} s</span>}
        </div>
      ))}
      <div className="af-step af-step-now">
        {dots}
        <strong>{current ? current.text : 'Working'}</strong>
        {secs >= 10 && <span className="af-step-ms">still working · {secs} s</span>}
      </div>
    </div>
  );
}
