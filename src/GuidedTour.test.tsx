import './test/setupDom';
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { App } from './App';
import { STORE_KEY } from './store';
import { byText, click, key, mount } from './test/harness';
import { useGuidedTour } from './GuidedTour';
import type { Route } from './navigation';

const button = (label: string) => byText('button', label);

function tourPage(initiallyAvailable: boolean) {
  const preference = 'depot-guided-tour-seen';
  const original = localStorage.getItem(preference);
  localStorage.removeItem(preference);
  const box = document.createElement('div');
  document.body.appendChild(box);
  const root = createRoot(box);
  const navigated = vi.fn();
  function Tour({ available }: { available: boolean }) {
    const [route, setRoute] = useState<Route>({ mode: 'shelf', tab: 'home' });
    const tour = useGuidedTour(route, (next) => { navigated(next); setRoute(next); }, available);
    return <>{tour.launcher}{tour.panel}</>;
  }
  const render = (available: boolean) => act(() => root.render(<Tour available={available} />));
  const press = (name: string) => {
    const match = Array.from(box.querySelectorAll('button')).find((b) => b.textContent === name);
    if (!match) throw new Error(`Missing tour control ${name}`);
    act(() => match.click());
  };
  render(initiallyAvailable);
  onTestFinished(() => {
    act(() => root.unmount());
    box.remove();
    if (original === null) localStorage.removeItem(preference);
    else localStorage.setItem(preference, original);
  });
  return { box, render, press, navigated, preference };
}

describe('guided tour', () => {
  it('waits for access without changing the first-visit preference or navigating to staff screens', () => {
    const page = tourPage(false);
    expect(page.box.textContent).toBe('');
    expect(page.navigated).not.toHaveBeenCalled();
    expect(localStorage.getItem(page.preference)).toBeNull();
    page.render(true);
    expect(page.box.textContent).toContain('Tour the back office?');
    page.press('Start tour');
    expect(page.navigated).toHaveBeenCalledWith({ mode: 'office', nav: { section: 'today' } });
    expect(page.box.textContent).toContain('Start with Today');
    page.render(false);
    expect(page.box.textContent).toBe('');
    page.render(true);
    expect(page.box.textContent).toBe('Shop tour');
    expect(page.navigated).toHaveBeenCalledTimes(1);
  });

  it('disconnects a missing-target observer when access ends or the office fails to appear', () => {
    const observe = vi.fn();
    const disconnect = vi.fn();
    vi.useFakeTimers();
    vi.stubGlobal('MutationObserver', class { observe = observe; disconnect = disconnect; });
    try {
      const page = tourPage(true);
      page.press('Start tour');
      expect(observe).toHaveBeenCalledTimes(1);
      page.render(false);
      expect(disconnect).toHaveBeenCalledTimes(1);
      page.render(true);
      page.press('Shop tour');
      expect(observe).toHaveBeenCalledTimes(2);
      act(() => { vi.advanceTimersByTime(10_000); });
      expect(disconnect).toHaveBeenCalledTimes(2);
      expect(page.box.textContent).toContain('Close tour');
      page.press('Close tour');
      expect(disconnect).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('visits the four screens and leaves the shop ledger intact', () => {
    mount();
    const before = localStorage.getItem(STORE_KEY);
    expect(before).toBeTruthy();
    click(button('Start tour'));
    expect(byText('h1', 'Today')).toBeTruthy();
    click(button('Next'));
    expect(button('Plan a show')).toBeTruthy();
    click(button('Next'));
    expect(byText('h2', 'Ask Depot')).toBeTruthy();
    click(button('Next'));
    expect(byText('h2', 'Waiting for your tap')).toBeTruthy();
    click(button('Finish tour'));
    expect(document.activeElement).toBe(button('Shop tour'));
    expect(localStorage.getItem(STORE_KEY)).toBe(before);
  });

  it('remembers dismissal, supports replay and closes with Escape', () => {
    mount();
    click(button('Skip tour'));
    expect(renderToStaticMarkup(<App />)).not.toContain('Tour the back office?');
    click(button('Shop tour'));
    expect(document.activeElement).toBe(byText('h2', 'Start with Today'));
    key(document.activeElement, 'Escape');
    expect(document.activeElement).toBe(button('Shop tour'));
    expect(button('Close tour')).toBeFalsy();
  });

  it('continues to work when the browser refuses to save a preference', () => {
    mount();
    const write = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('Storage unavailable');
    });
    try {
      click(button('Start tour'));
      click(button('Close tour'));
      expect(button('Shop tour')).toBeTruthy();
    } finally {
      write.mockRestore();
    }
  });

  it('ends the tour when the visitor leaves its route and stays closed on return', () => {
    mount();
    click(button('Start tour'));
    click(button('The Shelf'));
    expect(button('Close tour')).toBeFalsy();
    click(button('Back office'));
    expect(byText('h1', 'Today')).toBeTruthy();
    expect(byText('h2', 'Start with Today')).toBeFalsy();
    expect(button('Shop tour')).toBeTruthy();
  });
});
