// The shared ledger in the browser (ADR-0010). When the server has a database, the back office runs on the
// server's ledger: staff sign in with their PIN, every change is recorded and saved on the server, and every
// counter, office computer and phone sees the same ledger within a few seconds.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ApiClientError, createApiClient, type ApiClient } from './api/client';
import type { ClientCommandInput, ClientCommandName, SessionResponseT } from './contract';
import { LedgerError, record, type CommandResult, type LedgerState } from './ledger';
import type { Toast } from './store';

export type SharedStaff = NonNullable<SessionResponseT['staff']>;

export interface Shared {
  /** 'checking' until the server answers; 'demo' runs on sample data in this browser only. */
  mode: 'checking' | 'demo' | 'shared';
  me: SharedStaff | null;
  /** The server's ledger with the signed-in person on shift, once signed in. */
  state: LedgerState | null;
  version: number;
  /** Something is waiting to be saved. */
  saving: boolean;
  signIn(pin: string): Promise<boolean>;
  signOut(): Promise<void>;
  /** Apply a change now and save it in the background. True means accepted here; the server may still refuse it, and then the screen goes back. */
  run(fn: (s: LedgerState) => LedgerState, ok?: string): boolean;
  /**
   * The same change, but the promise settles only when the server has answered: true once saved, false when refused
   * here or by the server (the toast says why and the screen reloads). Ids the change made are the server's ids
   * once it resolves true. Use it where the next step needs the change saved, like opening a sale on the terminal.
   */
  runConfirmed(fn: (s: LedgerState) => LedgerState, ok?: string): Promise<boolean>;
  /** A named server command, for steps that touch money outside the ledger (a card charge on North). */
  command<K extends ClientCommandName>(name: K, input: ClientCommandInput<K>, ok?: string): Promise<boolean>;
  /** The same, returning what the server made (an order id, a lot id), or null when it was refused. */
  commandResult<K extends ClientCommandName>(name: K, input: ClientCommandInput<K>, ok?: string): Promise<CommandResult | null>;
  /** The server, for reads that aren't the ledger itself (history, backups). */
  api: ApiClient;
}

const POLL_MS = 4000;
const message = (e: unknown) => (e instanceof ApiClientError || e instanceof LedgerError || e instanceof Error ? e.message : String(e));
const withMe = (s: LedgerState, me: SharedStaff): LedgerState => ({ ...s, staff: { ...s.staff, onShift: me.id } });

/** Tests and the dev server have no API; the deployed site does. */
const hasServer = () => import.meta.env.MODE !== 'test' && typeof window !== 'undefined' && /^https?:$/.test(window.location?.protocol ?? '');

