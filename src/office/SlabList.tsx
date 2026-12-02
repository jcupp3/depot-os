// Slab buyer list: who wants which slabs, and first look before a new slab goes on the website.
import { useState } from 'react';
import { addSlabWant, draftFirstLookAlerts, endFirstLook, removeSlabWant, slabBoard, startFirstLook } from '../ledger/slabBuyers';
import { onShift } from '../ledger/staff';
import { gradeLabel } from '../ledger/singles';
import type { Grader } from '../ledger/types';
import { Pill, ViewProps, fmtTime, money, now } from '../ui';
import { CustomerPicker } from './Customers';

const dollars = (t: string) => (t.trim() ? Math.round(Number(t.replace(/[$,\s]/g, '')) * 100) : undefined);

export function SlabList({ s, run, onOpen }: ViewProps & { onOpen: (pid: string) => void }) {
  const at = now();
  const b = slabBoard(s, at);
  const [f, setF] = useState({ cid: null as string | null, card: '', set: '', grader: '' as '' | Grader, min: '9', max: '' });
  const add = () => {
    const ok = run(
      (x) => addSlabWant(x, { customerId: f.cid ?? '', card: f.card, set: f.set, grader: f.grader || undefined, minGrade: Number(f.min), maxCents: dollars(f.max), at }).state,
      'On the slab list',
    );
    if (ok) setF({ ...f, card: '', set: '', max: '' });
  };
  return (
    <>
      <section className="panel stack" style={{ gap: 8 }}>
        <h2>New slabs with buyers waiting</h2>
        {b.slabs.length === 0 && <p className="muted">No slab in the case fits anyone on the list right now.</p>}
        <div className="list">
          {b.slabs.map(({ product: p, buyers, firstLook }) => (
            <div className="list-row" key={p.id}>
              <span className="grow">
                <b>{p.name}</b>
                <span className="small muted" style={{ display: 'block' }}>
                  {money(p.shelfPriceCents)} · {buyers.length} on the list: {buyers.map((w) => s.customers[w.customerId]?.name).join(', ')}
                </span>
              </span>
              {firstLook ? (
                <>
                  <Pill tone="gold">First look until {fmtTime(firstLook.until)}</Pill>
                  <button className="btn small" onClick={() => run((x) => draftFirstLookAlerts(x, p.id, at, onShift(x)?.name).state, 'Heads-up drafted under Customers, Messages')}>
                    Draft the heads-up
                  </button>
                  <button className="btn small" onClick={() => run((x) => endFirstLook(x, p.id, at), 'Back on the website')}>
                    Put it online now
                  </button>
                </>
              ) : (
                <button className="btn small primary" onClick={() => run((x) => startFirstLook(x, p.id, at), `First look for ${s.slabBuyers.hours} hours, off the website until then`)}>
                  Give them first look
                </button>
              )}
              <button className="btn small" onClick={() => onOpen(p.id)}>
                Open
              </button>
            </div>
          ))}
        </div>
        <p className="small muted">First look keeps the slab off the website for {s.slabBuyers.hours} hours. It can still sell at the counter. The heads-up is a draft staff approve.</p>
      </section>
      <section className="panel stack" style={{ gap: 8 }}>
        <h2>The slab list</h2>
        {b.wants.length === 0 && <p className="muted">Nobody on the list yet. Add regulars who ask about a card.</p>}
        <div className="list">
          {b.wants.map(({ want: w, name, inStock }) => (
            <div className="list-row small" key={w.id}>
              <span className="grow">
                <b>{name}</b>: {w.card}
                {w.set ? ` (${w.set})` : ''}, {w.grader ?? 'any grader'} {w.minGrade}+{w.maxCents ? `, up to ${money(w.maxCents)}` : ''}
              </span>
              {inStock.length > 0 ? <Pill tone="good">{inStock.map((p) => gradeLabel(p.card)).join(', ')} in stock</Pill> : <Pill>Waiting</Pill>}
              <button className="btn small" onClick={() => run((x) => removeSlabWant(x, w.id, at), 'Taken off the list')}>
                Remove
              </button>
            </div>
          ))}
        </div>
      </section>
      <section className="panel stack" style={{ gap: 8 }}>
        <h2>Add to the list</h2>
        <div className="fields">
          <CustomerPicker s={s} value={f.cid} onChange={(cid) => setF({ ...f, cid })} />
          <label className="field">
            Card
            <input value={f.card} onChange={(e) => setF({ ...f, card: e.target.value })} placeholder="Charizard, Skenes, Umbreon" />
          </label>
          <label className="field">
            Set (optional)
            <input value={f.set} onChange={(e) => setF({ ...f, set: e.target.value })} />
          </label>
          <label className="field">
            Grader
            <select value={f.grader} onChange={(e) => setF({ ...f, grader: e.target.value as Grader | '' })}>
              <option value="">Any</option>
              {['PSA', 'BGS', 'CGC', 'SGC'].map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Lowest grade
            <input inputMode="decimal" value={f.min} onChange={(e) => setF({ ...f, min: e.target.value })} />
          </label>
          <label className="field">
            Top price ($, optional)
            <input inputMode="decimal" value={f.max} onChange={(e) => setF({ ...f, max: e.target.value })} />
          </label>
        </div>
        <button className="btn primary" style={{ alignSelf: 'start' }} onClick={add}>
          Add to the slab list
        </button>
      </section>
    </>
  );
}
