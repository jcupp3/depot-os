import { expect, type Page } from '@playwright/test';

/** The demo ledger the page saved, read straight from the browser. */
export async function ledger(page: Page) {
  return page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('depot-os-demo'));
    return key ? JSON.parse(localStorage.getItem(key)!) : null;
  });
}

export async function openShop(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'The Shelf', exact: true }).first().click();
}

export async function openOffice(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Back office', exact: true }).first().click();
}

/** A back office tab in the side menu (on a phone the same tabs sit in the top strip). */
export async function officeTab(page: Page, name: RegExp) {
  await page.locator('.side').getByRole('button', { name }).first().click();
}

/** The toast after an action, which says whether it went through. */
export async function expectToast(page: Page, text: RegExp) {
  await expect(page.getByText(text).first()).toBeVisible();
}
