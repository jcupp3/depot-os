// The four flows ADR-0009 names: checkout, trade-in, Lounge join, close-of-day count.
// Each test starts with an empty browser, so the demo builds a fresh sample shop.
import { expect, test } from '@playwright/test';
import { expectToast, ledger, officeTab, openOffice, openShop } from './helpers';

type Order = { channel: string; status: string; payment?: { processor: string; amountCents: number } };

test('checkout: ring up a sale at the counter and charge North (test)', async ({ page }) => {
  await openOffice(page);
  const before = Object.values((await ledger(page)).orders as Record<string, Order>).filter((o) => o.channel === 'counter').length;
  await officeTab(page, /^Sell/);
  await page.getByRole('button', { name: /Mega Evolution Mini Tin/ }).first().click();
  await page.getByRole('button', { name: 'Charge on North' }).click();
  await page.getByRole('button', { name: /^Approve/ }).first().click();
  await expectToast(page, /Approved\. Order \S+ done/);
  const counterOrders = async () => Object.values((await ledger(page)).orders as Record<string, Order>).filter((o) => o.channel === 'counter');
  await expect.poll(async () => (await counterOrders()).length).toBe(before + 1);
  const counter = await counterOrders();
  const paid = counter.filter((o) => o.status === 'paid' && o.payment?.amountCents);
  expect(paid.length).toBeGreaterThan(0);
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
  const customers = Object.values((await ledger(page)).customers as Record<string, { name: string; member: boolean; renewsOn?: string }>);
  const sam = customers.find((c) => c.name === 'Sam Demo')!;
  expect(sam.member).toBe(true);
  expect(sam.renewsOn).toBeTruthy();
});

test('close-of-day count: count the drawer to even and close the day', async ({ page }) => {
  await openOffice(page);
  await officeTab(page, /^Close and staff/);
  const count = page.getByLabel(/Cash counted in the drawer/);
  await count.fill('0');
  const diff = (await page.getByText(/^(Short|Over) \$[\d,.]+\.$|^Even\.$/).first().textContent())!;
  // Start from zero, then count exactly what the sheet expects.
  const expected = diff === 'Even.' ? '0' : diff.replace(/^(Short|Over) \$/, '').replace(/[.,]$/, '').replace(/,/g, '');
  await count.fill(expected);
  await expect(page.getByText('Even.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Close the day', exact: true }).last().click();
  await expectToast(page, /Day closed/);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
  type Close = { date: string; overShortCents: number; countedCashCents: number };
  const todays = async () => ((await ledger(page)).staff.closes as Close[]).find((c) => c.date === today);
  await expect.poll(todays).toBeTruthy();
  const close = (await todays())!;
  expect(close.overShortCents).toBe(0);
  expect(close.countedCashCents).toBe(Math.round(Number(expected) * 100));
  await expect(page.getByText(/Counted \$[\d,.]+ at .*, even/)).toBeVisible();
});
