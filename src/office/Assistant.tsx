// The assistant desk: what staff assistants asked for, one-tap approval, a place to try a call, and the full audit log.
import { useMemo, useState } from 'react';
import { ACTIONS, approveProposal, callAction, daySummary, declineProposal, toolManifest, waitingProposals, type CallResult } from '../ledger';
import { Pill, ViewProps, fmtTime, now } from '../ui';
import { Head } from './kit';
import './assistant-layout.css';

const HELPERS = ['Dot', 'Duet', 'Muse'];
const OUTCOME: Record<string, ['good' | 'warn' | 'bad' | 'info', string]> = {
  read: ['info', 'Looked'],
  done: ['good', 'Done'],
  asked: ['warn', 'Asked'],
  approved: ['good', 'Approved'],
  declined: ['bad', 'Declined'],
  refused: ['bad', 'Refused'],
  failed: ['bad', 'Failed'],
};
const RISK: Record<string, string> = { read: 'Looks only', log: 'Small change, logged', approve: 'Needs a staff tap' };

export function Assistant({ s, run }: ViewProps) {
  const [staff, setStaff] = useState('Staff');
  const [helper, setHelper] = useState('Dot');
  const [name, setName] = useState('day_summary');
  const [params, setParams] = useState<Record<string, string>>({});
  const [last, setLast] = useState<CallResult | null>(null);
  const waiting = waitingProposals(s);
  const def = ACTIONS.find((a) => a.name === name)!;
  const summary = useMemo(() => daySummary(s, now()), [s]);
  const manifest = useMemo(() => JSON.stringify(toolManifest(), null, 2), []);

  const call = () => {
    const p: Record<string, unknown> = {};
    for (const [k, d] of Object.entries(def.params)) {
      const v = (params[k] ?? '').trim();
      if (v) p[k] = d.type === 'integer' ? Number(v) : v;
    }
    let r: CallResult | null = null;
    run((x) => {
      r = callAction(x, { name, params: p, by: helper, at: now() });
      return r.state;
    });
    setLast(r);
  };

  return (
    <>
      <Head title="Assistant" sub="Staff can run the shop through Dot, Duet or Muse. Anything that moves money or stock, or contacts a customer, waits here for a tap." />

      <section className="panel stack" style={{ gap: 10 }}>
        <div className="spread">
          <h2>Waiting for your tap</h2>
          <label className="field inline">
            Approving as
            <input value={staff} onChange={(e) => setStaff(e.target.value)} style={{ width: 120 }} autoComplete="off" />
          </label>
        </div>
        {waiting.length === 0 ? (
          <p className="muted">Nothing waiting. When an assistant asks to change a price, hold stock or message a customer, it shows up here.</p>
        ) : (
          <div className="list">
            {waiting.map((p) => (
              <div className="list-row ask-row" key={p.id}>
                <span className="grow stack" style={{ gap: 2 }}>
                  <span>{p.summary}</span>
                  <span className="small muted">
                    {p.by} asked at {fmtTime(p.at)}
                  </span>
                </span>
                <button className="btn" onClick={() => run((x) => declineProposal(x, p.id, staff, now()), 'Declined')}>
                  Decline
                </button>
                <button className="btn primary" onClick={() => run((x) => approveProposal(x, p.id, staff, now()), 'Approved and done')}>
                  Approve
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="panel stack" style={{ gap: 8 }}>
        <h2>Read me the day</h2>
        <p className="read-aloud">{summary}</p>
        <p className="small muted">This is what an assistant reads out at opening, built from the same list as the Today screen.</p>
      </section>

      <section className="panel stack" style={{ gap: 10 }}>
        <h2>Try a call</h2>
        <p className="small muted">This is how an assistant talks to Depot OS: it picks a named action and fills in the inputs.</p>
        <div className="fields">
          <label className="field">
            Assistant
            <select value={helper} onChange={(e) => setHelper(e.target.value)}>
              {HELPERS.map((h) => (
                <option key={h}>{h}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Action
            <select
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setParams({});
                setLast(null);
              }}
            >
              {ACTIONS.map((a) => (
                <option key={a.name} value={a.name}>
                  {a.title}
                </option>
              ))}
            </select>
          </label>
          {Object.entries(def.params).map(([k, d]) => (
            <label className="field" key={k}>
              {k.replace(/_/g, ' ')}
              <input
                value={params[k] ?? ''}
                onChange={(e) => setParams((x) => ({ ...x, [k]: e.target.value }))}
                placeholder={d.description}
                inputMode={d.type === 'integer' ? 'numeric' : undefined}
                autoComplete="off"
              />
            </label>
          ))}
        </div>
        <div className="row" style={{ gap: 8 }}>
          <Pill tone={def.risk === 'approve' ? 'warn' : 'info'}>{RISK[def.risk]}</Pill>
          <span className="small muted grow">{def.description}</span>
          <button className="btn primary" onClick={call}>
            Run as {helper}
          </button>
        </div>
        {last && (
          <div className="stack" style={{ gap: 6 }}>
            <div className="row" style={{ gap: 8 }}>
              <Pill tone={OUTCOME[last.outcome][0]}>{OUTCOME[last.outcome][1]}</Pill>
              <span>{last.text}</span>
            </div>
            {last.result !== undefined && <pre className="json">{JSON.stringify(last.result, null, 2)}</pre>}
          </div>
        )}
      </section>

      {s.assist.outbox.length > 0 && (
        <section className="panel stack" style={{ gap: 8 }}>
          <h2>Approved customer messages</h2>
          <p className="small muted">Demo only: these are kept here and never sent.</p>
          <div className="list">
            {s.assist.outbox.map((m) => (
              <div className="list-row" key={m.id}>
                <span className="grow">
                  <b>{s.customers[m.customerId]?.name ?? 'Customer'}</b>: {m.text}
                </span>
                <span className="small muted">{fmtTime(m.at)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="panel stack" style={{ gap: 8 }}>
        <h2>Every assistant call</h2>
        {s.assist.audit.length === 0 ? (
          <p className="muted">No calls yet.</p>
        ) : (
          <div className="list">
            {s.assist.audit.slice(0, 40).map((e, i) => (
              <div className="list-row" key={i}>
                <Pill tone={OUTCOME[e.outcome][0]}>{OUTCOME[e.outcome][1]}</Pill>
                <span className="grow">
                  <b>{e.by}</b> · {e.text}
                </span>
                <span className="small muted">{fmtTime(e.at)}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <details className="panel">
        <summary>
          <b>Tool list for assistants</b> <span className="small muted">({ACTIONS.length} actions, in the format an MCP server serves)</span>
        </summary>
        <pre className="json">{manifest}</pre>
      </details>
    </>
  );
}
