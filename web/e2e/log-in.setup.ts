import { test } from '@playwright/test';
import { type Account, logIn, loginOf } from './accounts.ts';

for (const account of ['user1', 'user2', 'owner1'] satisfies Account[]) {
  test(`log in as ${account}`, async ({ page }) => {
    await logIn(page, account);
    await page.context().storageState({ path: loginOf(account) });
  });
}
