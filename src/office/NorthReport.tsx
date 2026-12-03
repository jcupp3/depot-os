// North's settlement report against Depot's card sales, one shop day at a time. Load the report North sends,
// see each day balanced to the penny or the exact transactions that differ, and fill in card fees Depot doesn't
// know yet. The report itself isn't saved; only the fees are.
import { useState } from 'react';
import { applySettlementFees, guarded, parseNorthSettlement, reconcileDay, sampleNorthReport, shopDay, type LedgerState, type SettlementBatch } from '../ledger';
import { useSharedLedger } from '../shared';
import { Pill, money, now, type Run } from '../ui';

type Loaded = { file: string; sample: boolean; batches: SettlementBatch[]; problems: { row: number; reason: string }[] };

/** The last few shop days that had card money, newest first. */
function cardDays(s: LedgerState, max = 3): string[] {
  const days = new Set<string>();
  for (const o of Object.values(s.orders)) if (o.payment && (o.payment.processor === 'north' || o.payment.processor === 'test')) days.add(shopDay(o.payment.at));
  return [...days].sort().reverse().slice(0, max);
}

export function NorthReportPanel({ s, run }: { s: LedgerState; run: Run }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [err, setErr] = useState('');
  const read = (text: string, file: string, sample: boolean) => {
    const r = parseNorthSettlement(text);
    setLoaded({ file, sample, ...r });
  };
  const days = loaded ? [...new Set(loaded.batches.map((b) => b.businessDate))].sort().reverse() : [];
  const results = loaded && !loaded.problems.length ? days.map((d) => reconcileDay(s, d, loaded.batches)) : [];
  const missing = results.reduce((n, r) => n + r.ledger.feesMissing, 0);
  // The shop's real books never get the sample: it would put made-up fees on them.
  const live = useSharedLedger();
  const sampleDays = live ? [] : cardDays(s);

  return (
    <section className="panel stack" style={{ gap: 8 }} aria-label="North settlement">
      <div className="spread">
        <h2>North settlement</h2>
        {!loaded ? <Pill>No report loaded</Pill> : loaded.problems.length ? <Pill tone="bad">Rows to fix</Pill> : results.every((r) => r.balanced) ? <Pill tone="good">Balanced</Pill> : <Pill tone="warn">Off</Pill>}
      </div>
      <p className="small muted">Download the settlement report from North’s portal as CSV and load it here. Every card sale and refund in Depot is matched to North’s by transaction, day by day.</p>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <label className="btn">
          Load North report
          <input
            type="file"
            accept=".csv,text/csv"
            hidden
            aria-label="North settlement file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              setErr('');
              f.text().then(
                (t) => read(t, f.name, false),
                (x: unknown) => setErr(x instanceof Error ? x.message : String(x)),
              );
            }}
          />
        </label>
        {sampleDays.length > 0 && (
          <button className="btn" onClick={() => read(sampleNorthReport(s, sampleDays), 'sample report', true)}>
            Try a sample report
          </button>
        )}
      </div>
      {err && <p className="small" style={{ color: 'var(--bad)' }}>{err}</p>}
      {loaded?.sample && <p className="small muted">Sample report made from Depot’s own test sales, with sample fees. It is not from North.</p>}
      {loaded && loaded.problems.length > 0 && (
        <>
          <p className="small" style={{ color: 'var(--bad)' }}>
            {loaded.file} has {loaded.problems.length} row{loaded.problems.length === 1 ? '' : 's'} Depot can’t read. Nothing is matched until the file reads clean.
          </p>
          <ul className="small" style={{ margin: 0 }}>
            {loaded.problems.slice(0, 10).map((p) => (
              <li key={`${p.row}-${p.reason}`}>
                Row {p.row}: {p.reason}
              </li>
            ))}
          </ul>
        </>
      )}
      {results.map((r) => (
        <details key={r.businessDate} open={!r.balanced}>
          <summary className="small">
            {r.balanced ? 'Balanced' : 'Off'}: {r.summary.replace(/^\d{4}-\d{2}-\d{2}: /, `${r.businessDate}, `)}
          </summary>
          {!r.balanced && (
            <ul className="small" style={{ margin: '4px 0 0' }}>
              {r.amountMismatches.map((m) => (
                <li key={m.transactionId}>
                  {m.ref} ({m.transactionId}): Depot has {money(m.ledgerCents)}, North has {money(m.northCents)}
                </li>
              ))}
              {r.onlyInLedger.map((o) => (
                <li key={`d-${o.ref}-${o.at}`}>
                  {o.ref}: {money(o.amountCents)} in Depot, not in North’s report
                </li>
              ))}
              {r.onlyInNorth.map((t) => (
                <li key={`n-${t.transactionId}`}>
                  North {t.transactionId}: {money(t.amountCents)} in North’s report, not in Depot
                </li>
              ))}
            </ul>
          )}
        </details>
      ))}
      {missing > 0 && loaded && (
        <button
          className="btn primary"
          style={{ alignSelf: 'start' }}
          onClick={() => {
            const at = now();
            const b = loaded.batches;
            if (run(guarded('keep_books', (x) => applySettlementFees(x, b, at).state), `Card fees filled in from ${loaded.sample ? 'the sample report' : 'North'}`)) setLoaded({ ...loaded });
          }}
        >
          Fill in {missing} card fee{missing === 1 ? '' : 's'} from {loaded.sample ? 'the sample' : 'North'}
        </button>
      )}
    </section>
  );
}
