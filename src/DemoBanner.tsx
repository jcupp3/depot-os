import { useState } from 'react';

export const DEMO_NOTICE_KEY = 'depot-demo-notice-dismissed-v1';

function wasDismissed() {
  try { return globalThis.localStorage?.getItem(DEMO_NOTICE_KEY) === '1'; }
  catch { return false; }
}

/** This preference never changes shop data, permissions or payment mode. */
export function DemoBanner() {
  const [dismissed, setDismissed] = useState(wasDismissed);
  if (dismissed) return null;
  const dismiss = () => {
    try { globalThis.localStorage?.setItem(DEMO_NOTICE_KEY, '1'); }
    catch { /* The notice can still be dismissed for this visit. */ }
    setDismissed(true);
  };
  return <aside className="demo-banner" aria-label="Demo notice">
    <div className="wrap demo-notice-content">
      <span>Demo with sample data. Nothing is charged.</span>
      <button className="demo-notice-dismiss" onClick={dismiss} aria-label="Dismiss demo notice">Dismiss</button>
    </div>
  </aside>;
}
