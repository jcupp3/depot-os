// The shared ledger in the browser, against a stand-in server that runs the real ledger.apply command.
import './setupDom';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { ApiClientError, type ApiClient } from '../api/client';
import { createOrder, runCommand, sampleLedger, setShelfPrice, stockOf, type LedgerState, type Role } from '../ledger';
import { useShared, type Shared } from '../shared';
import type { Toast } from '../store';

const PINS: Record<string, Role> = { '1111': 'owner', '3333': 'clerk' };

function fakeServer() {
  const srv = { state: sampleLedger(), version: 0, me: null as null | { id: string; name: string; role: Role }, applied: 0 };
  delete srv.state.staff.onShift;
  const staffFor = (role: Role) => Object.values(srv.state.staff.members).find((m) => m.role === role)!;
  const api: ApiClient = {
    health: async () => ({ ok: true, database: 'ok', payments: 'fake', version: 'test' }) as never,
    session: async () => ({ staff: srv.me }),
    signIn: async (pin) => {
      const role = PINS[pin];
      if (!role) throw new ApiClientError('unauthorized', 401, 'That PIN is not on the staff list');
      const m = staffFor(role);
      srv.me = { id: m.id, name: m.name, role: m.role };
      return { staff: srv.me };
    },
    signOut: async () => {
      srv.me = null;
      return { staff: null };
    },
    state: async () => ({ version: srv.version, state: structuredClone(srv.state) }),
    head: async () => srv.version,
    audit: async () => ({ entries: [], next: null }),
    backups: async () => ({ backups: [], keep: 30 }),
    takeBackup: async () => ({ backups: [], keep: 30 }),
    command: async (name, input) => {
      if (name !== 'ledger.apply') throw new Error(`stand-in has no ${name}`);
      const i = input as { baseVersion: number };
      if (i.baseVersion !== srv.version) throw new ApiClientError('stale', 409, 'Another device saved a change first. Yours was not saved. Check the screen and try again.');
      try {
        srv.state = runCommand(srv.state, { name: 'ledger.apply', input } as never, { at: new Date().toISOString(), by: srv.me!.id }).state;
      } catch (e) {
        throw new ApiClientError('bad_state', 409, (e as Error).message);
      }
      srv.version += 1;
      srv.applied += 1;
      return { version: srv.version, result: {}, replayed: false };
    },
  };
  return { srv, api };
}

let unmount: (() => void) | null = null;
afterEach(() => unmount?.());

async function mountShared(api: ApiClient) {
  const toasts: Toast[] = [];
  const box = { current: null as Shared | null };
  function Probe() {
    box.current = useShared((t) => toasts.push(t), api, { server: true });
    return null;
  }
  const el = (globalThis as unknown as { document: { createElement(t: string): unknown } }).document.createElement('div');
  const root = createRoot(el as never);
  await act(async () => root.render(<Probe />));
  await act(async () => {});
  unmount = () => act(() => root.unmount());
  return { get: () => box.current!, toasts };
}

const flush = () => act(async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
});
const sealed = (s: LedgerState) => Object.values(s.products).find((p) => p.kind === 'sealed' && !p.ticketFor && stockOf(s, p.id).available > 3)!;

describe('shared ledger in the browser', () => {
  it('waits for a PIN, then loads the shop ledger with that person on shift', async () => {
    const { api } = fakeServer();
    const h = await mountShared(api);
    expect(h.get().mode).toBe('shared');
    expect(h.get().me).toBeNull();
    expect(await act(() => h.get().signIn('9999'))).toBe(false);
    expect(await act(() => h.get().signIn('1111'))).toBe(true);
    expect(h.get().me?.role).toBe('owner');
    expect(h.get().state!.staff.onShift).toBe(h.get().me!.id);
  });

  it('shows a change at once and saves it, one after another', async () => {
    const { srv, api } = fakeServer();
    const h = await mountShared(api);
    await act(() => h.get().signIn('1111'));
    const p = sealed(h.get().state!);
    const at = new Date().toISOString();
    await act(async () => {
      h.get().run((x) => runSet(x, p.id, 1234, at));
      h.get().run((x) => runSet(x, p.id, 2345, at));
    });
    expect(h.get().state!.products[p.id].shelfPriceCents).toBe(2345);
    await flush();
    expect(srv.applied).toBe(2);
    expect(srv.state.products[p.id].shelfPriceCents).toBe(2345);
    expect(h.get().version).toBe(2);
    expect(h.get().saving).toBe(false);
  });

  it('a change another device beat to the server is not saved and the screen reloads', async () => {
    const { srv, api } = fakeServer();
    const h = await mountShared(api);
    await act(() => h.get().signIn('1111'));
    const p = sealed(h.get().state!);
    srv.version = 7;
    await act(async () => void h.get().run((x) => runSet(x, p.id, 999, new Date().toISOString())));
    await flush();
    expect(h.toasts.at(-1)).toMatchObject({ kind: 'error', text: expect.stringMatching(/saved a change first/) });
    expect(h.get().version).toBe(7);
    expect(h.get().state!.products[p.id].shelfPriceCents).toBe(srv.state.products[p.id].shelfPriceCents);
  });

  it('the server refusing a step puts the screen back', async () => {
    const { srv, api } = fakeServer();
    const h = await mountShared(api);
    await act(() => h.get().signIn('3333'));
    const p = sealed(h.get().state!);
    const before = srv.state.products[p.id].shelfPriceCents;
    // A screen that forgot to check the role: the server still says no.
    await act(async () => void h.get().run((x) => runSet(x, p.id, 1, new Date().toISOString())));
    await flush();
    expect(h.toasts.at(-1)?.text).toMatch(/^Not saved: .*change shelf prices/i);
    expect(h.get().state!.products[p.id].shelfPriceCents).toBe(before);
  });

  it('a change made by hand is refused before anything is sent', async () => {
    const { srv, api } = fakeServer();
    const h = await mountShared(api);
    await act(() => h.get().signIn('1111'));
    let ok = true;
    await act(async () => void (ok = h.get().run((x) => ({ ...x, seq: x.seq + 1 }))));
    expect(ok).toBe(false);
    expect(srv.applied).toBe(0);
    expect(h.toasts.at(-1)?.text).toMatch(/Not saved/);
  });
});

