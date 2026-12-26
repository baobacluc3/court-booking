import { expect, test } from '@playwright/test';
import { logIn, loginOf } from './accounts.ts';

// The first two tests use up a login, so they make their own.

test('three tabs stay logged in when the access token expires', async ({
  context,
  page,
}) => {
  await logIn(page, 'user1');
  const tabs = [page, await context.newPage(), await context.newPage()];
  const refreshes: number[] = [];
  context.on('response', (response) => {
    if (response.url().endsWith('/auth/refresh')) {
      refreshes.push(response.status());
    }
  });

  // Twice: if the first round had ended the login, the second would show it.
  for (let round = 1; round <= 2; round++) {
    await context.clearCookies({ name: 'access_token' });
    await Promise.all(tabs.map((tab) => tab.goto('/')));

    for (const tab of tabs) {
      await expect(tab.getByText('Khách 1')).toBeVisible();
    }
  }
  // A 401 would mean that two tabs sent the same refresh token.
  expect(new Set(refreshes)).toEqual(new Set([204]));
});

test('a logout in one tab logs out the others', async ({ context, page }) => {
  await logIn(page, 'user1');
  const other = await context.newPage();
  await other.goto('/');
  await expect(other.getByText('Khách 1')).toBeVisible();

  await page.getByRole('button', { name: 'Đăng xuất' }).click();

  await expect(page.getByRole('link', { name: 'Đăng nhập' })).toBeVisible();
  await expect(other.getByRole('link', { name: 'Đăng nhập' })).toBeVisible();
  expect(await context.cookies()).toEqual([]);
});

test.describe('with a page of another origin', () => {
  test.use({ storageState: loginOf('user1') });

  test('a form there cannot book a court for the visitor', async ({
    baseURL,
    page,
  }) => {
    const courts = await (await page.request.get('/api/v1/courts')).json();
    const myBookings = async () =>
      (await page.request.get('/api/v1/bookings/me')).json();
    const before = await myBookings();
    const startAt = new Date(Date.now() + 86_400_000);
    startAt.setUTCHours(5, 0, 0, 0); // noon in Vietnam
    const endAt = new Date(startAt.getTime() + 3_600_000);

    // Another port of localhost is the same site, so SameSite=Strict does not
    // hold the cookies back. Only the check of the origin stops this.
    await page.route('http://localhost:4999/', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: `<form method="post" action="${baseURL}/api/v1/bookings">
          <input name="courtId" value="${courts.data[0].id}">
          <input name="startAt" value="${startAt.toISOString()}">
          <input name="endAt" value="${endAt.toISOString()}">
          <button>Win a prize</button>
        </form>`,
      }),
    );
    await page.goto('http://localhost:4999/');
    const answer = page.waitForResponse(`${baseURL}/api/v1/bookings`);
    await page.getByRole('button').click();

    expect((await answer).status()).toBe(403);
    expect(await myBookings()).toEqual(before);
  });
});
