// src/ledger/recorded.ts lists every ledger write function for the shared ledger (ADR-0010). A write function
// left off the list would be refused on the server, so this fails until `node scripts/ledger-writes.mjs` is run.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS build script without types
import { generate, scan } from '../scripts/ledger-writes.mjs';

describe('shared ledger write list', () => {
  it('src/ledger/recorded.ts is current with the ledger', () => {
    expect(readFileSync(new URL('../src/ledger/recorded.ts', import.meta.url), 'utf8')).toBe(generate(scan()));
  });
});
