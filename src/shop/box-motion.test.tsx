import '../test/setupDom';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Product } from '../ledger';
import { MiniEvent } from '../test/miniDom';
import { BoxSpin, SPIN_FRAMES } from './BoxSpin';

const product: Product = { id: 'box', sku: 'BOX', name: 'Sample box', kind: 'sealed', active: true, shelfPriceCents: 100 };
let root: Root | undefined;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
});
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function preference(initial: boolean) {
  type Listener = (event: { matches: boolean }) => void;
  const listeners = new Set<Listener>();
  const media = {
    matches: initial,
    addEventListener: (_event: string, fn: Listener) => listeners.add(fn),
    removeEventListener: (_event: string, fn: Listener) => listeners.delete(fn),
  };
  vi.stubGlobal('matchMedia', (query: string) => {
    expect(query).toBe('(prefers-reduced-motion: reduce)');
    return media;
  });
  return {
    listeners,
    change(matches: boolean) {
      media.matches = matches;
      act(() => listeners.forEach((fn) => fn({ matches })));
    },
  };
}

function viewer() {
  const box = document.createElement('div');
  root = createRoot(box);
  act(() => root!.render(<BoxSpin p={product} />));
  const slider = box.querySelector('[aria-valuenow]')!;
  const send = (event: MiniEvent) => act(() => { slider.dispatchEvent(event as unknown as Event); });
  return {
    frame: () => Number(slider.getAttribute('aria-valuenow')),
    arrow: (key: string) => send(new MiniEvent('keydown', { key })),
    pointer: (type: string, clientX: number) => send(Object.assign(new MiniEvent(type), { clientX, pointerId: 1 })),
  };
}

const advance = (ticks: number) => act(() => { vi.advanceTimersByTime(70 * ticks); });

it('stops at the current view when reduced motion is turned on during the preview', () => {
  const media = preference(false);
  const box = viewer();
  advance(3);
  expect(box.frame()).toBe(4);
  media.change(true);
  expect(vi.getTimerCount()).toBe(0);
  expect(media.listeners.size).toBe(0);
  advance(5);
  expect(box.frame()).toBe(4);
  media.change(false);
  advance(5);
  expect(box.frame()).toBe(4);
});

it('keeps the first view still under reduced motion and allows manual arrows and drag', () => {
  const media = preference(true);
  const box = viewer();
  expect(vi.getTimerCount()).toBe(0);
  advance(2);
  expect(box.frame()).toBe(1);
  box.arrow('ArrowLeft');
  expect(box.frame()).toBe(SPIN_FRAMES);
  box.pointer('pointerdown', 100);
  box.pointer('pointermove', 76);
  box.pointer('pointerup', 76);
  expect(box.frame()).toBe(2);
  media.change(false);
  advance(3);
  expect(box.frame()).toBe(2);
});

it('removes the active timer and preference listener when the viewer unmounts', () => {
  const media = preference(false);
  viewer();
  expect(media.listeners.size).toBe(1);
  expect(vi.getTimerCount()).toBe(1);
  act(() => root!.unmount());
  root = undefined;
  expect(media.listeners.size).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
});

it('finishes one turn and releases the preference listener', () => {
  const media = preference(false);
  const box = viewer();
  advance(SPIN_FRAMES);
  expect(box.frame()).toBe(1);
  expect(media.listeners.size).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
});

it('supports manual rotation when the browser has no media query API', () => {
  vi.stubGlobal('matchMedia', undefined);
  const box = viewer();
  advance(1);
  expect(box.frame()).toBe(2);
  box.arrow('ArrowRight');
  expect(box.frame()).toBe(3);
  expect(vi.getTimerCount()).toBe(0);
});
