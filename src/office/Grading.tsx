// Grading desk: what's worth sending, building and sending a submission, entering grades, and what each slab really cost.
import { useState } from 'react';
import { stockOf } from '../ledger/ledger';
import { GRADING_FEE_CENTS, gradeLabel, gradingUpside } from '../ledger/singles';
import {
  GRADING_TIERS,
  addCardToSubmission,
  cardCost,
  createSubmission,
  gradingReport,
  lateSubmissions,
  markSubmissionSent,
  recordGrades,
  removeCardFromSubmission,
  slabLines,
  type GradeResult,
} from '../ledger/grading';
import type { Grader, LedgerState, Submission } from '../ledger/types';
import { Art, Money, Pill, ViewProps, fmtDate, money, now } from '../ui';

const GRADERS: Grader[] = ['PSA', 'BGS', 'CGC', 'SGC'];
const GRADES = ['10', '9.5', '9', '8.5', '8', '7', '6', '5', '4', '3', '2', '1'];
const dollars = (v: string) => {
  const n = Number(v.replace(/[$,\s]/g, ''));
  return Number.isFinite(n) && v.trim() !== '' ? Math.round(n * 100) : NaN;
};

function rawInStock(s: LedgerState) {
  return Object.values(s.products)
    .filter((p) => p.kind === 'raw' && p.active && stockOf(s, p.id).available > 0)
    .sort((a, b) => (gradingUpside(s, b.id) ?? -1e9) - (gradingUpside(s, a.id) ?? -1e9));
}

