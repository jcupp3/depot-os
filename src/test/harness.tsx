// Mount the whole demo on the stand-in DOM and drive it like a person would: click, type, pick.
/* eslint-disable @typescript-eslint/no-explicit-any */
import './setupDom';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { App } from '../App';
import { STORE_KEY } from '../store';
import { MiniElement, MiniEvent } from './miniDom';

export const problems: string[] = [];
const realError = console.error;
console.error = (...a: any[]) => {
  const t = a.map((x) => (x instanceof Error ? `${x.message}\n${x.stack?.split('\n').slice(0, 4).join('\n')}` : String(x))).join(' ');
  if (/not wrapped in act|act\(\.\.\.\)/.test(t)) return;
  problems.push(t.slice(0, 600));
};
export const restoreConsole = () => (console.error = realError);

let root: Root | null = null;
let box: any = null;

let seed: string | null = null;
/** Mount a fresh copy of the demo. The sample shop is built once and reloaded from storage after that. */
export function mount(opts: { fresh?: boolean } = {}) {
  if (root) act(() => root!.unmount());
  if (box) box.remove();
  const ls = (globalThis as any).localStorage;
  if (seed && !opts.fresh) {
    ls.clear();
    ls.setItem(STORE_KEY, seed);
  } else ls.clear();
  box = (globalThis as any).document.createElement('div');
  (globalThis as any).document.body.appendChild(box);
  root = createRoot(box, {
    onUncaughtError: (e: any) => problems.push(`UNCAUGHT ${e?.message ?? e}\n${String(e?.stack ?? '').split('\n').slice(0, 5).join('\n')}`),
    onRecoverableError: (e: any) => problems.push(`RECOVERABLE ${e?.message ?? e}`),
  });
  act(() => root!.render(<App />));
  if (!seed) seed = ls.getItem(STORE_KEY);
  return box as MiniElement;
}

export const page = () => box as MiniElement;

export function walk(n: any, f: (e: any) => void) {
  for (const c of n.childNodes) {
    if (c.nodeType === 1) {
      f(c);
      walk(c, f);
    }
  }
}

export const text = (n: any = box) => String(n.textContent).replace(/\s+/g, ' ').trim();
export const label = (b: any) => (text(b) || b.getAttribute('aria-label') || b.getAttribute('title') || '?').slice(0, 60);

export function buttons(n: any = box): any[] {
  const out: any[] = [];
  walk(n, (e) => {
    if (e.localName === 'button' && !e.disabled) out.push(e);
  });
  return out;
}

/** Buttons in the page chrome: the top bar, the shop nav and the back office side nav. */
export function isChrome(b: any) {
  for (let n = b; n; n = n.parentNode) if (n.classList?.contains('topbar') || n.classList?.contains('shop-nav') || n.classList?.contains('side')) return true;
  return false;
}

/** Buttons keyed "label#n", n counting buttons with the same label in page order. */
export function keyed(n: any = box): Map<string, any> {
  const seen = new Map<string, number>();
  const m = new Map<string, any>();
  for (const b of buttons(n)) {
    const l = label(b);
    const i = seen.get(l) ?? 0;
    seen.set(l, i + 1);
    m.set(`${l}#${i}`, b);
  }
  return m;
}

export function find(sel: (e: any) => boolean, n: any = box): any {
  let hit: any = null;
  walk(n, (e) => {
    if (!hit && sel(e)) hit = e;
  });
  return hit;
}

export const byText = (tag: string, t: string | RegExp) => find((e) => e.localName === tag && (typeof t === 'string' ? text(e) === t : t.test(text(e))));

export function click(el: any) {
  if (!el) throw new Error('nothing to click');
  act(() => {
    const ok = el.dispatchEvent(new MiniEvent('click'));
    if (ok && el.localName === 'button' && el.type === 'submit') {
      let f = el.parentNode;
      while (f && f.localName !== 'form') f = f.parentNode;
      if (f) f.dispatchEvent(new MiniEvent('submit'));
    }
  });
}

const setValue = Object.getOwnPropertyDescriptor(MiniElement.prototype, 'value')!.set!;
export function type(el: any, v: string) {
  if (!el) throw new Error('no field to type in');
  act(() => {
    setValue.call(el, v);
    el.dispatchEvent(new MiniEvent('input'));
    el.dispatchEvent(new MiniEvent('change'));
  });
}

export function pick(el: any, v: string) {
  if (!el) throw new Error('no list to pick from');
  act(() => {
    setValue.call(el, v);
    el.dispatchEvent(new MiniEvent('change'));
  });
}

export function key(el: any, k: string) {
  act(() => {
    el.dispatchEvent(new MiniEvent('keydown', { key: k }));
  });
}

export function toast(): { kind: string; text: string } | null {
  const t = find((e) => e.classList?.contains('toast'));
  return t ? { kind: t.classList.contains('error') ? 'error' : 'ok', text: text(t) } : null;
}

export const inputs = (n: any = box) => {
  const out: any[] = [];
  walk(n, (e) => {
    if (['input', 'select', 'textarea'].includes(e.localName)) out.push(e);
  });
  return out;
};
