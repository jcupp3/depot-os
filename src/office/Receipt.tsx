// The customer's receipt: shown on screen, printed on the receipt printer (or any printer), or opened in the
// staff member's email app ready to send. Depot itself sends nothing.
import { useState } from 'react';
import { receiptFor, receiptText, type LedgerState, type ReceiptShop } from '../ledger';
import { STORE, addressLine, PHONE_TEXT } from '../shop/storeInfo';
import { fmtTime } from '../ui';

export const RECEIPT_SHOP: ReceiptShop = {
  name: STORE.name,
  address: addressLine(),
  phone: STORE.phone ?? PHONE_TEXT,
  footer: `Instagram @${STORE.instagram}`,
};

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Print just the receipt, in a small window sized for an 80mm receipt printer. */
export function printReceipt(text: string) {
  const w = window.open('', '_blank', 'width=420,height=640');
  if (!w) return false;
  w.document.write(
    `<!doctype html><title>Receipt</title><style>@page{margin:4mm}body{margin:0}pre{font:12px/1.35 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;margin:0}</style><pre>${esc(text)}</pre>`,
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
      <pre className="receipt-text">{text}</pre>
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
      {note && <p className="small muted">{note}</p>}
    </section>
  );
}
