import '../test/setupDom';
import { act, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, onTestFinished, vi } from 'vitest';
import { emptyLedger } from '../ledger';
import { STORE_KEY, useLedger, type Toast } from '../store';
import { CounterNoticeOutlet, CounterNoticeProvider } from './CounterNotice';

const errorNotice: Toast = { kind: 'error', text: 'Sample card refused.' };

function pageRoot() {
  const box = document.createElement('div');
  document.body.appendChild(box);
  const root = createRoot(box);
  onTestFinished(() => { act(() => root.unmount()); box.remove(); });
  const notices = () => Array.from(box.querySelectorAll('[role]')).filter((node) => node.getAttribute('role') === 'status');
  return { root, box, notices };
}

it('renders one detailed notice in the active terminal and restores the global notice when it closes', () => {
  const { box, root, notices } = pageRoot();
  const render = (terminal: boolean, toast: Toast | null) => act(() => root.render(
    <StrictMode>
      <CounterNoticeProvider toast={toast}>
        <button>Existing focus</button>
        {terminal && <section><CounterNoticeOutlet /><fieldset disabled><button>Decline</button></fieldset></section>}
      </CounterNoticeProvider>
    </StrictMode>,
  ));
  render(false, errorNotice);
  const focus = box.querySelector('button')!;
  focus.focus();
  expect(notices()).toHaveLength(1);
  expect(notices()[0].parentNode).toBe(box);
  render(true, errorNotice);
  expect(notices()).toHaveLength(1);
  const inline = notices()[0];
  expect(inline.parentElement?.className).toBe('counter-notice-outlet');
  expect(box.querySelector('fieldset')?.contains(inline)).toBe(false);
  expect(inline.textContent).toBe(errorNotice.text);
  render(true, { kind: 'error', text: 'A second sample refusal.' });
  expect(notices()).toEqual([inline]);
  expect(inline.textContent).toBe('A second sample refusal.');
  render(false, errorNotice);
  expect(notices()).toHaveLength(1);
  expect(notices()[0].parentNode).toBe(box);
  expect(document.activeElement).toBe(focus);
  render(false, null);
  expect(notices()).toHaveLength(0);
});

it('ignores cleanup of a previous terminal while its replacement is mounted', () => {
  const { box, root, notices } = pageRoot();
  const render = (first: boolean, second: boolean) => act(() => root.render(
    <StrictMode>
      <CounterNoticeProvider toast={errorNotice}>
        {first && <div data-first=""><CounterNoticeOutlet /></div>}
        {second && <div data-second=""><CounterNoticeOutlet /></div>}
      </CounterNoticeProvider>
    </StrictMode>,
  ));
  render(true, false);
  render(true, true);
  expect(box.querySelector('[data-second]')?.contains(notices()[0])).toBe(true);
  render(false, true);
  expect(notices()).toHaveLength(1);
  expect(box.querySelector('[data-second]')?.contains(notices()[0])).toBe(true);
  render(false, false);
  expect(notices()[0].parentNode).toBe(box);
});

it('keeps the existing toast timers when a message is replaced or its terminal closes', () => {
  const original = localStorage.getItem(STORE_KEY);
  localStorage.setItem(STORE_KEY, JSON.stringify(emptyLedger()));
  const { root, box, notices } = pageRoot();
  vi.useFakeTimers();
  try {
    function Sample({ terminal }: { terminal: boolean }) {
      const { toast, setToast } = useLedger();
      return (
        <CounterNoticeProvider toast={toast}>
          <button onClick={() => setToast({ kind: 'ok', text: 'Sample success.' })}>Success</button>
          <button onClick={() => setToast(errorNotice)}>Error</button>
          {terminal && <CounterNoticeOutlet />}
        </CounterNoticeProvider>
      );
    }
    const render = (terminal: boolean) => act(() => root.render(<Sample terminal={terminal} />));
    const tick = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
    render(true);
    const [success, error] = Array.from(box.querySelectorAll('button'));
    act(() => success.click());
    tick(3499);
    expect(notices()[0].textContent).toBe('Sample success.');
    tick(1);
    expect(notices()).toHaveLength(0);
    act(() => success.click());
    tick(1000);
    act(() => error.click());
    tick(2500);
    render(false);
    tick(3499);
    expect(notices()).toHaveLength(1);
    expect(notices()[0].textContent).toBe(errorNotice.text);
    tick(1);
    expect(notices()).toHaveLength(0);
  } finally {
    vi.useRealTimers();
    if (original === null) localStorage.removeItem(STORE_KEY);
    else localStorage.setItem(STORE_KEY, original);
  }
});
