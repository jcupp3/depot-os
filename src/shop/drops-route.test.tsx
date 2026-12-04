import '../test/setupDom';
import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { AppShell } from '../AppShell';
import { emptyLedger } from '../ledger';
import { STORE_KEY } from '../store';
import type { Drops } from './Drops';

it('passes the current ledger and shopper to the Drop Desk only on its route', () => {
  const previous = localStorage.getItem(STORE_KEY);
  const state = emptyLedger();
  localStorage.setItem(STORE_KEY, JSON.stringify(state));
  const dropDesk = vi.fn((props: ComponentProps<typeof Drops>) => {
    expect(props.s).toEqual(state);
    expect(props.shopperId).toBeNull();
    expect(typeof props.run).toBe('function');
    return <main>Drop Desk route</main>;
  });
  const shell = <AppShell Office={() => null} SellCards={() => <main>Trade-in route</main>} Drops={dropDesk} />;
  try {
    vi.stubGlobal('location', { hash: '#/shop/sell' });
    expect(renderToStaticMarkup(shell)).toContain('Trade-in route');
    expect(dropDesk).not.toHaveBeenCalled();
    vi.stubGlobal('location', { hash: '#/shop/drops' });
    expect(renderToStaticMarkup(shell)).toContain('Drop Desk route');
    expect(dropDesk).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
    if (previous === null) localStorage.removeItem(STORE_KEY);
    else localStorage.setItem(STORE_KEY, previous);
  }
});

