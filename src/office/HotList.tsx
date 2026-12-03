// Hot list on Singles: cards moving in price, raw cards worth grading, and what customers asked for.
import { hotList } from '../ledger';
import type { LedgerState } from '../ledger';
import { Pill, money, now } from '../ui';

const pct = (n: number) => `${n > 0 ? '+' : '-'}${Math.abs(Math.round(n * 100))}%`;

export function HotListPanel({ s, onOpen, onAsks }: { s: LedgerState; onOpen: (pid: string) => void; onAsks: () => void }) {
  const h = hotList(s, now());
  if (!h.rising.length && !h.falling.length && !h.grading.length && !h.asks.length) return null;
  return (
    <section className="panel stack" style={{ gap: 8 }} aria-label="Hot list">
      <div className="spread">
        <h2>Hot list</h2>
        <span className="small muted">{`Prices: ${h.sources.join(', ') || 'none on file yet'}`}</span>
      </div>
      <div className="grid">
        <div>
          <h3>Moving up</h3>
          {h.rising.length === 0 && <p className="small muted">Nothing up 10% or more in the last two weeks.</p>}
          <div className="list">
            {h.rising.map((m) => (
              <button className="list-row tap" style={{ paddingInline: 0 }} key={m.productId} onClick={() => onOpen(m.productId)}>
                <span className="grow">
                  <span style={{ display: 'block' }}>{m.name}</span>
                  <span className="small muted">
                    {m.grade} · {money(m.earlierCents)} to {money(m.recentCents)}
                    {m.asked ? ` · ${m.asked} asking` : ''}
                  </span>
                </span>
                <Pill tone="good">{pct(m.pct)}</Pill>
              </button>
            ))}
          </div>
          {h.falling.length > 0 && <p className="small muted">{`Cooling: ${h.falling.map((m) => `${m.name} ${m.grade} ${pct(m.pct)}`).join(', ')}. Hold off buying these at old prices.`}</p>}
        </div>
        <div>
          <h3>Worth grading</h3>
          {h.grading.length === 0 && <p className="small muted">No raw card in stock clears a PSA 10 by $75 after the fee.</p>}
          <div className="list">
            {h.grading.map((g) => (
              <button className="list-row tap" style={{ paddingInline: 0 }} key={g.productId} onClick={() => onOpen(g.productId)}>
                <span className="grow">
                  <span style={{ display: 'block' }}>{g.name}</span>
                  <span className="small muted">
                    Raw {money(g.rawCents)} · PSA 10 {money(g.psa10Cents)} · fee {money(g.feeCents)}
                  </span>
                </span>
                <Pill tone="gold">+{money(g.upsideCents)}</Pill>
              </button>
            ))}
          </div>
          {h.grading.length > 0 && <p className="small muted">If it comes back a 10. Check centering and corners before it goes in a submission.</p>}
        </div>
        <div>
          <h3>Customers asking</h3>
          {h.asks.length === 0 && <p className="small muted">No open asks. Add them under Slab buyers or a want list.</p>}
          <div className="list">
            {h.asks.map((a) => (
              <button className="list-row tap" style={{ paddingInline: 0 }} key={a.key} onClick={() => (a.inStock[0] ? onOpen(a.inStock[0]) : onAsks())}>
                <span className="grow">
                  <span style={{ display: 'block' }}>{a.card}</span>
                  <span className="small muted">
                    {a.people} {a.people === 1 ? 'person' : 'people'}
                    {a.maxCents ? ` · up to ${money(a.maxCents)}` : ''}
                  </span>
                </span>
                {a.inStock.length ? <Pill tone="good">In stock</Pill> : <Pill>Find one</Pill>}
              </button>
            ))}
          </div>
        </div>
      </div>
      <p className="small muted">Built from sold prices on file and the shop's own lists. Cards the shop has never stocked need a paid price feed to show here.</p>
    </section>
  );
}
