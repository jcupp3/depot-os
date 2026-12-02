import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { sampleLedger } from '../ledger/sample';
import { emptyLedger } from '../ledger/ledger';
import { BoxSpin, SPIN_FRAMES, frameName } from './BoxSpin';
import { Home, justPulled } from './Home';
import { PhotoGuide } from '../office/PhotoGuide';

const s = sampleLedger();
const box = Object.values(s.products).find((p) => p.kind === 'sealed' && !p.contains)!;
describe('box spin, foil cards and photo guide', () => {
  it('draws a turnable box with a fixed square stage and slider controls', () => {
    const html = renderToString(<BoxSpin p={box} size={240} />);
    expect(html).toContain('role="slider"');
    expect(html).toContain(`aria-valuemax="${SPIN_FRAMES}"`);
    expect(html).toContain('--spin-size:240px');
    expect(html).toContain('Drag to spin');
    expect(html).toContain('spin-box');
  });
  it('with photos it shows only the first frame until it is on screen', () => {
    const frames = Array.from({ length: 24 }, (_, i) => `/p/${frameName(box.sku, i)}`);
    const html = renderToString(<BoxSpin p={box} frames={frames} />);
    expect((html.match(/<img/g) ?? []).length).toBe(1);
    expect(html).toContain('loading="lazy"');
    expect(frameName('PKM-151-BUN', 0)).toBe('PKM-151-BUN-01.jpg');
  });
  it('home has a moving hero, a box of the week, just pulled hits and foil cards', () => {
    const html = renderToString(<Home s={s} go={() => {}} openSealed={() => {}} openSingle={() => {}} />);
    for (const t of ['hero-fx', 'Box of the week', 'Just pulled', 'hit-badge', 'single-card foil']) expect(html).toContain(t);
    expect(justPulled(s).length).toBeGreaterThan(0);
    expect(justPulled(emptyLedger()).length).toBe(0);
  });
  it('an empty shop hides the spotlight and the hits strip', () => {
    const html = renderToString(<Home s={emptyLedger()} go={() => {}} openSealed={() => {}} openSingle={() => {}} />);
    expect(html).not.toContain('Box of the week');
    expect(html).not.toContain('Just pulled');
  });
  it('the staff photo guide covers setup, naming and a local try-out', () => {
    const html = renderToString(<PhotoGuide s={s} run={() => true} />);
    for (const t of ['turntable', 'black backdrop', 'Two soft lights', '24 shots per box', 'Name the files by SKU', 'Try your photos', "aren't uploaded"]) expect(html.replace(/&#x27;/g, "'")).toContain(t);
  });
});
