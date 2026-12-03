import '../test/setupDom';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { emptyLedger, type TradeRequest } from '../ledger';
import { TradeRequests } from './Trades';

function fixture(id: string, rows: number): TradeRequest {
  return {
    id, number: id, name: 'Sample Collector', file: id + '.csv', status: 'new', at: '2026-12-02T15:00:00Z',
    cards: Array.from({ length: rows }, (_, index) => ({
      card: { name: 'Demo Card ' + (index + 1), game: 'Pokémon', set: 'Demo set', number: String(index + 1) },
      qty: index === 0 ? 2 : index === rows - 1 ? 3 : 1,
      estimate: index === 0 || index === rows - 1 ? { cashCents: 10200, creditCents: 12000, marketCents: 15000 } : undefined,
    })),
  };
}

const matchingButtons = (el: Element, label: string) =>
  Array.from(el.querySelectorAll('button')).filter(button => button.textContent === label);

it('previews 40 spreadsheet rows and shows the full request without changing the offer or the list', () => {
  const s = emptyLedger();
  s.trades.collection = fixture('collection', 200);
  s.trades.small = fixture('small', 40);
  const filename = 'SampleLeagueCollection'.repeat(5) + '.csv';
  const longName = 'AnUnbrokenSampleCardName'.repeat(5);
  s.trades.collection.file = filename;
  s.trades.collection.cards[36].card.name = longName;
  const original = JSON.stringify(s.trades);
  const onPrice = vi.fn();
  const box = document.createElement('div');
  document.body.appendChild(box);
  const root = createRoot(box);
  try {
    act(() => root.render(<TradeRequests s={s} run={() => true} onLot={() => {}} onPrice={onPrice} />));
    const [large, small] = Array.from(box.querySelectorAll('article'));
    const [toggle] = matchingButtons(large, 'Show all');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(large.textContent).toContain('40 of 200 rows');
    expect(large.textContent).toContain(filename);
    expect(large.textContent).toContain(longName);
    expect(large.textContent).toContain('2 × Demo Card 1');
    expect(large.textContent).toContain('Per card · $102.00 cash or $120.00 credit');
    expect(large.textContent).toContain('Needs a price');
    const total = 'Rough total for 5 of 203 cards: $510.00 cash or $600.00 credit';
    expect(large.textContent).toContain(total);
    expect(matchingButtons(large, 'Price it')).toHaveLength(40);
    expect(matchingButtons(small, 'Show all')).toHaveLength(0);

    toggle.focus();
    act(() => toggle.click());
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(matchingButtons(large, 'Show fewer')[0]);
    expect(large.textContent).toContain('200 of 200 rows');
    expect(large.textContent).toContain('3 × Demo Card 200');
    expect(large.textContent).toContain(total);
    const all = matchingButtons(large, 'Price it');
    expect(all).toHaveLength(200);
    expect(all[199].getAttribute('aria-label')).toBe('Price it, row 200, Demo Card 200 200');
    act(() => all[199].click());
    expect(onPrice).toHaveBeenCalledWith({ card: s.trades.collection.cards[199].card, customerId: undefined, marketCents: 15000 });
    act(() => matchingButtons(large, 'Show fewer')[0].click());
    expect(document.activeElement).toBe(matchingButtons(large, 'Show all')[0]);
    expect(matchingButtons(large, 'Price it')).toHaveLength(40);
    expect(large.textContent).toContain(total);
    expect(JSON.stringify(s.trades)).toBe(original);
  } finally {
    act(() => root.unmount());
    box.remove();
  }
});
