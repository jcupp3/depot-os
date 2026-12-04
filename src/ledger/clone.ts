// The one way ledger rules copy state. Every rule copies before it changes anything, so the caller's state is
// never touched (ADR-0002). That copy is the right default, and the only one other code ever sees.
//
// The sample builder is the exception: it runs a few hundred rules in a row, and each copy is thrown away as soon as
// the next rule runs. Copying a 130 KB ledger 425 times froze a phone for about 3.5 seconds on a first visit.
// buildInPlace lets one builder function run its rules on a single object it owns. Nothing outside the ledger can
// turn it on (this file is not exported from index.ts), and sample.test.ts proves a build in place equals a build
// with copies, value for value.

let inPlace = 0;

/** A deep copy of ledger state, except inside buildInPlace, where rules work on the object they are given. */
export function clone<T>(v: T): T {
  return inPlace > 0 ? v : structuredClone(v);
}

/**
 * Run a builder whose rules may change their input in place. Only for code that owns the state it starts from and
 * keeps no earlier version: the sample shop builders. The result is copied once at the end, so nothing the
 * builder borrowed (catalog entries, defaults) can be changed through it later.
 */
export function buildInPlace<T>(build: () => T): T {
  inPlace += 1;
  let out: T;
  try {
    out = build();
  } finally {
    inPlace -= 1;
  }
  return inPlace > 0 ? out : structuredClone(out);
}

/**
 * State to run a rule on when the result will be thrown away (a check that an action would work, a preview).
 * Normally rules copy before changing anything, so the state itself is fine. Inside buildInPlace they don't, so this
 * hands them a copy to spoil instead.
 */
export function forTrial<T>(v: T): T {
  return inPlace > 0 ? structuredClone(v) : v;
}
