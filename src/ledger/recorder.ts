// Recording changes for the shared ledger (ADR-0010). Screens change the ledger with closures like
// run((x) => setShelfPrice(x, id, cents, at)). On the shared ledger the closure still runs in the browser first,
// so a refusal shows at once, and each write function it called is written down by name with its arguments.
// The server then replays exactly those calls on its own copy. The functions are pure, so both copies agree.
// oxlint-disable typescript/no-explicit-any
import type { Perm } from './staff';
import type { LedgerState } from './types';

/** One write the browser made: the function's name and its arguments after the state. */
export interface RecordedCall {
  fn: string;
  args: unknown[];
  /** Positions of arguments that were undefined (JSON would turn them into null). */
  undef?: number[];
}

export interface Recording {
  state: LedgerState;
  calls: RecordedCall[];
  /** Permissions the screen checked with guarded(), checked again on the server. */
  perms: Perm[];
  /** Why this change can't be saved to the shared ledger, if it can't. */
  unsaved?: string;
}

interface Active {
  tracked: LedgerState;
  calls: RecordedCall[];
  perms: Perm[];
  unsaved?: string;
}

let active: Active | null = null;

export const isLedger = (v: unknown): v is LedgerState => !!v && typeof v === 'object' && (v as LedgerState).version === 1 && 'stock' in (v as object);

/** The new state from a write function's answer: the state itself, or the `state` field of an object. */
export function stateOf(out: unknown): LedgerState | undefined {
  if (isLedger(out)) return out;
  if (out && typeof out === 'object' && isLedger((out as { state?: unknown }).state)) return (out as { state: LedgerState }).state;
  return undefined;
}

/** Arguments as plain JSON, or undefined when one can't travel (a function, a Date, a Map). */
export function encodeArgs(args: unknown[]): { args: unknown[]; undef?: number[] } | undefined {
  const undef: number[] = [];
  const out: unknown[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === undefined) {
      undef.push(i);
      out.push(null);
      continue;
    }
    if (!plain(a)) return undefined;
    out.push(JSON.parse(JSON.stringify(a)));
  }
  return undef.length ? { args: out, undef } : { args: out };
}

export function decodeArgs(c: RecordedCall): unknown[] {
  const args = [...c.args];
  for (const i of c.undef ?? []) args[i] = undefined;
  return args;
}

function plain(v: unknown): boolean {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return true;
  if (typeof v === 'number') return Number.isFinite(v);
  if (Array.isArray(v)) return v.every((x) => x === undefined || plain(x));
  if (typeof v === 'object') {
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) return false;
    return Object.values(v as object).every((x) => x === undefined || plain(x));
  }
  return false;
}

/** Wrap a write function so calls on the state being recorded are written down. Outside a recording it is the same function. */
export function rec<F extends (s: LedgerState, ...args: any[]) => any>(name: string, f: F): F {
  const wrapped = (s: LedgerState, ...args: any[]) => {
    const r = active;
    if (!r || s !== r.tracked) return f(s, ...args);
    active = null;
    try {
      const encoded = encodeArgs(args);
      const out = f(s, ...args);
      const next = stateOf(out);
      if (!encoded) r.unsaved ??= `${name} was given something that can't be sent to the server`;
      else r.calls.push({ fn: name, ...encoded });
      if (next) r.tracked = next;
      return out;
    } finally {
      active = r;
    }
  };
  Object.defineProperty(wrapped, 'name', { value: name });
  (wrapped as unknown as { recorded: true }).recorded = true;
  return wrapped as unknown as F;
}

/** Note a permission a screen checked, when it checked it on the state being recorded. */
export function notePerm(s: LedgerState, perm: Perm) {
  if (active && s === active.tracked) active.perms.push(perm);
}

/**
 * Run a screen's change and write down what it did. The change must reach its new state only through write
 * functions; a closure that builds a state by hand can't be replayed, so `unsaved` says so.
 */
export function record(root: LedgerState, change: (s: LedgerState) => LedgerState): Recording {
  const outer = active;
  const r: Active = { tracked: root, calls: [], perms: [] };
  active = r;
  try {
    const state = change(root);
    if (state !== r.tracked) r.unsaved ??= 'This screen changed the ledger without a named step, so it was not sent to the server';
    return { state, calls: r.calls, perms: [...new Set(r.perms)], unsaved: r.unsaved };
  } finally {
    active = outer;
  }
}
