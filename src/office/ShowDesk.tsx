// Show Desk: a read-only look before a Whatnot show. Changes happen on the show itself.
import { useState } from 'react';
import { showDesk, STALE_HOURS, type Release } from '../ledger/showDesk';
import { sampleReleases } from '../ledger/showDeskSample';
import type { LedgerState } from '../ledger/types';
import { Pill, fmtDate, fmtTime, money } from '../ui';

export function ShowDesk({ s, releases = sampleReleases() }: { s: LedgerState; releases?: Release[] }) {
  const planned = Object.values(s.shows)
    .filter((x) => x.status === 'planned')
    .sort((a, b) => a.date.localeCompare(b.date));
  const [pick, setPick] = useState(planned[0]?.id ?? '');
  const id = planned.some((x) => x.id === pick) ? pick : planned[0]?.id;
  if (!id)
    return (
      <section className="panel">
        <h2>Show Desk</h2>
        <p className="muted">No show planned. Plan one and the desk shows what's held for it, what's still on the shelf and whether preorders should wait.</p>
      </section>
    );
  const d = showDesk(s, id, releases);
  return (
    <section className="panel stack" style={{ gap: 10 }}>
      <div className="spread">
        <h2>Show Desk: {d.show.name}</h2>
        {planned.length > 1 ? (
          <select aria-label="Show" value={id} onChange={(e) => setPick(e.target.value)}>
            {planned.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}, {fmtDate(x.date)}
              </option>
            ))}
          </select>
        ) : (
          <Pill tone="info">{fmtDate(d.show.date)}</Pill>
        )}
      </div>
      <p className="small muted">Read only. {d.heldUnits} units held for this show. To change holds, use the show below.</p>
      {d.rows.length === 0 ? (
        <p className="muted">Nothing held for this show yet.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Item</th>
                <th>Held for show</th>
                <th>On the shelf</th>
                <th>Held elsewhere</th>
                <th>Market</th>
              </tr>
            </thead>
            <tbody>
              {d.rows.map((r) => (
                <tr key={r.productId}>
                  <td>
                    {r.name}
                    <span className="small muted" style={{ display: 'block' }}>
                      Shelf price {money(r.price)}
                    </span>
                    {r.notes.map((n) => (
                      <span key={n} className="small" style={{ display: 'block', color: 'var(--warn, inherit)' }}>
                        {n}
                      </span>
                    ))}
                  </td>
                  <td>{r.heldHere}</td>
                  <td>{r.available}</td>
                  <td>{r.heldElsewhere}</td>
                  <td>
                    {r.pulse.marketCents !== undefined ? (
                      <>
                        {money(r.pulse.marketCents)}
                        <span className="small muted" style={{ display: 'block' }}>
                          {r.pulse.source}, {r.pulse.sales} sales{r.pulse.stale ? ' · old' : ''}
                        </span>
                      </>
                    ) : (
                      <span className="small muted">No market price on file</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h3 className="small">Release news and preorders</h3>
      {d.empty ? (
        <p className="small muted">No release news loaded. Preorders stay closed until the shop has its own stock.</p>
      ) : (
        <div className="list">
          {d.signals.map((x) => (
            <div className="list-row small" key={x.title}>
              <span className="grow">
                <b>{x.title}</b>
                <span className="muted" style={{ display: 'block' }}>
                  {fmtDate(x.date)} · read {fmtTime(x.fetchedAt)}
                  {x.depotStock ? ' · Depot allocation' : ''} · {x.why}
                </span>
              </span>
              {x.stale ? <Pill tone="warn">Old</Pill> : null}
              {x.holdPreorders ? <Pill tone="bad">Hold preorders</Pill> : <Pill tone="good">Preorders OK</Pill>}
            </div>
          ))}
        </div>
      )}
      <p className="small muted">
        Sample release news for the demo. {d.staleSignals ? `${d.staleSignals} reading is older than ${STALE_HOURS} hours. ` : ''}Market prices come only from comps the shop has on file; sealed boxes with none say so.
      </p>
    </section>
  );
}
