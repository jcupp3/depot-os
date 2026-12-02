import { describe, expect, it } from 'vitest';
import indexHtml from '../index.html?raw';
import { renderToString } from 'react-dom/server';
import { sampleLedger } from './ledger/sample';
import { emptyLedger } from './ledger/ledger';
import { App } from './App';
import { Home } from './shop/Home';
import { Events } from './shop/Events';
import { SinglesCase } from './shop/SinglesCase';
import { storeJsonLd, TAB_TITLES } from './shop/storeInfo';

const s = sampleLedger();
const noop = () => {};

describe('the shop site', () => {
  it('opens on the home page with every section', () => {
    const html = renderToString(<App />);
    expect(html).toContain('Best sellers');
    for (const t of ['Home', 'Sealed', 'Singles &amp; slabs', 'Events']) expect(html).toContain(t);
  });
  it('home shows sealed, singles, events, lounge and hours', () => {
    const html = renderToString(<Home s={s} go={noop} openSealed={noop} openSingle={noop} />);
    for (const t of ['Best sellers', 'In the case', 'Coming up', 'The Lounge', 'Visit us', 'Address coming soon', 'Phone coming soon', 'Closed']) expect(html).toContain(t);
    expect(html).not.toContain('Wren');
  });
  it('an empty shop shows clean empty states, not blank pages', () => {
    const e = emptyLedger();
    const home = renderToString(<Home s={e} go={noop} openSealed={noop} openSingle={noop} />);
    expect(home).toContain('between restocks');
    expect(home).toContain('being restocked');
    expect(renderToString(<Events s={e} />)).toContain('No live shows on the calendar yet');
    expect(renderToString(<SinglesCase s={e} run={() => true} shopperId={null} />)).toContain('The case is being restocked');
  });
  it('events lists the planned Whatnot shows and the shop events with seats', () => {
    const html = renderToString(<Events s={s} run={() => true} shopperId={null} />);
    expect(html).toContain('Live on Whatnot');
    expect(html).toContain('In the shop');
    expect(html).toContain('Pokémon prerelease');
    expect(html).toContain('seats left');
    expect(html).toContain('Save a seat');
    expect(html).toContain('for lounge members');
  });
  it('with no shop events, the weekly nights show instead', () => {
    expect(renderToString(<Events s={emptyLedger()} />)).toContain('Trade night');
  });
  it('a single opened from home lands open in the case', () => {
    const pid = Object.values(s.products).find((p) => p.kind === 'graded')!.id;
    expect(renderToString(<SinglesCase s={s} run={() => true} shopperId={null} initialOpen={pid} />)).toContain('Pay now, pick up in store');
  });
  it('the page head matches the shop facts the site uses', () => {
    const head = indexHtml;
    const m = head.match(/<script type="application\/ld\+json">(.*?)<\/script>/);
    expect(JSON.parse(m![1])).toEqual(storeJsonLd());
    expect(head).toContain(`<title>${TAB_TITLES.home}</title>`);
    expect(head).toContain('name="description"');
    expect(head).not.toContain('Wren');
  });
});

import { siteCheck } from './ledger/siteCheck';
describe('website check in the back office', () => {
  it('flags sold-out sealed and singles with no market price', () => {
    const c = siteCheck(s);
    for (const p of c.soldOutSealed) expect(p.kind).toBe('sealed');
    for (const p of c.noMarket) expect(p.kind).not.toBe('sealed');
    const bare = siteCheck(emptyLedger());
    expect(bare.soldOutSealed.length + bare.noMarket.length + bare.noDescription.length).toBe(0);
  });
});

import { SellCards } from './shop/SellCards';
import { TradeRequests } from './office/Trades';
import { TrackPickup } from './shop/Home';
describe('sell to us and trade-ins', () => {
  it('sell page renders with a card form', () => {
    const html = renderToString(<SellCards s={s} run={() => true} shopperId={null} />);
    expect(html).toContain('Sell or trade your cards');
    expect(html).toContain('Send my list to the counter');
  });
  it('back office lists the sample requests, and an empty shop says so', () => {
    expect(renderToString(<TradeRequests s={s} run={() => true} onPrice={noop} onLot={noop} />)).toContain('Priya S.');
    expect(renderToString(<TradeRequests s={emptyLedger()} run={() => true} onPrice={noop} onLot={noop} />)).toContain('No trade-in requests yet');
  });
  it('pickup lookup renders', () => {
    expect(renderToString(<TrackPickup s={s} />)).toContain('Check a pickup');
  });
});
