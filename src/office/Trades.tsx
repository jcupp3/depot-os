// Trade-in requests sent from the website: who's coming in, with what, and a rough offer from prices on file.
import { useState } from 'react';
import { setTradeStatus, openTrades, tradeTotals } from '../ledger';
import { tradeToLot } from '../ledger';
import { gradeLabel } from '../ledger';
import type { LedgerState } from '../ledger';
import { Pill, ViewProps, fmtTime, money, now } from '../ui';
import type { BuyPrefill } from './Singles';

const previewRows = 40;

export function TradeRequests({ s, run, onPrice, onLot }: ViewProps & { onPrice: (p: BuyPrefill) => void; onLot: (lotId: string) => void }) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const list = openTrades(s);
  const done = Object.values(s.trades)
    .filter((t) => t.status === 'bought' || t.status === 'declined')
    .sort((a, b) => (b.closedAt ?? b.at).localeCompare(a.closedAt ?? a.at))
    .slice(0, 5);
  if (list.length === 0 && done.length === 0) {
    return (
      <section className="panel">
        <div className="empty">
          <b>No trade-in requests yet.</b>
          <span>When a customer lists cards on the website's Sell to us page, it shows up here before they walk in.</span>
        </div>
      </section>
    );
  }
  return (
    <section className="stack" style={{ gap: 10 }}>
      {list.map((t) => {
        const tot = tradeTotals(t, s.buyRates);
        const who = t.customerId ? s.customers[t.customerId] : undefined;
        const showAll = expanded[t.id] === true;
        const cards = showAll ? t.cards : t.cards.slice(0, previewRows);
        return (
          <article className="panel stack" key={t.id} style={{ gap: 8, minWidth: 0, overflowWrap: 'anywhere' }}>
            <div className="spread">
              <b>
                <span className="num">{t.number}</span> · {who?.name ?? t.name}
              </b>
              {t.status === 'new' ? <Pill tone="warn">New</Pill> : <Pill>Seen</Pill>}
            </div>
            <span className="small muted">
              Sent {fmtTime(t.at)}
              {who?.member ? ' · lounge member' : ''}
              {t.contact ? ' · contact on file' : ''}
              {t.file ? ` · from spreadsheet ${t.file}` : ''}
            </span>
            {t.cards.length > previewRows && (
              <div className="spread">
                <span className="small muted">{cards.length} of {t.cards.length} rows</span>
                <button
                  className="btn"
                  style={{ minHeight: 44 }}
                  aria-expanded={showAll}
                  aria-controls={`trade-lines-${t.id}`}
                  onClick={() => setExpanded(current => ({ ...current, [t.id]: !current[t.id] }))}
                >
                  {showAll ? 'Show fewer' : 'Show all'}
                </button>
              </div>
            )}
            <div className="list" id={`trade-lines-${t.id}`}>
              {cards.map((c, i) => (
                <div className="list-row" key={i}>
                  <span className="grow">
                    <span style={{ display: 'block' }}>
                      {c.qty > 1 ? `${c.qty} × ` : ''}
                      {c.card.name} {c.card.number}
                    </span>
                    <span className="small muted">
                      {c.card.game} · {c.card.set || 'set not given'} · {gradeLabel(c.card) || 'Raw'}
                    </span>
                    <span className="small" style={{ display: 'block' }}>
                      {c.estimate ? `Per card · ${money(c.estimate.cashCents)} cash or ${money(c.estimate.creditCents)} credit` : 'Needs a price'}
                    </span>
                  </span>
                  <button
                    className="btn small"
                    style={{ minHeight: 44 }}
                    aria-label={`Price it, row ${i + 1}, ${c.card.name} ${c.card.number}`.trimEnd()}
                    onClick={() => onPrice({ card: c.card, customerId: t.customerId, marketCents: c.estimate?.marketCents })}
                  >
                    Price it
                  </button>
                </div>
              ))}
              {(t.bulk ?? []).map((b) => (
                <div className="list-row" key={b.tierId}>
                  <span className="grow">
                    About {b.count.toLocaleString()} bulk
                    <span className="small muted" style={{ display: 'block' }}>
                      {s.buyRates.tiers[b.tierId] ? `${s.buyRates.tiers[b.tierId].game}: ${s.buyRates.tiers[b.tierId].label}` : 'Tier no longer offered'} · the customer's count
                    </span>
                  </span>
                </div>
              ))}
            </div>
            <div className="spread">
              <span className="small">
                {tot.cashCents > 0 ? `Rough total for ${tot.priced} of ${tot.total} cards${tot.bulkCards ? ` plus bulk` : ''}: ${money(tot.cashCents)} cash or ${money(tot.creditCents)} credit` : 'Nothing on this list has a price on file yet'}
              </span>
              <span className="row" style={{ gap: 6 }}>
                <button
                  className="btn small primary"
                  onClick={() => {
                    let id = '';
                    if (
                      run((x: LedgerState) => {
                        const r = tradeToLot(x, t.id, now());
                        id = r.lotId;
                        return r.state;
                      }, t.lotId ? undefined : `${t.number} is on the counter as a buy`)
                    )
                      onLot(id);
                  }}
                >
                  {t.lotId ? 'Open the buy' : 'Start the buy'}
                </button>
                {t.status === 'new' && (
                  <button className="btn small" onClick={() => run((x: LedgerState) => setTradeStatus(x, t.id, 'seen', now()), 'Marked seen')}>
                    Mark seen
                  </button>
                )}
                <button className="btn small" onClick={() => run((x: LedgerState) => setTradeStatus(x, t.id, 'bought', now()), `${t.number} closed as bought`)}>
                  Bought
                </button>
                <button className="btn small danger" onClick={() => run((x: LedgerState) => setTradeStatus(x, t.id, 'declined', now()), `${t.number} closed as passed`)}>
                  Passed
                </button>
              </span>
            </div>
          </article>
        );
      })}
      {done.length > 0 && (
        <section className="panel">
          <h3>Closed</h3>
          {done.map((t) => (
            <div className="spread small" key={t.id}>
              <span>
                <span className="num">{t.number}</span> · {t.name}
              </span>
              <Pill tone={t.status === 'bought' ? 'good' : undefined}>{t.status === 'bought' ? 'Bought' : 'Passed'}</Pill>
            </div>
          ))}
        </section>
      )}
    </section>
  );
}
