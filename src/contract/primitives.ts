// Field types shared by every schema. Money is always integer cents.
import { z } from 'zod';

/** Integer cents. Can be negative (a refund, a reversal, over/short). */
export const Cents = z.number().int();
/** Integer cents, zero or more. */
export const NonNegCents = z.number().int().min(0);
export const PosInt = z.number().int().min(1);
export const NonNegInt = z.number().int().min(0);
/** An id made by the ledger, such as `ord_00a1`, or by an outside system. */
export const Id = z.string().min(1).max(200);
/** A full ISO 8601 timestamp, such as 2026-12-02T18:05:00.000Z. */
export const IsoDateTime = z.iso.datetime({ offset: true });
/** A calendar day, YYYY-MM-DD, in shop time. */
export const IsoDate = z.iso.date();
/** A day or a full timestamp; some older fields hold either. */
export const IsoDay = z.union([IsoDate, IsoDateTime]);
/** Percent, 0 to 100. */
export const Pct = z.number().min(0).max(100);
/** Basis points: 700 = 7%. */
export const Bps = z.number().int().min(0).max(10_000);
