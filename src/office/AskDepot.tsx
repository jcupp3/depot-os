// Ask Depot: type a plain question, get the answer from the shop's own numbers, with what it came from.
import { useState } from 'react';
import { SUGGESTIONS, askDepot, type Answer } from '../ledger/askDepot';
import type { LedgerState } from '../ledger/types';
import type { Go, Section } from '../BackOffice';

export function AskDepot({ s, go }: { s: LedgerState; go: Go }) {
  const [q, setQ] = useState('');
  const [a, setA] = useState<{ q: string; ans: Answer } | null>(null);
  const ask = (text: string) => {
    const t = text.trim();
    if (!t) return;
    setQ(t);
    setA({ q: t, ans: askDepot(s, t) });
  };
  return (
    <section className="panel stack ask-depot" style={{ gap: 10 }} aria-label="Ask Depot">
      <div className="spread">
        <h2>Ask Depot</h2>
        <span className="small muted">Answers from the shop's own numbers</span>
      </div>
      <form
        className="ask-form"
        onSubmit={(e) => {
          e.preventDefault();
          ask(q);
        }}
      >
        <label className="sr-only" htmlFor="ask-depot-q">
          Ask a question
        </label>
        <input id="ask-depot-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="How much did we sell today?" autoComplete="off" />
        <button className="btn primary" type="submit">
          Ask
        </button>
      </form>
      {!a && (
        <div className="chips" aria-label="Try asking">
          {SUGGESTIONS.slice(0, 6).map((x) => (
            <button key={x} type="button" className="chip" onClick={() => ask(x)}>
              {x}
            </button>
          ))}
        </div>
      )}
      {a && (
        <div className="ask-answer stack" style={{ gap: 8 }} aria-live="polite">
          <span className="eyebrow">{a.ans.topic}</span>
          <p className="ask-text">{a.ans.answer}</p>
          {a.ans.figures.length > 0 && (
            <div className="ask-figs">
              {a.ans.figures.map((f) => (
                <div key={f.label}>
                  <b className="num">{f.value}</b>
                  <span className="small muted">{f.label}</span>
                </div>
              ))}
            </div>
          )}
          {a.ans.lines.length > 0 &&
            (a.ans.topic === 'Not sure' ? (
              <div className="chips">
                {a.ans.lines.map((x) => (
                  <button key={x} type="button" className="chip" onClick={() => ask(x)}>
                    {x}
                  </button>
                ))}
              </div>
            ) : (
              <ul className="ask-lines small">
                {a.ans.lines.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            ))}
          <div className="spread small">
            <span className="muted">From: {a.ans.basis}</span>
            <span className="row" style={{ gap: 6 }}>
              {a.ans.open && (
                <button className="btn small" type="button" onClick={() => go(a.ans.open!.section as Section, a.ans.open!.sub)}>
                  Open it
                </button>
              )}
              <button
                className="btn small"
                type="button"
                onClick={() => {
                  setA(null);
                  setQ('');
                }}
              >
                Ask another
              </button>
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
