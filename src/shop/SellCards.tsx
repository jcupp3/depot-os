// Sell us your cards: list what you have, see a rough offer from prices on file, send the list so the counter is ready when you come in.
import { useRef, useState } from 'react';
import { bulkTierOffer, estimate, requestTrade, tradeTotals } from '../ledger';
import { readCardFile, type SheetCard } from '../ledger';
import { CONDITIONS } from '../ledger';
import type { CardInfo, Condition, Grader } from '../ledger';
import { Money, Pill, ViewProps, money, now, pickupLine } from '../ui';
import { collectionTemplateUrl } from './collection-template';
import './collection-upload.css';

type Upload =
  | { status: 'reading'; file: string }
  | { status: 'ready'; file: string; cards: SheetCard[]; skipped: number }
  | { status: 'error'; message: string };

const GAMES = ['Pokémon', 'Baseball', 'Football', 'Basketball', 'Hockey', 'Magic', 'Other'];
const blank = (): CardInfo => ({ game: 'Pokémon', set: '', number: '', name: '', condition: 'NM' });

export function SellCards({ s, run, shopperId }: ViewProps & { shopperId: string | null }) {
  const me = shopperId ? s.customers[shopperId] : undefined;
  const [rows, setRows] = useState<{ card: CardInfo; qty: number }[]>([{ card: blank(), qty: 1 }]);
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [sentId, setSentId] = useState<string | null>(null);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [upload, setUpload] = useState<Upload | null>(null);
  const readVersion = useRef(0);
  const sheet = upload?.status === 'ready' ? upload : null;
  const cardCount = sheet?.cards.reduce((total, row) => total + row.qty, 0) ?? 0;
  const [over, setOver] = useState(false);
  const takeFile = async (f?: File | null) => {
    if (!f) return;
    const version = ++readVersion.current;
    setUpload({ status: 'reading', file: f.name });
    try {
      const r = await readCardFile(f);
      if (readVersion.current !== version) return;
      if (r.cards.length === 0) {
        setUpload({ status: 'error', message: `No cards found in ${f.name}. Put the card name in the first column, or a column headed Card or Name.` });
        return;
      }
      setUpload({ status: 'ready', file: f.name, ...r });
    } catch (e) {
      if (readVersion.current === version) setUpload({ status: 'error', message: e instanceof Error ? e.message : 'Couldn’t read that file.' });
    }
  };
  const tiers = Object.values(s.buyRates.tiers).filter((t) => t.active && t.unit === 'per_1000');
  const bulk = tiers.map((t) => ({ tierId: t.id, count: Math.max(0, Math.round(Number(counts[t.id]) || 0)) })).filter((b) => b.count > 0);
  const bulkCash = bulk.reduce((n, b) => n + bulkTierOffer(s.buyRates.tiers[b.tierId], b.count, 'cash'), 0);
  const bulkCredit = bulk.reduce((n, b) => n + bulkTierOffer(s.buyRates.tiers[b.tierId], b.count, 'credit'), 0);
  const sent = sentId ? s.trades[sentId] : null;

  const set = (i: number, card: Partial<CardInfo>, qty?: number) =>
    setRows((r) => r.map((x, j) => (j === i ? { card: { ...x.card, ...card }, qty: qty ?? x.qty } : x)));
  const filled = [...rows.filter((r) => r.card.name.trim()), ...(sheet?.cards ?? [])];
  const ests = filled.map((r) => ({ r, e: estimate(s, r.card) }));
  const cash = ests.reduce((n, x) => n + (x.e ? x.e.cashCents * x.r.qty : 0), 0) + bulkCash;
  const credit = ests.reduce((n, x) => n + (x.e ? x.e.creditCents * x.r.qty : 0), 0) + bulkCredit;
  const who = me?.name ?? name.trim();

  const send = () => {
    if (upload?.status === 'reading') return;
    let id = '';
    const ok = run((x) => {
      const r = requestTrade(x, { name: who, contact: me ? undefined : contact, customerId: me?.id, cards: filled, bulk, file: sheet?.file, at: now() });
      id = r.tradeId;
      return r.state;
    }, 'Sent to the counter');
    if (ok) setSentId(id);
  };

  if (sent) {
    const t = tradeTotals(sent, s.buyRates);
    return (
      <main className="wrap stack shop-page">
        <section className="panel stack" style={{ gap: 10 }}>
          <Pill tone="good">Request {sent.number} sent</Pill>
          <h1 className="page-h1">Bring your cards in</h1>
          <p>
            The counter has your list of {t.total} card{t.total === 1 ? '' : 's'}{t.bulkCards ? ` and about ${t.bulkCards.toLocaleString()} bulk` : ''}. Show request <b className="num">{sent.number}</b> when you come in. {pickupLine()}.
          </p>
          {t.cashCents > 0 && (
            <p className="small muted">
              Rough offer for what we could price: {money(t.cashCents)} cash or {money(t.creditCents)} in store credit. The final offer comes after we see each card.
            </p>
          )}
          <p className="small muted">Demo only: nothing was sent to anyone.</p>
          <button
            className="btn"
            onClick={() => {
              setSentId(null);
              setRows([{ card: blank(), qty: 1 }]);
              setCounts({});
              setUpload(null);
              setOver(false);
            }}
          >
            Start another list
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="wrap stack shop-page">
      <header className="shop-hero-lite">
        <h1>Sell or trade your cards</h1>
        <p className="muted">List what you have and we'll have an offer ready when you walk in. Store credit pays more than cash.</p>
      </header>

      <div className="perks">
        <div className="perk">
          <b>Cash or credit</b>
          <span>Credit offers run higher and land on your account right away.</span>
        </div>
        <div className="perk">
          <b>Priced from real sales</b>
          <span>We check recent market prices for every card, not a guess.</span>
        </div>
        <div className="perk">
          <b>No appointment</b>
          <span>Bring the cards to the counter during open hours.</span>
        </div>
      </div>

      <section className="panel stack sheet-drop-panel" style={{ gap: 10 }}>
        <h2>Got a list? Upload it</h2>
        <p className="muted small">Choose an Excel (.xlsx) or CSV file. Only the card name is required. If you use the template, replace its two sample rows with your cards.</p>
        <a className="collection-template-link" href={collectionTemplateUrl} download="card-collection-template.csv">Download a template</a>
        <label
          className={`sheet-drop${over ? ' over' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={(e) => {
            if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) setOver(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            void takeFile(e.dataTransfer?.files?.[0]);
          }}
        >
          <input
            type="file"
            className="sr-only"
            aria-label="Upload a card list"
            accept=".xlsx,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            onChange={(e) => {
              void takeFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <b>Drop your file here</b>
          <span className="small muted">or tap to choose one</span>
        </label>
        {upload?.status === 'reading' && <p className="small collection-file-label" role="status">Reading {upload.file}…</p>}
        {upload?.status === 'error' && <p className="small collection-file-label" role="status">{upload.message} No uploaded cards are included. Choose a file again or enter cards below.</p>}
        {sheet && (
          <div className="stack" style={{ gap: 6 }}>
            <div className="spread">
              <b className="collection-file-label" role="status">
                {sheet.file} · {cardCount} card{cardCount === 1 ? '' : 's'} in {sheet.cards.length} row{sheet.cards.length === 1 ? '' : 's'}
                {sheet.skipped ? ` (${sheet.skipped} row${sheet.skipped === 1 ? '' : 's'} with no card name left out)` : ''}
              </b>
              <button className="btn small" onClick={() => setUpload(null)}>
                Remove file
              </button>
            </div>
            <div className="list">
              {sheet.cards.slice(0, 6).map((c, i) => {
                const e = estimate(s, c.card);
                return (
                  <div className="list-row" key={i}>
                    <span className="grow">
                      {c.qty > 1 ? `${c.qty} × ` : ''}
                      {c.card.name} {c.card.number}
                      <span className="small muted" style={{ display: 'block' }}>
                        {[c.card.set, c.card.grader ? `${c.card.grader} ${c.card.grade ?? ''}`.trim() : c.card.condition].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span className="small">{e ? `${money(e.cashCents * c.qty)} cash` : 'priced at the counter'}</span>
                  </div>
                );
              })}
            </div>
            {sheet.cards.length > 6 && <p className="small muted">{sheet.cards.length - 6} more row{sheet.cards.length === 7 ? '' : 's'} included in your list.</p>}
          </div>
        )}
      </section>

      <section className="stack" style={{ gap: 10 }}>
        <h2>Your cards</h2>
        {rows.map((r, i) => {
          const graded = !!r.card.grader;
          const e = r.card.name.trim() ? estimate(s, r.card) : undefined;
          return (
            <div className="panel trade-row" key={i}>
              <div className="fields">
                <label className="field">
                  Game
                  <select value={r.card.game} onChange={(ev) => set(i, { game: ev.target.value })}>
                    {GAMES.map((g) => (
                      <option key={g}>{g}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Card name
                  <input value={r.card.name} onChange={(ev) => set(i, { name: ev.target.value })} placeholder="Charizard ex" autoComplete="off" />
                </label>
                <label className="field">
                  Set
                  <input value={r.card.set} onChange={(ev) => set(i, { set: ev.target.value })} placeholder="151" autoComplete="off" />
                </label>
                <label className="field">
                  Number
                  <input value={r.card.number} onChange={(ev) => set(i, { number: ev.target.value })} placeholder="199/165" autoComplete="off" />
                </label>
                <label className="field">
                  Raw or graded
                  <select
                    value={graded ? r.card.grader : 'raw'}
                    onChange={(ev) =>
                      ev.target.value === 'raw'
                        ? set(i, { grader: undefined, grade: undefined, condition: 'NM' })
                        : set(i, { grader: ev.target.value as Grader, grade: r.card.grade ?? '10', condition: undefined })
                    }
                  >
                    <option value="raw">Raw</option>
                    <option value="PSA">PSA</option>
                    <option value="BGS">BGS</option>
                    <option value="CGC">CGC</option>
                    <option value="SGC">SGC</option>
                  </select>
                </label>
                {graded ? (
                  <label className="field">
                    Grade
                    <select value={r.card.grade} onChange={(ev) => set(i, { grade: ev.target.value })}>
                      {['10', '9.5', '9', '8', '7', '6 or lower'].map((g) => (
                        <option key={g}>{g}</option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label className="field">
                    Condition
                    <select value={r.card.condition} onChange={(ev) => set(i, { condition: ev.target.value as Condition })}>
                      {CONDITIONS.map(([c, label]) => (
                        <option key={c} value={c}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="field">
                  How many
                  <input type="number" min={1} inputMode="numeric" value={r.qty} onChange={(ev) => set(i, {}, Math.max(1, Math.floor(Number(ev.target.value) || 1)))} />
                </label>
              </div>
              <div className="spread">
                {r.card.name.trim() ? (
                  e ? (
                    <span className="small">
                      Rough offer each: <b>{money(e.cashCents)}</b> cash or <b>{money(e.creditCents)}</b> credit
                    </span>
                  ) : (
                    <span className="small muted">We'll price this one at the counter.</span>
                  )
                ) : (
                  <span className="small muted">Type a card name to see a rough offer.</span>
                )}
                {rows.length > 1 && (
                  <button className="btn small danger" onClick={() => setRows((x) => x.filter((_, j) => j !== i))}>
                    Remove
                  </button>
                )}
              </div>
            </div>
          );
        })}
        <button className="btn" onClick={() => setRows((r) => [...r, { card: blank(), qty: 1 }])}>
          Add another card
        </button>
      </section>

      {tiers.length > 0 && (
        <section className="panel stack" style={{ gap: 10 }}>
          <h2>Got bulk?</h2>
          <p className="small muted">A rough count is fine. A full 800-count box holds about 800 cards. We count it again at the counter.</p>
          <div className="fields">
            {tiers.map((t) => (
              <label className="field" key={t.id}>
                {t.game}: {t.label.toLowerCase()}
                <input inputMode="numeric" value={counts[t.id] ?? ''} onChange={(e) => setCounts({ ...counts, [t.id]: e.target.value })} placeholder="0" />
                <span className="small muted">
                  {money(t.cashCents)} cash or {money(t.creditCents)} credit per 1,000
                </span>
              </label>
            ))}
          </div>
        </section>
      )}

      <section className="panel stack" style={{ gap: 10 }}>
        <h2>Send the list</h2>
        {me ? (
          <p className="small">Sending as {me.name}. Credit goes on your lounge account.</p>
        ) : (
          <div className="fields">
            <label className="field">
              Your name
              <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            </label>
            <label className="field">
              Phone or email (optional)
              <input value={contact} onChange={(e) => setContact(e.target.value)} autoComplete="off" />
            </label>
          </div>
        )}
        {(cash > 0 || credit > 0) && (
          <div className="price-pair">
            <span>
              <span className="small muted">Cash</span> <Money c={cash} strong />
            </span>
            <span>
              <span className="small muted">Store credit</span> <Money c={credit} strong />
            </span>
          </div>
        )}
        <button className="btn primary big" disabled={upload?.status === 'reading' || !who || (filled.length === 0 && bulk.length === 0)} onClick={send}>
          Send my list to the counter
        </button>
        <p className="small muted">
          {!who || (filled.length === 0 && bulk.length === 0) ? 'Add your name and at least one card or a bulk count to send. ' : ''}Offers are rough until we see the cards. Demo only: nothing is sent to anyone.
        </p>
      </section>
    </main>
  );
}
