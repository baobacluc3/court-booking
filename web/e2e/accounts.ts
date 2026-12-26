import { expect, type Page } from '@playwright/test';

export type Account = 'user1' | 'user2' | 'owner1';

/** The login that log-in.setup.ts saved, for `storageState`. */
export const loginOf = (account: Account) => `test-results/${account}.json`;

/** Rarely needed: the API allows 10 logins a minute. */
export async function logIn(page: Page, account: Account) {
  await page.goto('/login');
  await fillLoginPage(page, account);
}

export async function fillLoginPage(page: Page, account: Account) {
  await page.getByLabel('Email').fill(`${account}@example.com`);
  await page
    .getByLabel('Mật khẩu')
    .fill(process.env.SEED_DEMO_PASSWORD ?? 'demo-dev-password');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
}
