// Bring the shop's records over from the old system: items with cost and quantity, customers with their store
// credit, and gift card balances. Pick a file, read the preview, then import. Nothing is saved until the
// preview is clean and someone presses Import.
import { useCallback, useRef, useState } from 'react';
import {
  CUSTOMER_COLUMNS,
  GIFT_COLUMNS,
  ITEM_COLUMNS,
  guarded,
  importCustomers,
  importGiftCards,
  importItems,
  previewCustomers,
  previewGiftCards,
  previewItems,
  type CustomerPreview,
  type GiftPreview,
  type ItemPreview,
  type LedgerState,
  type Perm,
} from '../ledger';
import { Pill, money, now, type ViewProps } from '../ui';
import './import-picker.css';

type Kind = 'items' | 'customers' | 'gifts';
type Preview = { kind: 'items'; p: ItemPreview } | { kind: 'customers'; p: CustomerPreview } | { kind: 'gifts'; p: GiftPreview };
type Selection = { id: number; kind: Kind; fileName: string } & (
  | { status: 'reading' }
  | { status: 'ready'; preview: Preview }
  | { status: 'error'; message: string }
);

const STEPS: { kind: Kind; title: string; what: string; perm: Perm; from: string; sample: string[] }[] = [
  {
    kind: 'items',
    title: 'Items and stock',
    what: 'Every item with its price, what it cost and how many are on the shelf. Stock comes in at cost as opening stock, not as a bill to pay.',
    perm: 'keep_books',
    from: 'In Square: Items, then Export library. Add a Unit Cost column if the export has none.',
    sample: ['SKU,Item Name,Category,Price,Unit Cost,Quantity', 'SAMPLE-001,Sample booster box,Sealed,$144.99,$96.00,4'],
  },
  {
    kind: 'customers',
    title: 'Customers',
    what: 'Names, phones, emails, store credit they already have, and whether they said yes to email or texts.',
    perm: 'adjust_credit',
    from: 'In Square: Customers, then Export customers.',
    sample: ['First Name,Last Name,Phone Number,Email Address,Store Credit,Email Subscription Status', 'Sam,Sample,(412) 555-0100,sam@example.com,$25.00,subscribed'],
  },
  {
    kind: 'gifts',
    title: 'Gift card balances',
    what: 'Each card keeps its old number, so the card in a customer’s wallet still works at the counter. Empty and turned-off cards are left out.',
    perm: 'keep_books',
    from: 'In Square: Gift cards, then Export. Do this last, right before you stop selling in Square.',
    sample: ['Gift Card Number,Balance,Status,Customer Email', '7783 0000 0000 0000,$40.00,Active,sam@example.com'],
  },
];

const done = (s: LedgerState, kind: Kind) =>
  kind === 'items'
    ? s.log.find((l) => /^Imported .*new item/.test(l.text))
    : kind === 'customers'
      ? s.log.find((l) => /^Imported .*customer/.test(l.text))
      : s.log.find((l) => /^Imported .*gift card/.test(l.text));

