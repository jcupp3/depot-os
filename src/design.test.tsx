// The design bar, checked where a test can check it: text contrast on the shop's colour tokens in
// light and dark, one eyebrow style, one date badge, and no more than one gold button per home section.
// @ts-expect-error: node's fs has no types here; the test runs in node.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { sampleLedger } from './ledger/sample';
import { Home } from './shop/Home';
import { Events } from './shop/Events';

const css: string = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
const block = (sel: RegExp) => css.match(sel)?.[1] ?? '';
const tokens = (b: string) => Object.fromEntries([...b.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
const light = tokens(block(/:root \{([^}]*)\}/));
const dark = { ...light, ...tokens(block(/:root\[data-theme='dark'\] \{([^}]*)\}/)) };
const lum = (h: string) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe('design bar', () => {
  it('text tokens pass 4.5:1 on the surfaces they sit on, in light and dark', () => {
    for (const t of [light, dark])
      for (const fg of ['fg', 'muted', 'gold-ink', 'good', 'warn', 'bad', 'info'])
        for (const bg of ['bg', 'surface']) expect(ratio(t[fg], t[bg]), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    expect(ratio(light['on-gold'], light.gold)).toBeGreaterThanOrEqual(4.5);
  });
  it('tile icon colours pass 3:1 for graphics in both modes', () => {
    const acc = (b: string) => tokens(b);
    const l = acc(block(/(:root \{ --accent-sealed[^}]*)\}/));
    const d = acc(block(/:root\[data-theme='dark'\] \{( --accent-sealed[^}]*)\}/));
    expect(Object.keys(l).length).toBeGreaterThanOrEqual(5);
    for (const [k, v] of Object.entries(l)) if (k.startsWith('accent')) expect(ratio(v, light.surface), k).toBeGreaterThanOrEqual(3);
    for (const [k, v] of Object.entries(d)) if (k.startsWith('accent')) expect(ratio(v, dark.surface), k).toBeGreaterThanOrEqual(3);
  });
  it('one eyebrow style in the stylesheet', () => {
    expect(css.match(/^\.eyebrow \{/gm)?.length).toBe(1);
  });
  it('the shop uses one date badge, not two', () => {
    const s = sampleLedger();
    for (const html of [renderToString(<Home s={s} go={() => {}} openSealed={() => {}} openSingle={() => {}} />), renderToString(<Events s={s} />)]) {
      expect(html).not.toContain('date-chip');
      expect(html).toContain('class="cal');
    }
  });
  it('no home section has more than one gold button', () => {
    const html = renderToString(<Home s={sampleLedger()} go={() => {}} openSealed={() => {}} openSingle={() => {}} />);
    for (const sec of html.split(/<section/).slice(1)) expect((sec.split('</section>')[0].match(/btn[^"]*primary/g) ?? []).length).toBeLessThanOrEqual(1);
  });
});
