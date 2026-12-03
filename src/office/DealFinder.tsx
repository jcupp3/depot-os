// Deal finder screen: other people's listings next to the shop's own market prices. Reads only.
import { useMemo, useState, type ReactNode } from 'react';
import { dealSummary, findDeals, type DealRow } from '../ledger';
import { sampleListings } from '../ledger';
import type { LedgerState } from '../ledger';
import { Money, Pill, fmtTime, money, now } from '../ui';
import { Seg } from './kit';
import { SealedDeals } from './SealedDeals';

const TONE = { deal: 'good', fair: 'info', over: 'bad', unknown: 'warn' } as const;
const LABEL = { deal: 'Deal', fair: 'Fair', over: 'Over market', unknown: 'No market price' } as const;

export function DealFinder({ s, start = 'singles' }: { s: LedgerState; start?: 'singles' | 'sealed' }) {
  const [kind, setKind] = useState<'singles' | 'sealed'>(start);
  const pick = (
    <Seg
      value={kind}
      onChange={setKind}
      options={[
        ['singles', 'Singles and slabs'],
        ['sealed', 'Sealed sports'],
      ]}
    />
  );
  if (kind === 'sealed')
    return (
      <>
        {pick}
        <SealedDeals s={s} />
      </>
    );
  return <SinglesDeals s={s} pick={pick} />;
}

function SinglesDeals({ s, pick }: { s: LedgerState; pick: ReactNode }) {
  const [pct, setPct] = useState<'10' | '20' | '30'>('20');
  const at = now();
  const listings = useMemo(() => sampleListings(s, at), [s]);
  const rows = findDeals(s, listings, at, Number(pct) / 100);
  const sum = dealSummary(rows);
  return (
    <>
      {pick}
      <section className="panel stack" style={{ gap: 8 }}>
        <div className="spread">
          <h2>Deal finder</h2>
          <Pill tone="warn">Sample listings</Pill>
        </div>
        <p className="small muted">
          Listings held up against the shop's own market prices, shipping included. {sum.deals} under market, {sum.forBuyers} that someone on the slab list asked for.
          Nothing is bid on or bought from here. Staff open the listing themselves.
        </p>
        <div className="row" style={{ gap: 8, alignItems: 'center' }}>
          <span className="small">Counts as a deal at</span>
          <Seg
            value={pct}
            onChange={setPct}
            options={[
              ['10', '10% under'],
              ['20', '20% under'],
              ['30', '30% under'],
            ]}
          />
        </div>
      </section>
      <section className="panel flush">
        <div className="list">
          {rows.map((r) => (
            <DealLine key={r.listing.id} r={r} />
          ))}
        </div>
      </section>
      <p className="small muted">Market prices come only from comps the shop saved for that card at that grade. BGS and CGC slabs show no number until staff save comps for them.</p>
    </>
  );
}

function DealLine({ r }: { r: DealRow }) {
  const l = r.listing;
  return (
    <div className="list-row deal-row">
      <span className="grow stack" style={{ gap: 4 }}>
        <b>{l.title}</b>
        <span className="small muted">
          {l.kind === 'auction' ? 'Auction' : 'Buy it now'} {money(l.priceCents)} + {money(l.shippingCents)} shipping · read {fmtTime(l.fetchedAt)}
          {l.endsAt ? ` · ends ${fmtTime(l.endsAt)}` : ''}
        </span>
        <span className="small">{r.why}</span>
        {r.buyers.length > 0 && (
          <span className="small" style={{ color: 'var(--gold-ink)', fontWeight: 600 }}>
            On the slab list: {r.buyers.map((b) => `${b.name}${b.maxCents ? ` (up to ${money(b.maxCents)})` : ''}`).join(', ')}
          </span>
        )}
        {r.onHand > 0 && <span className="small muted">You have {r.onHand} of this card on hand.</span>}
        {r.flags.length > 0 && (
          <span className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
            {r.flags.map((f) => (
              <Pill key={f} tone={f === 'Sample listing' ? undefined : 'warn'}>
                {f}
              </Pill>
            ))}
          </span>
        )}
      </span>
      <span className="stack" style={{ gap: 4, alignItems: 'flex-end' }}>
        <Pill tone={TONE[r.verdict]}>{LABEL[r.verdict]}</Pill>
        <Money c={r.landedCents} strong />
        {r.marketCents !== undefined && <span className="small muted">market {money(r.marketCents)}</span>}
        {r.gapPct !== undefined && <span className={`small ${r.gapPct > 0 ? 'good-text' : 'bad-text'}`}>{Math.round(r.gapPct * 100)}% {r.gapPct >= 0 ? 'under' : 'over'}</span>}
      </span>
    </div>
  );
}