function downloadSample(kind: Kind) {
  const step = STEPS.find((x) => x.kind === kind)!;
  const blob = new Blob([step.sample.join('\n') + '\n'], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `depot-${kind}-example.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function ImportDesk({ s, run }: ViewProps) {
  const [selection, setSelection] = useState<Selection | null>(null);
  const selectionId = useRef(0);

  const clear = useCallback(() => {
    ++selectionId.current;
    setSelection(null);
  }, []);

  const pickerRef = useCallback((input: HTMLInputElement | null) => {
    if (!input) return;
    input.addEventListener('cancel', clear);
    return () => input.removeEventListener('cancel', clear);
  }, [clear]);

  const read = async (kind: Kind, f: File) => {
    const file = { id: ++selectionId.current, kind, fileName: f.name };
    setSelection({ ...file, status: 'reading' });
    try {
      const text = await f.text();
      if (file.id !== selectionId.current) return;
      let preview: Preview;
      if (kind === 'items') preview = { kind, p: previewItems(s, text, f.name) };
      else if (kind === 'customers') preview = { kind, p: previewCustomers(s, text, f.name) };
      else preview = { kind, p: previewGiftCards(s, text, f.name) };
      setSelection({ ...file, status: 'ready', preview });
    } catch (e) {
      if (file.id === selectionId.current) setSelection({ ...file, status: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  };

  const commit = () => {
    if (selection?.status !== 'ready' || selection.id !== selectionId.current) return;
    const { preview } = selection;
    if (preview.p.problems.length) return;
    const at = now();
    const step = STEPS.find((x) => x.kind === preview.kind)!;
    const ok =
      preview.kind === 'items'
        ? run(guarded(step.perm, (x) => importItems(x, preview.p, at).state), `Imported ${preview.p.totals.items} items`)
        : preview.kind === 'customers'
          ? run(guarded(step.perm, (x) => importCustomers(x, preview.p, at).state), `Imported ${preview.p.totals.customers} customers`)
          : run(guarded(step.perm, (x) => importGiftCards(x, preview.p, at).state), `Imported ${preview.p.totals.cards} gift cards`);
    if (ok) clear();
  };

  return (
    <>
      <section className="panel stack" style={{ gap: 6 }}>
        <h2>Bring your records over</h2>
        <p className="small muted">Three files, in this order. Each one shows what it will add and lists any row it can’t read before anything is saved.</p>
      </section>
      {STEPS.map((step, i) => {
        const last = done(s, step.kind);
        const mine = selection?.kind === step.kind ? selection : null;
        return (
          <section key={step.kind} className="panel stack" style={{ gap: 8 }} aria-label={step.title}>
            <div className="spread">
              <h2>{`${i + 1}. ${step.title}`}</h2>
              {last ? <Pill tone="good">Imported</Pill> : <Pill>Not yet</Pill>}
            </div>
            <p className="small">{step.what}</p>
            <p className="small muted">{step.from}</p>
            {last && <p className="small muted">{last.text}</p>}
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <label className="btn import-picker">
                Choose file
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="sr-only"
                  aria-label={`${step.title} file`}
                  ref={pickerRef}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void read(step.kind, f);
                    else clear();
                    e.target.value = '';
                  }}
                />
              </label>
              <button className="btn" onClick={() => downloadSample(step.kind)}>
                Download an example
              </button>
            </div>
            {mine?.status === 'reading' && (
              <div className="row">
                <span className="small import-file-status" role="status">Reading {mine.fileName}…</span>
                <button className="btn" onClick={clear}>Cancel</button>
              </div>
            )}
            {mine?.status === 'error' && (
              <p className="small import-file-status" role="alert">Couldn’t read {mine.fileName}. {mine.message}</p>
            )}
            {mine?.status === 'ready' && <PreviewBox preview={mine.preview} onImport={commit} onCancel={clear} />}
          </section>
        );
      })}
      <p className="small muted">
        Column names Depot reads: items {ITEM_COLUMNS.sku[0]}, {ITEM_COLUMNS.name[0]}, {ITEM_COLUMNS.price[0]}, {ITEM_COLUMNS.cost[0]}, {ITEM_COLUMNS.qty[0]}; customers {CUSTOMER_COLUMNS.name[0]} or{' '}
        {CUSTOMER_COLUMNS.first[0]}, {CUSTOMER_COLUMNS.phone[0]}, {CUSTOMER_COLUMNS.email[0]}, {CUSTOMER_COLUMNS.credit[0]}; gift cards {GIFT_COLUMNS.number[0]}, {GIFT_COLUMNS.balance[0]}. Common Square and spreadsheet
        names work too.
      </p>
    </>
  );
}

function PreviewBox({ preview, onImport, onCancel }: { preview: Preview; onImport: () => void; onCancel: () => void }) {
  const { p } = preview;
  const lines =
    preview.kind === 'items'
      ? [`${preview.p.add.length} new items`, `${preview.p.restock.length} already in Depot, restocked`, `${preview.p.totals.units} units at ${money(preview.p.totals.costCents)} cost`]
      : preview.kind === 'customers'
        ? [
            `${preview.p.totals.customers} customers`,
            `${money(preview.p.totals.creditCents)} store credit carried over`,
            `${preview.p.totals.emailOk} said yes to email, ${preview.p.totals.textOk} to texts`,
          ]
        : [`${preview.p.totals.cards} cards`, `${money(preview.p.totals.owedCents)} owed on them`, `${preview.p.totals.linked} matched to a customer`];
  const skipped = preview.kind === 'gifts' ? preview.p.skipped : [];
  return (
    <div className="stack" style={{ gap: 6, borderTop: '1px solid var(--line)', paddingTop: 8 }}>
      <p className="small import-file-status">
        <strong>{p.fileName}</strong>: {lines.join(' · ')}
      </p>
      {p.problems.length > 0 && (
        <>
          <p className="small" style={{ color: 'var(--bad)' }}>
            {p.problems.length} row{p.problems.length === 1 ? '' : 's'} to fix in the file. Nothing is imported until they are.
          </p>
          <ul className="small" style={{ margin: 0 }}>
            {p.problems.slice(0, 20).map((x) => (
              <li key={`${x.row}-${x.reason}`}>
                Row {x.row}: {x.reason}
              </li>
            ))}
            {p.problems.length > 20 && <li>and {p.problems.length - 20} more</li>}
          </ul>
        </>
      )}
      {skipped.length > 0 && (
        <p className="small muted">
          Left out: {skipped.length} ({skipped.slice(0, 3).map((x) => x.reason).join('; ')}
          {skipped.length > 3 ? '; …' : ''})
        </p>
      )}
      <div className="row" style={{ gap: 8 }}>
        <button className="btn primary" disabled={p.problems.length > 0} onClick={onImport}>
          Import
        </button>
        <button className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
