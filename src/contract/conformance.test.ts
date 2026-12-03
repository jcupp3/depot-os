// Compile-time locks between the zod contract and the ledger's interfaces (docs/adr/0005-shared-contract.md).
// If either side changes without the other, `npm run typecheck` fails here.
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import type * as L from '../ledger';
import type { ClientCommandInput, PERMS } from './commands';
import type * as S from './entities';

type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Fits<A, B> = [A] extends [B] ? true : false;
const lock = <T extends true>(_: T) => _;
type I<T extends z.ZodType> = z.infer<T>;

// Entities: exactly the same shape.
lock<Same<I<typeof S.CardInfo>, L.CardInfo>>(true);
lock<Same<I<typeof S.Item>, L.Product>>(true);
lock<Same<I<typeof S.Comps>, L.Comps>>(true);
lock<Same<I<typeof S.Lot>, L.Batch>>(true);
lock<Same<I<typeof S.LotStock>, L.BatchStock>>(true);
lock<Same<I<typeof S.Allocation>, L.Allocation>>(true);
lock<Same<I<typeof S.SaleLine>, L.OrderLine>>(true);
lock<Same<I<typeof S.Tender>, L.Tender>>(true);
lock<Same<I<typeof S.Payment>, L.Payment>>(true);
lock<Same<I<typeof S.Sale>, L.Order>>(true);
lock<Same<I<typeof S.Return>, L.Return>>(true);
lock<Same<I<typeof S.TradeCard>, L.TradeCard>>(true);
lock<Same<I<typeof S.TradeIn>, L.TradeRequest>>(true);
lock<Same<I<typeof S.LotHit>, L.LotHit>>(true);
lock<Same<I<typeof S.LotBulk>, L.LotBulk>>(true);
lock<Same<I<typeof S.BuyLot>, L.BuyLot>>(true);
lock<Same<I<typeof S.Consent>, L.Consent>>(true);
lock<Same<I<typeof S.Customer>, L.Customer>>(true);
lock<Same<I<typeof S.MemberPlan>, L.MemberPlan>>(true);
lock<Same<I<typeof S.EventEntry>, L.EventEntry>>(true);
lock<Same<I<typeof S.Pairing>, L.Pairing>>(true);
lock<Same<I<typeof S.EventRound>, L.EventRound>>(true);
lock<Same<I<typeof S.StoreEvent>, L.StoreEvent>>(true);
lock<Same<I<typeof S.Show>, L.Show>>(true);
lock<Same<I<typeof S.Payout>, L.Payout>>(true);
lock<Same<I<typeof S.GiftCard>, L.GiftCard>>(true);
lock<Same<I<typeof S.Layaway>, L.Layaway>>(true);
lock<Same<I<typeof S.ConsignmentSale>, L.ConsignmentSale>>(true);
lock<Same<I<typeof S.DayClose>, L.DayClose>>(true);
lock<Same<I<typeof S.LogEntry>, L.LogEntry>>(true);
lock<Same<I<typeof S.StaffPublic>, Omit<L.StaffMember, 'pinHash'>>>(true);
// Subtypes fit their parent.
lock<Fits<I<typeof S.Slab>, L.Product>>(true);
lock<Fits<I<typeof S.Single>, L.Product>>(true);

// Client command inputs: whatever a client may send is a valid ledger input.
lock<Fits<ClientCommandInput<'product.add'>, L.CommandInputs['product.add']>>(true);
lock<Fits<ClientCommandInput<'product.setPrice'>, L.CommandInputs['product.setPrice']>>(true);
lock<Fits<ClientCommandInput<'stock.receive'>, L.CommandInputs['stock.receive']>>(true);
lock<Fits<ClientCommandInput<'order.create'>, L.CommandInputs['order.create']>>(true);
lock<Fits<ClientCommandInput<'order.pay'>, L.CommandInputs['order.pay']>>(true);
lock<Fits<ClientCommandInput<'order.cancel'>, L.CommandInputs['order.cancel']>>(true);
lock<Fits<ClientCommandInput<'trade.request'>, L.CommandInputs['trade.request']>>(true);
lock<Fits<ClientCommandInput<'lot.create'>, L.CommandInputs['lot.create']>>(true);
lock<Fits<ClientCommandInput<'lot.fromTrade'>, L.CommandInputs['lot.fromTrade']>>(true);
lock<Fits<ClientCommandInput<'lot.update'>, L.CommandInputs['lot.update']>>(true);
lock<Fits<ClientCommandInput<'lot.receive'>, L.CommandInputs['lot.receive']>>(true);
lock<Fits<ClientCommandInput<'card.buy'>, L.CommandInputs['card.buy']>>(true);
lock<Fits<ClientCommandInput<'show.create'>, L.CommandInputs['show.create']>>(true);
lock<Fits<ClientCommandInput<'show.reserve'>, L.CommandInputs['show.reserve']>>(true);
lock<Fits<ClientCommandInput<'show.release'>, L.CommandInputs['show.release']>>(true);
lock<Fits<ClientCommandInput<'lounge.join'>, L.CommandInputs['lounge.startJoin']>>(true);
lock<Fits<ClientCommandInput<'day.close'>, L.CommandInputs['day.close']>>(true);
lock<Fits<ClientCommandInput<'day.setFloat'>, L.CommandInputs['day.setFloat']>>(true);
lock<Fits<ClientCommandInput<'ledger.apply'>, L.CommandInputs['ledger.apply']>>(true);
lock<Same<(typeof PERMS)[number], L.Perm>>(true);

describe('contract conformance', () => {
  it('is checked by the compiler', () => {
    expect(true).toBe(true);
  });
});