export function useShared(setToast: (t: Toast) => void, api: ApiClient = defaultApi(), opts: { server?: boolean } = {}): Shared {
  const [mode, setMode] = useState<Shared['mode']>((opts.server ?? hasServer()) ? 'checking' : 'demo');
  const [me, setMe] = useState<SharedStaff | null>(null);
  const [state, setState] = useState<LedgerState | null>(null);
  const [version, setVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const ref = useRef<{ state: LedgerState | null; version: number; me: SharedStaff | null }>({ state: null, version: 0, me: null });
  // Saves go one at a time, each on the version the last one made. A failure drops the rest and reloads.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const generation = useRef(0);
  const pending = useRef(0);

  const adopt = useCallback((s: LedgerState, v: number, who: SharedStaff) => {
    ref.current = { state: withMe(s, who), version: v, me: who };
    setState(ref.current.state);
    setVersion(v);
  }, []);

  const reload = useCallback(async () => {
    const who = ref.current.me;
    if (!who) return;
    const r = await api.state();
    adopt(r.state, r.version, who);
  }, [api, adopt]);

  useEffect(() => {
    if (mode !== 'checking') return;
    let live = true;
    void (async () => {
      try {
        const h = await api.health();
        if (!live) return;
        if (h.database !== 'ok') return setMode('demo');
        const s = await api.session();
        setMode('shared');
        if (s.staff) {
          ref.current.me = s.staff;
          setMe(s.staff);
          await reload();
        }
      } catch {
        if (live) setMode('demo');
      }
    })();
    return () => {
      live = false;
    };
  }, [mode, api, reload]);

  // Other devices: look for a newer version every few seconds while nothing of ours is waiting to save.
  useEffect(() => {
    if (mode !== 'shared' || !me) return;
    const t = setInterval(() => {
      if (pending.current > 0 || document.visibilityState === 'hidden') return;
      api
        .head()
        .then((v) => (v !== ref.current.version && pending.current === 0 ? reload() : undefined))
        .catch((e: unknown) => {
          if (e instanceof ApiClientError && e.status === 401) {
            ref.current = { state: null, version: 0, me: null };
            setMe(null);
            setState(null);
          }
        });
    }, POLL_MS);
    return () => clearInterval(t);
  }, [mode, me, api, reload]);

  const signIn = useCallback(
    async (pin: string) => {
      try {
        const s = await api.signIn(pin);
        if (!s.staff) return false;
        ref.current.me = s.staff;
        setMe(s.staff);
        await reload();
        setToast({ kind: 'ok', text: `Signed in: ${s.staff.name}` });
        return true;
      } catch (e) {
        setToast({ kind: 'error', text: message(e) });
        return false;
      }
    },
    [api, reload, setToast],
  );

  const signOut = useCallback(async () => {
    await api.signOut().catch(() => undefined);
    generation.current += 1;
    ref.current = { state: null, version: 0, me: null };
    setMe(null);
    setState(null);
  }, [api]);

  const fail = useCallback(
    (e: unknown) => {
      generation.current += 1;
      setToast({ kind: 'error', text: e instanceof ApiClientError && e.code === 'stale' ? e.message : `Not saved: ${message(e)}` });
      reload().catch(() => undefined);
    },
    [reload, setToast],
  );

  const enqueue = useCallback(
    (work: () => Promise<void>) => {
      const gen = generation.current;
      pending.current += 1;
      setSaving(true);
      queue.current = queue.current
        .then(async () => {
          if (gen !== generation.current) return;
          try {
            await work();
          } catch (e) {
            fail(e);
          }
        })
        .finally(() => {
          pending.current -= 1;
          if (pending.current === 0) setSaving(false);
        });
      return queue.current;
    },
    [fail],
  );

  /**
   * Record a screen's change, show it at once, and send it to the server. `accepted` is false when the change was
   * refused here (not signed in, a rule said no, nothing replayable); `saved` settles once the server has answered.
   */
  const apply = useCallback(
    (fn: (s: LedgerState) => LedgerState, ok?: string): { accepted: boolean; saved: Promise<boolean> } => {
      const refused = { accepted: false, saved: Promise.resolve(false) };
      const cur = ref.current;
      if (!cur.state || !cur.me) {
        setToast({ kind: 'error', text: 'Sign in with your PIN first.' });
        return refused;
      }
      let rec: ReturnType<typeof record>;
      try {
        rec = record(cur.state, fn);
      } catch (e) {
        setToast({ kind: 'error', text: message(e) });
        return refused;
      }
      if (rec.unsaved) {
        setToast({ kind: 'error', text: `Not saved: ${rec.unsaved}.` });
        return refused;
      }
      if (rec.calls.length === 0) {
        if (ok) setToast({ kind: 'ok', text: ok });
        return { accepted: true, saved: Promise.resolve(true) };
      }
      // Show the change now; the server confirms it a moment later or the screen goes back.
      ref.current = { ...cur, state: rec.state };
      setState(rec.state);
      if (ok) setToast({ kind: 'ok', text: ok });
      let done = false;
      const saved = enqueue(async () => {
        const r = await api.command('ledger.apply', { baseVersion: ref.current.version, calls: rec.calls, perms: rec.perms });
        ref.current = { ...ref.current, version: r.version };
        setVersion(r.version);
        done = true;
      }).then(() => done);
      return { accepted: true, saved };
    },
    [api, enqueue, setToast],
  );

  const run = useCallback((fn: (s: LedgerState) => LedgerState, ok?: string): boolean => apply(fn, ok).accepted, [apply]);

  // Ids made by a change are the server's ids once it is saved: the server only applies a change made on the
  // version it holds, so it runs the same steps on the same ledger and numbers things the same way.
  const runConfirmed = useCallback((fn: (s: LedgerState) => LedgerState, ok?: string): Promise<boolean> => apply(fn, ok).saved, [apply]);

  const commandResult = useCallback(
    async <K extends ClientCommandName>(name: K, input: ClientCommandInput<K>, ok?: string): Promise<CommandResult | null> => {
      let result: CommandResult | null = null;
      await enqueue(async () => {
        const r = await api.command(name, input);
        await reload();
        result = r.result;
        if (ok) setToast({ kind: 'ok', text: ok });
      });
      return result;
    },
    [api, enqueue, reload, setToast],
  );

  const command = useCallback(
    async <K extends ClientCommandName>(name: K, input: ClientCommandInput<K>, ok?: string): Promise<boolean> => (await commandResult(name, input, ok)) !== null,
    [commandResult],
  );

  return { mode, me, state, version, saving, signIn, signOut, run, runConfirmed, command, commandResult, api };
}

let api: ApiClient | undefined;
function defaultApi(): ApiClient {
  return (api ??= createApiClient());
}

export const SharedContext = createContext<Shared | null>(null);
/** The shared ledger, when the back office runs on the server. Null in the demo. */
export const useSharedLedger = () => {
  const s = useContext(SharedContext);
  return s && s.mode === 'shared' ? s : null;
};
