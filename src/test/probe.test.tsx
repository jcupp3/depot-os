// Dev helper: PROBE="a#0>b#0" prints the page text, buttons and fields after those clicks. Skipped unless PROBE is set.
import { it } from 'vitest';
import { click, inputs, keyed, mount, problems, text, toast, type, pick } from './harness';

const env = (globalThis as { process?: { env: Record<string, string> } }).process?.env ?? {};
it.skipIf(!env.PROBE)('probe', async () => {
  mount();
  for (const step of env.PROBE.split('>')) {
    if (step.startsWith('type:')) {
      const [, i, v] = step.split(':');
      type(inputs()[Number(i)], v);
    } else if (step.startsWith('pick:')) {
      const [, i, v] = step.split(':');
      pick(inputs()[Number(i)], v);
    } else {
      const b = keyed().get(step);
      if (!b) throw new Error(`no button ${step}`);
      click(b);
    }
  }
  const fs = await import('node:fs' as string);
  const f = inputs().map((e: any, i: number) => `${i}:${e.localName}${e.type ? '/' + e.type : ''}[${e.getAttribute('placeholder') ?? e.getAttribute('aria-label') ?? ''}]=${e.value}${e.localName === 'select' ? ' {' + [...e.childNodes].filter((o: any) => o.localName === 'option').map((o: any) => o.getAttribute('value')).slice(0, 12).join(',') + '}' : ''}`);
  fs.writeFileSync(env.PROBE_OUT, `TOAST ${JSON.stringify(toast())}\nPROBLEMS ${problems.join('\n')}\n\nTEXT\n${text().slice(0, Number(env.PROBE_LEN ?? 4000))}\n\nBUTTONS\n${[...keyed().keys()].join(' | ')}\n\nFIELDS\n${f.join('\n')}\n`);
});
