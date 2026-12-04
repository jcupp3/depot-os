// The customer's receipt: shown on screen, printed on the receipt printer (or any printer), or opened in the
// staff member's email app ready to send. Depot itself sends nothing.
import { useState } from 'react';
import { receiptFor, receiptText, type LedgerState, type ReceiptShop } from '../ledger';
import { STORE, addressLine, PHONE_TEXT } from '../shop/storeInfo';
import { fmtTime, money } from '../ui';
import './receipt.css';

export const RECEIPT_SHOP: ReceiptShop = {
  name: STORE.name,
  address: addressLine(),
  phone: STORE.phone ?? PHONE_TEXT,
  footer: `Instagram @${STORE.instagram}`,
};

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function ReceiptAmount({ label, amount, total = false }: { label: string; amount: string; total?: boolean }) {
  return (
    <div className={total ? 'receipt-pair receipt-total' : 'receipt-pair'}>
      <dt>{label}</dt>
      <dd className="receipt-amount">{amount}</dd>
    </div>
  );
}

/** Print just the receipt, in a small window sized for an 80mm receipt printer. */
export function printReceipt(text: string) {
  const w = window.open('', '_blank', 'width=420,height=640');
  if (!w) return false;
  // Printer drivers can round an 80 mm roll slightly wider. Fit all 40 columns on narrow paper.
  w.document.write(
    `<!doctype html><title>Receipt</title><style>@page{margin:4mm}body{margin:0}pre{font:12px/1.35 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;margin:0}@media print and (max-width:85mm){pre{font-size:11px}}</style><pre>${esc(text)}</pre>`,
  );
  w.document.close();
  w.focus();
  w.print();
  return true;
}

export function ReceiptPanel({ s, orderId, onClose, bare }: { s: LedgerState; orderId: string; onClose?: () => void; bare?: boolean }) {
  const [note, setNote] = useState('');
  const o = s.orders[orderId];
  if (!o) return null;
  const r = receiptFor(s, orderId, RECEIPT_SHOP);
  const text = receiptText(r, fmtTime);
  const customer = o.memberId ? s.customers[o.memberId] : undefined;
  const email = customer?.email ?? '';
  const mailto = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(`Your receipt from ${RECEIPT_SHOP.name}, order ${r.number}`)}&body=${encodeURIComponent(text)}`;
  return (
    <section className={`${bare ? '' : 'panel '}stack receipt`} style={{ gap: 8, marginTop: bare ? 8 : undefined }} aria-label={`Receipt for order ${r.number}`}>
      <div className="spread">
        <h2>Receipt, order {r.number}</h2>
        {onClose && (
          <button className="btn small" onClick={onClose}>
            Done
          </button>
        )}
      </div>
      <div className="receipt-paper">
        {r.warning && <p className="receipt-warning">{r.warning}</p>}
        <div className="receipt-shop">
          <strong>{r.shop.name}</strong>
          <span>{r.shop.address}</span>
          <span>{r.shop.phone}</span>
        </div>
        <div className="receipt-details">
          <time dateTime={r.at}>{fmtTime(r.at)}</time>
          {r.customer && <span>Customer · {r.customer}</span>}
        </div>
        <ul className="receipt-lines" aria-label="Items">
          {r.lines.map((line, i) => (
            <li key={i} className="receipt-pair">
              <div>
                <span>{line.qty} × {line.name}</span>
                {(line.qty > 1 || line.discountCents > 0) && <span className="receipt-detail">{money(line.unitCents)} each</span>}
                {line.discountCents > 0 && <span className="receipt-detail">Discount below: {money(line.discountCents)}</span>}
              </div>
              <span className="receipt-amount"><span className="sr-only">Before discount </span>{money(line.unitCents * line.qty)}</span>
            </li>
          ))}
        </ul>
        <dl className="receipt-breakdown">
          <ReceiptAmount label="Subtotal" amount={money(r.subtotalCents)} />
          {r.discountCents > 0 && <ReceiptAmount label="Discounts" amount={`−${money(r.discountCents)}`} />}
          {r.shippingCents > 0 && <ReceiptAmount label="Shipping" amount={money(r.shippingCents)} />}
          <ReceiptAmount label={r.tax.label} amount={money(r.tax.cents)} />
          <ReceiptAmount label="Total" amount={money(r.totalCents)} total />
        </dl>
        {(r.paid.length > 0 || r.tipCents > 0 || r.returns.length > 0) && (
          <dl className="receipt-breakdown">
            {r.paid.map((p, i) => <ReceiptAmount key={i} label={p.label} amount={money(p.cents)} />)}
            {r.tipCents > 0 && <ReceiptAmount label="Includes tip" amount={money(r.tipCents)} />}
            {r.returns.map((x, i) => (
              <ReceiptAmount key={i} label={`Returned ${x.items} item${x.items === 1 ? '' : 's'} · ${fmtTime(x.at)}`} amount={`−${money(x.cents)}`} />
            ))}
          </dl>
        )}
        <div className="receipt-footer">
          <span>Thank you for shopping with us.</span>
          {r.shop.footer && <span>{r.shop.footer}</span>}
        </div>
      </div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button className="btn primary" onClick={() => setNote(printReceipt(text) ? '' : 'The browser blocked the print window. Allow pop-ups for this site and try again.')}>
          Print receipt
        </button>
        <a
          className="btn"
          href={mailto}
          onClick={() =>
            setNote(email ? `Your email app opens with the receipt to ${email}. Press send there.` : 'Your email app opens with the receipt. Type the customer’s email and press send there.')
          }
        >
          Email receipt
        </a>
      </div>
      {note && <p className="small muted" role="status">{note}</p>}
    </section>
  );
}
