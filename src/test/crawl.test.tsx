// Presses every button the demo shows, a few levels deep, from a fresh sample shop each time.
// Fails on anything that throws or that React reports as an error. Writes what it saw to CRAWL_OUT if set.
import { it, expect } from 'vitest';
import { click, isChrome, keyed, mount, problems, toast } from './harness';

const MAX_DEPTH = Number((globalThis as { process?: { env: Record<string, string> } }).process?.env.CRAWL_DEPTH ?? 2);

it('every button in the demo can be pressed without breaking', async () => {
  const log: string[] = [];
  const broken: string[] = [];
  const seenPages = new Set<string>();
  let clicks = 0;
  const replay = (path: string[]) => {
    mount();
    for (const k of path) {
      const b = keyed().get(k);
      if (!b) return false;
      click(b);
    }
    return true;
  };
  const queue: string[][] = [[]];
  while (queue.length) {
    const path = queue.shift()!;
    if (!replay(path)) continue;
    const here = keyed();
    const sig = [...here.keys()].sort().join('|');
    if (seenPages.has(sig)) continue;
    seenPages.add(sig);
    const before = new Set(here.keys());
    for (const [k, el] of here) {
      if (path.length > 0 && (path.includes(k) || isChrome(el))) continue;
      const p0 = problems.length;
      let err = '';
      try {
        replay(path);
        const b = keyed().get(k);
        if (!b) continue;
        click(b);
        clicks++;
      } catch (e) {
        err = e instanceof Error ? e.message : String(e);
      }
      const t = toast();
      const where = [...path, k].join(' > ');
      if (err || problems.length > p0) broken.push(`${where}\n  ${err || problems.slice(p0).join('\n  ')}`);
      if (t?.kind === 'error') log.push(`REFUSED ${where} :: ${t.text}`);
      if (path.length + 1 < MAX_DEPTH) {
        const after = keyed();
        const fresh = [...after.keys()].some((x) => !before.has(x));
        if (fresh) queue.push([...path, k]);
      }
    }
  }
  const out = (globalThis as { process?: { env: Record<string, string> } }).process?.env.CRAWL_OUT;
  if (out) {
    const fs = await import('node:fs' as string);
    fs.writeFileSync(out, `clicks ${clicks}, pages ${seenPages.size}\n\nBROKEN\n${broken.join('\n')}\n\nREFUSED\n${log.join('\n')}\n`);
  }
  expect(broken).toEqual([]);
}, 600_000);
