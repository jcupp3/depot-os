// After a Whatnot show: load Whatnot's order export and every order comes in at once, from the show's held stock.
// The preview lists cancelled orders left out, orders already in Depot, and any row it can't read.
import { useState } from 'react';
import { guarded, importWhatnot, previewWhatnot, type LedgerState, type WhatnotPreview } from '../ledger';
import { money, type Run } from '../ui';

export function WhatnotImportBox({ s, run, showId }: { s: LedgerState; run: Run; showId: string }) {
  const [p, setP] = useState<WhatnotPreview | null>(null);
  const [err, setErr] = useState('');
  const t = p?.totals;
  return (
    <details className="stack" style={{ gap: 6 }}>
      <summary className="small">After the show: load Whatnot’s order export instead</summary>
      <p className="small muted">In Whatnot’s seller hub, export this show’s orders as CSV. Each order comes off the held stock once, even if the file is loaded twice.</p>
      <label className="btn" style={{ alignSelf: 'start' }}>
        Load Whatnot orders
        <input
          type="file"
          accept=".csv,text/csv"
          hidden
          aria-label="Whatnot orders file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            setErr('');
            f.text().then(
              (text) => {
                try {
                  setP(previewWhatnot(s, showId, text, f.name));
                } catch (x) {
                  setErr(x instanceof Error ? x.message : String(x));
                }
              },
              (x: unknown) => setErr(x instanceof Error ? x.message : String(x)),
            );
          }}
        />
      </label>
      {err && <p className="small" style={{ color: 'var(--bad)' }}>{err}</p>}
      {p && t && (
        <div className="stack" style={{ gap: 4 }}>
          <p className="small">
            <strong>{p.fileName}</strong>: {t.orders} order{t.orders === 1 ? '' : 's'}, {t.units} unit{t.units === 1 ? '' : 's'}, {money(t.salesCents)} sold, about {money(t.payoutCents)} paid out after
            Whatnot’s fees and labels
          </p>
          {p.repeats.length > 0 && <p className="small muted">{p.repeats.length} already in Depot, left alone.</p>}
          {p.skipped.length > 0 && <p className="small muted">Left out: {p.skipped.map((x) => x.reason).slice(0, 3).join('; ')}{p.skipped.length > 3 ? '; …' : ''}</p>}
          {p.warnings.map((w) => (
            <p key={w} className="small" style={{ color: 'var(--warn)' }}>
              {w}
            </p>
          ))}
          {p.problems.length > 0 && (
            <ul className="small" style={{ margin: 0, color: 'var(--bad)' }}>
              {p.problems.slice(0, 10).map((x) => (
                <li key={`${x.row}-${x.reason}`}>
                  Row {x.row}: {x.reason}
                </li>
              ))}
              {p.problems.length > 10 && <li>and {p.problems.length - 10} more</li>}
            </ul>
          )}
          <div className="row" style={{ gap: 8 }}>
            <button
              className="btn primary"
              disabled={p.problems.length > 0 || t.orders === 0}
              onClick={() => {
                const prev = p;
                if (run(guarded('close_day', (x) => importWhatnot(x, prev).state), `${t.orders} Whatnot order${t.orders === 1 ? '' : 's'} imported`)) setP(null);
              }}
            >
              Import {t.orders} order{t.orders === 1 ? '' : 's'}
            </button>
            <button className="btn" onClick={() => setP(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </details>
  );
}
