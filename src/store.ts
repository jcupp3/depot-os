import { useCallback, useEffect, useRef, useState } from 'react';
import { emptyLedger } from './ledger';
import { sampleLedger } from './ledger';
import { LedgerError, LedgerState, runCommand, type Command, type CommandResult } from './ledger';

export const STORE_KEY = 'depot-os-demo-v28';
const KEY = STORE_KEY;

function load(): LedgerState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as LedgerState;
      if (s && s.version === 1 && s.channelHealth && s.customers && s.comps && s.trades && s.assist && s.grading && s.membership && s.buyLots && s.giftCards && s.layaways && s.consignment && s.policies && s.policies.tax && s.staff && s.events && s.marketing && s.slabBuyers && s.drops) return s;
    }
  } catch {
    /* storage blocked: fall back to fresh sample data */
  }
  return sampleLedger();
}

export interface Toast {
  kind: 'ok' | 'error';
  text: string;
}

export function useLedger() {
  const [state, setState] = useState<LedgerState>(() => load());
  const ref = useRef(state);
  const [toast, setToast] = useState<Toast | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* the demo still works without storage */
    }
  }, [state]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.kind === 'error' ? 6000 : 3500);
    return () => clearTimeout(t);
  }, [toast]);

  /** Apply a ledger change. A refused change shows its reason and leaves the ledger as it was. */
  const run = useCallback((fn: (s: LedgerState) => LedgerState, ok?: string): boolean => {
    try {
      const next = fn(ref.current);
      ref.current = next;
      setState(next);
      if (ok) setToast({ kind: 'ok', text: ok });
      return true;
    } catch (e) {
      const text = e instanceof LedgerError ? e.message : e instanceof Error ? e.message : String(e);
      setToast({ kind: 'error', text });
      return false;
    }
  }, []);

  /**
   * Run a named command (ADR-0004). Screens should use this instead of calling ledger write functions.
   * Today it runs in the browser on the demo ledger; in remote mode the same call goes to the server through src/api.
   * Returns the ids the command made, or null if a rule refused it (the toast says why).
   */
  const dispatch = useCallback(
    (cmd: Command, ok?: string): CommandResult | null => {
      let result: CommandResult | null = null;
      const done = run((s) => {
        const out = runCommand(s, cmd, { at: new Date().toISOString() });
        result = out.result;
        return out.state;
      }, ok);
      return done ? result : null;
    },
    [run],
  );

  const reset = useCallback((blank = false) => {
    const next = blank ? emptyLedger() : sampleLedger();
    ref.current = next;
    setState(next);
  }, []);

  return { state, run, dispatch, reset, toast, setToast };
}
