// The four flows ADR-0009 names: checkout, trade-in, Lounge join, close-of-day count.
// Each test starts with an empty browser, so the demo builds a fresh sample shop.
import { expect, test, type Page } from '@playwright/test';
import { expectToast, ledger, officeTab, openOffice, openShop } from './helpers';

type Order = { channel: string; status: string; payment?: { processor: string; amountCents: number } };

type Line = { productId: string; qty: number; unitPriceCents: number; discountCents: number };
type FullOrder = Order & { id: string; number: string; lines: Line[]; taxCents?: number; shippingChargedCents: number; memberId?: string; payment?: { processor: string; amountCents: number; transactionId?: string } };
type Ledger = { orders: Record<string, FullOrder>; products: Record<string, { name: string }>; membership: { plans: Record<string, { priceCents: number | null; active: boolean }> } };

/** What a customer owes on an order: lines less discounts, plus tax and shipping. */
const due = (o: FullOrder) => o.lines.reduce((n, l) => n + l.unitPriceCents * l.qty - l.discountCents, 0) + (o.taxCents ?? 0) + o.shippingChargedCents;

test('checkout: ring up a sale at the counter and charge North (test)', async ({ page }) => {
  await openOffice(page);
  const before = new Set(Object.keys(((await ledger(page)) as Ledger).orders));
  await officeTab(page, /^Sell/);
  await page.getByRole('button', { name: /Mega Evolution Mini Tin/ }).first().click();
  await page.getByRole('button', { name: 'Charge on North' }).click();
  await page.getByRole('button', { name: /^Approve/ }).first().click();
  await expectToast(page, /Approved\. Order \S+ done/);
  // The one order this test made, not any paid sale already in the sample shop.
  const newOrders = async () => Object.values(((await ledger(page)) as Ledger).orders).filter((o) => !before.has(o.id));
  await expect.poll(async () => (await newOrders()).length).toBe(1);
  const s = (await ledger(page)) as Ledger;
  const [o] = await newOrders();
  expect(o.channel).toBe('counter');
  expect(o.status).toBe('paid');
  expect(o.lines).toHaveLength(1);
  expect(s.products[o.lines[0].productId].name).toMatch(/Mega Evolution Mini Tin/);
  expect(o.payment).toMatchObject({ processor: 'north', amountCents: due(o), transactionId: `test_${o.id}` });
  await expect(page.getByText(new RegExp(`Order ${o.number} done`)).first()).toBeVisible();
});

test('trade-in: a shopper sends a list and it reaches the counter', async ({ page }) => {
  await openShop(page);
  await page.getByRole('button', { name: 'Sell to us', exact: true }).first().click();
  await page.getByPlaceholder('Charizard ex').first().fill('Charizard ex');
  await page.getByPlaceholder('151').first().fill('151');
  await page.getByPlaceholder('199/165').first().fill('199/165');
  const before = Object.keys((await ledger(page)).trades).length;
  await page.getByLabel('Your name', { exact: true }).fill('Sam Demo');
  await page.getByRole('button', { name: 'Send my list to the counter' }).click();
  await expect.poll(async () => Object.keys((await ledger(page)).trades).length).toBe(before + 1);
  const trades = (await ledger(page)).trades as Record<string, { name: string; status: string; cards: { card: { name: string } }[] }>;
  const mine = Object.values(trades).find((t) => t.name === 'Sam Demo')!;
  expect(mine.status).toBe('new');
  expect(mine.cards[0].card.name).toBe('Charizard ex');
});

test('Lounge join: a shopper joins and pays the first month on North (test)', async ({ page }) => {
  await openShop(page);
  await page.getByRole('button', { name: 'Lounge', exact: true }).first().click();
  await page.getByPlaceholder('Your name').fill('Sam Demo');
  await page.getByRole('button', { name: /^Join for \$25\.00 a month/ }).click();
  await page.getByRole('button', { name: 'Approve test payment' }).click();
  await expectToast(page, /Welcome to the lounge, Sam/);
  await expect.poll(async () => Object.values((await ledger(page)).customers as Record<string, { name: string; member: boolean }>).some((c) => c.name === 'Sam Demo' && c.member)).toBe(true);
  const s = (await ledger(page)) as Ledger & { customers: Record<string, { id: string; name: string; member: boolean; renewsOn?: string }> };
  const sam = Object.values(s.customers).find((c) => c.name === 'Sam Demo')!;
  expect(sam.member).toBe(true);
  expect(sam.renewsOn).toBeTruthy();
  // The first month: Sam's own dues order, paid on North (test) for exactly the plan's price.
  const plan = Object.values(s.membership.plans).find((p) => p.active)!;
  const dues = Object.values(s.orders).filter((o) => o.memberId === sam.id);
  expect(dues).toHaveLength(1);
  expect(dues[0].channel).toBe('web');
  expect(dues[0].status).toBe('paid');
  expect(due(dues[0])).toBe(plan.priceCents);
  expect(dues[0].payment).toMatchObject({ processor: 'north', amountCents: plan.priceCents, transactionId: `test_${dues[0].id}` });
});

type Close = { date: string; overShortCents: number; countedCashCents: number };

/** Count the drawer to exactly what the sheet expects, close the day, and return the saved close for that shop day. */
async function closeToEven(page: Page, shopDay: string): Promise<{ close: Close; counted: string }> {
  await openOffice(page);
  await officeTab(page, /^Close and staff/);
  const count = page.getByLabel(/Cash counted in the drawer/);
  await count.fill('0');
  const diff = (await page.getByText(/^(Short|Over) \$[\d,.]+\.$|^Even\.$/).first().textContent())!;
  // Start from zero, then count exactly what the sheet expects.
  const counted = diff === 'Even.' ? '0' : diff.replace(/^(Short|Over) \$/, '').replace(/[.,]$/, '').replace(/,/g, '');
  await count.fill(counted);
  await expect(page.getByText('Even.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Close the day', exact: true }).last().click();
  await expectToast(page, /Day closed/);
  const saved = async () => ((await ledger(page)).staff.closes as Close[]).find((c) => c.date === shopDay);
  await expect.poll(saved).toBeTruthy();
  return { close: (await saved())!, counted };
}

test('close-of-day count: count the drawer to even and close the day', async ({ page }) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
  const { close, counted } = await closeToEven(page, today);
  expect(close.overShortCents).toBe(0);
  expect(close.countedCashCents).toBe(Math.round(Number(counted) * 100));
  await expect(page.getByText(/Counted \$[\d,.]+ at .*, even/)).toBeVisible();
});

test('close-of-day count at 8 pm Eastern saves the shop day, not the UTC date', async ({ page }) => {
  // 8 pm on Dec 2 in Pittsburgh is already Dec 3 in UTC.
  await page.clock.setFixedTime(new Date('2026-12-03T01:00:00Z'));
  const { close } = await closeToEven(page, '2026-12-02');
  expect(close.overShortCents).toBe(0);
  expect(((await ledger(page)).staff.closes as Close[]).some((c) => c.date === '2026-12-03')).toBe(false);
});