export function Grading({ s, run, onOpen }: ViewProps & { onOpen: (pid: string) => void }) {
  const r = gradingReport(s);
  const subs = Object.values(s.grading).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const building = subs.filter((x) => x.status === 'building');
  const late = new Set(lateSubmissions(s, now().slice(0, 10)).map((x) => x.id));
  const raws = rawInStock(s);
  const target = building[0];

  return (
    <>
      <div className="kpis">
        <div className="kpi">
          <span className="muted small">At the grader</span>
          <span className="v">{r.atGrader}</span>
          <span className="small muted">{money(r.atGraderCostCents)} in cards and fees</span>
        </div>
        <div className="kpi">
          <span className="muted small">Graded so far</span>
          <span className="v">{r.graded}</span>
          <span className="small muted">{r.graded ? `${r.tenRatePct}% came back 10` : 'none back yet'}</span>
        </div>
        <div className="kpi">
          <span className="muted small">Average slab cost</span>
          <span className="v">{money(r.avgSlabCostCents)}</span>
          <span className="small muted">card, fee and shipping</span>
        </div>
        <div className="kpi">
          <span className="muted small">Slab profit</span>
          <span className="v" style={{ color: 'var(--good)' }}>{money(r.keptCents)}</span>
          <span className="small muted">
            on {r.sold} sold, {money(r.expectedMarginCents)} more expected
          </span>
        </div>
      </div>

      <NewSubmission s={s} run={run} />

      {subs.length === 0 && (
        <section className="panel">
          <p className="muted">No grading submissions yet. Start one above, then add raw cards from the list below.</p>
        </section>
      )}
      {subs.map((x) => (
        <SubmissionCardView key={`${x.id}-${x.status}-${x.cards.length}`} s={s} run={run} x={x} late={late.has(x.id)} onOpen={onOpen} />
      ))}

      <section className="panel">
        <h2>Raw cards on the shelf</h2>
        <p className="small muted">
          Best grading upside first: what a PSA 10 sells for over the raw card, after {money(GRADING_FEE_CENTS)} grading. Not every card comes back a 10, so treat it as the best case.
        </p>
        {raws.length === 0 && <p className="muted">No raw cards on the shelf.</p>}
        <div className="list">
          {raws.map((p) => {
            const up = gradingUpside(s, p.id);
            return (
              <div className="list-row" key={p.id}>
                <button className="thumb" onClick={() => onOpen(p.id)} aria-label={`Open ${p.name}`}>
                  <Art p={p} size={40} />
                </button>
                <span className="grow">
                  {p.card ? `${p.card.name} ${p.card.number} · ${p.card.set}` : p.name}
                  <span className="small muted" style={{ display: 'block' }}>
                    {gradeLabel(p.card)} · {stockOf(s, p.id).available} on the shelf
                  </span>
                </span>
                {up !== undefined && (
                  <span className="num small" style={{ color: up > 5000 ? 'var(--good)' : undefined, fontWeight: 700 }}>
                    {up > 0 ? '+' : ''}
                    {money(up)}
                  </span>
                )}
                <button
                  className="btn small"
                  disabled={!target}
                  title={target ? undefined : 'Start a submission first'}
                  onClick={() => run((st) => addCardToSubmission(st, target!.id, p.id, now()), `Added to ${target!.number}`)}
                >
                  {target ? `Add to ${target.number}` : 'Add'}
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}

function NewSubmission({ s, run }: ViewProps) {
  const [grader, setGrader] = useState<Grader>('PSA');
  const tiers = GRADING_TIERS.filter((t) => t.grader === grader);
  const [tier, setTier] = useState(tiers[1]?.name ?? tiers[0].name);
  const t = tiers.find((x) => x.name === tier) ?? tiers[0];
  const [fee, setFee] = useState('');
  const feeCents = fee.trim() ? dollars(fee) : t.feeCents ?? NaN;
  return (
    <section className="panel stack" style={{ gap: 10 }}>
      <h2>Start a submission</h2>
      <div className="fields">
        <label className="field">
          Grader
          <select
            value={grader}
            onChange={(e) => {
              const g = e.target.value as Grader;
              setGrader(g);
              const first = GRADING_TIERS.filter((x) => x.grader === g);
              setTier((first[1] ?? first[0]).name);
              setFee('');
            }}
          >
            {GRADERS.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Service level
          <select
            value={t.name}
            onChange={(e) => {
              setTier(e.target.value);
              setFee('');
            }}
          >
            {tiers.map((x) => (
              <option key={x.name} value={x.name}>
                {x.name}
                {x.feeCents ? ` · ${money(x.feeCents)}` : ''}
                {x.days ? ` · ${x.days} business days` : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Fee per card
          <input value={fee} onChange={(e) => setFee(e.target.value)} placeholder={t.feeCents ? (t.feeCents / 100).toFixed(2) : 'Enter fee'} inputMode="decimal" autoComplete="off" />
        </label>
      </div>
      <div className="row" style={{ gap: 8 }}>
        <span className="small muted grow">
          {t.note ? `${t.note}. ` : ''}
          {grader === 'PSA' ? 'PSA prices as listed from Feb 10, 2026.' : 'Enter the fee from your account.'}
        </span>
        <button
          className="btn primary"
          disabled={!Number.isFinite(feeCents) || feeCents <= 0}
          onClick={() => run((st) => createSubmission(st, { grader, tier: t.name, feePerCardCents: feeCents, at: now() }).state, 'Submission started')}
        >
          Start submission
        </button>
      </div>
      {Object.keys(s.grading).length > 0 && <span className="small muted">New cards go into the newest submission that hasn't been sent.</span>}
    </section>
  );
}

function SubmissionCardView({ s, run, x, late, onOpen }: ViewProps & { x: Submission; late: boolean; onOpen: (pid: string) => void }) {
  const [ship, setShip] = useState('');
  const [ins, setIns] = useState('');
  const [back, setBack] = useState('');
  const [results, setResults] = useState<GradeResult[]>(() => x.cards.map(() => ({ grade: '10' })));
  const rows = x.cards.map((c, i) => ({ c, i, p: s.products[c.productId], cost: cardCost(x, c) }));
  const lines = x.status === 'returned' ? slabLines(s).filter((l) => l.submission === x.number) : [];
  const tone = x.status === 'returned' ? 'good' : x.status === 'sent' ? (late ? 'bad' : 'info') : 'warn';
  const statusText = x.status === 'returned' ? `Back ${fmtDate(x.returnedAt!)}` : x.status === 'sent' ? (late ? 'Past due' : 'At the grader') : 'Being built';
  const setRes = (i: number, v: Partial<GradeResult>) => setResults((r) => r.map((y, j) => (j === i ? { ...y, ...v } : y)));

  return (
    <section className="panel stack" style={{ gap: 10 }}>
      <div className="spread">
        <h2>
          {x.number} · {x.grader} {x.tier}
        </h2>
        <Pill tone={tone}>{statusText}</Pill>
      </div>
      <p className="small muted">
        {x.cards.length} {x.cards.length === 1 ? 'card' : 'cards'} at {money(x.feePerCardCents)} each
        {x.sentAt ? ` · sent ${fmtDate(x.sentAt)}` : ''}
        {x.expectedBy && x.status === 'sent' ? ` · due by ${fmtDate(x.expectedBy)}` : ''}
        {x.status === 'sent' && !x.expectedBy ? ' · this service level has no published turnaround' : ''}
      </p>

      {x.status !== 'returned' && (
        <div className="list">
          {rows.length === 0 && <p className="muted">No cards yet. Add raw cards from the shelf list below.</p>}
          {rows.map(({ c, i, p, cost }) => (
            <div className="list-row" key={`${c.productId}-${i}`}>
              <button className="thumb" onClick={() => onOpen(p.id)} aria-label={`Open ${p.name}`}>
                <Art p={p} size={40} />
              </button>
              <span className="grow">
                {p.card ? `${p.card.name} ${p.card.number}` : p.name}
                <span className="small muted" style={{ display: 'block' }}>
                  card {money(cost.rawCents)} + fee {money(cost.feeCents)}
                  {cost.shippingCents ? ` + shipping ${money(cost.shippingCents)}` : ''}
                </span>
              </span>
              {x.status === 'building' && (
                <button className="btn small" onClick={() => run((st) => removeCardFromSubmission(st, x.id, i, now()), 'Back on the shelf')}>
                  Put back
                </button>
              )}
              {x.status === 'sent' && (
                <span className="row" style={{ gap: 6 }}>
                  <select aria-label="Grade" value={results[i]?.grade ?? ''} onChange={(e) => setRes(i, { grade: e.target.value || undefined })}>
                    {GRADES.map((g) => (
                      <option key={g} value={g}>
                        {x.grader} {g}
                      </option>
                    ))}
                    <option value="">No grade</option>
                  </select>
                  <input aria-label="Cert number" placeholder="Cert #" value={results[i]?.cert ?? ''} onChange={(e) => setRes(i, { cert: e.target.value })} style={{ width: 110 }} autoComplete="off" />
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {x.status === 'building' && x.cards.length > 0 && (
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <label className="field">
            Shipping to {x.grader}
            <input value={ship} onChange={(e) => setShip(e.target.value)} placeholder="0.00" inputMode="decimal" style={{ width: 110 }} />
          </label>
          <label className="field">
            Insurance
            <input value={ins} onChange={(e) => setIns(e.target.value)} placeholder="0.00" inputMode="decimal" style={{ width: 110 }} />
          </label>
          <span className="grow" />
          <button
            className="btn primary"
            onClick={() =>
              run((st) => markSubmissionSent(st, x.id, { at: now(), shippingCents: ship.trim() ? dollars(ship) : 0, insuranceCents: ins.trim() ? dollars(ins) : 0 }), `${x.number} marked sent`)
            }
          >
            Mark sent
          </button>
        </div>
      )}

      {x.status === 'sent' && (
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <label className="field">
            Return shipping
            <input value={back} onChange={(e) => setBack(e.target.value)} placeholder="0.00" inputMode="decimal" style={{ width: 110 }} />
          </label>
          <span className="small muted grow">Each graded card becomes its own slab at its true cost. A card with no grade goes back on the shelf.</span>
          <button className="btn primary" onClick={() => run((st) => recordGrades(st, x.id, { at: now(), shipBackCents: back.trim() ? dollars(back) : 0, results }), `${x.number} is back`)}>
            Enter grades
          </button>
        </div>
      )}

      {x.status === 'returned' && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Slab</th>
                <th className="num">True cost</th>
                <th className="num">Market</th>
                <th className="num">Profit</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={i}>
                  <td>
                    {l.slabProductId ? (
                      <button className="link-btn" onClick={() => onOpen(l.slabProductId!)}>
                        {l.name}
                      </button>
                    ) : (
                      `${l.name}: no grade`
                    )}
                    {l.cert ? <span className="small muted"> · cert {l.cert}</span> : null}
                  </td>
                  <td className="num">
                    <Money c={l.costCents} />
                  </td>
                  <td className="num">{l.marketCents !== undefined ? <Money c={l.marketCents} /> : <span className="muted">none on file</span>}</td>
                  <td className="num">
                    {l.keptCents !== undefined ? (
                      <span style={{ color: l.keptCents >= 0 ? 'var(--good)' : 'var(--bad)' }}>
                        <Money c={l.keptCents} /> sold
                      </span>
                    ) : l.expectedMarginCents !== undefined ? (
                      <span className="muted">
                        <Money c={l.expectedMarginCents} /> expected
                      </span>
                    ) : !l.slabProductId ? (
                      <span style={{ color: 'var(--bad)' }}>
                        <Money c={-l.costCents} /> fee and shipping
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