describe('confirmed changes (Codex: counter keeps the cart until the sale is really saved)', () => {
  it('runConfirmed resolves true once the server saved it, and the order id is the server\'s', async () => {
    const { srv, api } = fakeServer();
    const h = await mountShared(api);
    await act(() => h.get().signIn('3333'));
    const p = sealed(h.get().state!);
    let oid = '';
    let saved: boolean | undefined;
    await act(async () => {
      saved = await h.get().runConfirmed((x) => {
        const r = createOrder(x, { channel: 'counter', at: new Date().toISOString(), lines: [{ productId: p.id, qty: 1 }] });
        oid = r.orderId;
        return r.state;
      });
    });
    expect(saved).toBe(true);
    expect(srv.state.orders[oid]).toBeDefined();
    expect(srv.state.orders[oid].status).toBe('awaiting_payment');
    expect(h.get().state!.orders[oid]).toBeDefined();
  });

  it('runConfirmed resolves false when another device saved first, and no order exists', async () => {
    const { srv, api } = fakeServer();
    const h = await mountShared(api);
    await act(() => h.get().signIn('3333'));
    const p = sealed(h.get().state!);
    srv.version = 9;
    let oid = '';
    let saved: boolean | undefined;
    await act(async () => {
      saved = await h.get().runConfirmed((x) => {
        const r = createOrder(x, { channel: 'counter', at: new Date().toISOString(), lines: [{ productId: p.id, qty: 1 }] });
        oid = r.orderId;
        return r.state;
      });
    });
    await flush();
    expect(saved).toBe(false);
    expect(srv.state.orders[oid]).toBeUndefined();
    expect(h.get().state!.orders[oid]).toBeUndefined();
    expect(h.toasts.at(-1)).toMatchObject({ kind: 'error', text: expect.stringMatching(/saved a change first/) });
  });

  it('runConfirmed resolves false at once when a rule refuses the change here', async () => {
    const { srv, api } = fakeServer();
    const h = await mountShared(api);
    await act(() => h.get().signIn('3333'));
    const p = sealed(h.get().state!);
    let saved: boolean | undefined;
    await act(async () => {
      saved = await h.get().runConfirmed((x) => createOrder(x, { channel: 'counter', at: new Date().toISOString(), lines: [{ productId: p.id, qty: 99999 }] }).state);
    });
    expect(saved).toBe(false);
    expect(srv.applied).toBe(0);
  });

  it('commandResult returns what the server made, or null when refused', async () => {
    const { api } = fakeServer();
    const h = await mountShared(api);
    await act(() => h.get().signIn('1111'));
    const p = sealed(h.get().state!);
    let ok: unknown;
    let refused: unknown = 'not run';
    await act(async () => {
      ok = await h.get().commandResult('ledger.apply', { baseVersion: h.get().version, calls: [{ fn: 'setShelfPrice', args: [p.id, 4321, new Date().toISOString()] }], perms: ['reprice'] });
      refused = await h.get().commandResult('day.setFloat', { cents: 100 });
    });
    expect(ok).toEqual({});
    expect(refused).toBeNull();
  });
});

function runSet(s: LedgerState, id: string, cents: number, at: string) {
  return setShelfPrice(s, id, cents, at);
}
