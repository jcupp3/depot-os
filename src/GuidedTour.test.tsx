import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { App } from './App';
import { STORE_KEY } from './store';
import { byText, click, key, mount } from './test/harness';

const button = (label: string) => byText('button', label);

describe('guided tour', () => {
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
