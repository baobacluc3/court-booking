import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test';
import { vietnamDate, vietnamTime } from '../src/lib/vietnam-time.ts';
import { fillLoginPage, loginOf } from './accounts.ts';

/** A court page with a free hour chosen. The tests cancel what they book. */
async function findFreeHour(request: APIRequestContext) {
  const courts = await (await request.get('/api/v1/courts')).json();
  const court = courts.data[0];
  const date = vietnamDate(new Date(Date.now() + 5 * 86_400_000));
  const availability = await request.get(
    `/api/v1/courts/${court.id}/availability?date=${date}`,
  );
  const slot = (await availability.json()).slots.find(
    ({ startAt, endAt }: { startAt: string; endAt: string }) =>
      Date.parse(endAt) - Date.parse(startAt) >= 3_600_000,
  );
  const start = vietnamTime(new Date(slot.startAt));
  return {
    start,
    address: `/courts/${court.id}?date=${date}&start=${start}&minutes=60`,
  };
}

const bookButton = (page: Page) =>
  page.getByRole('button', { name: 'Đặt sân', exact: true });
const status = (page: Page, name: string) =>
  page.getByRole('heading', { name, exact: true });

async function cancel(page: Page) {
  await page.getByRole('button', { name: 'Hủy đặt sân' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Hủy đặt sân' })
    .click();
  await expect(status(page, 'Đã hủy')).toBeVisible();
}

test('two customers book the same hour: one gets it, the other is told', async ({
  browser,
}) => {
  const customers = [
    await browser.newPage({ storageState: loginOf('user1') }),
    await browser.newPage({ storageState: loginOf('user2') }),
  ];
  const { address, start } = await findFreeHour(customers[0].request);
  for (const page of customers) {
    await page.goto(address);
    await expect(bookButton(page)).toBeEnabled();
  }

  await Promise.all(customers.map((page) => bookButton(page).click()));

  const booked = (page: Page) => status(page, 'Chờ xác nhận');
  const refused = (page: Page) => page.getByText('Giờ này vừa có người đặt');
  for (const page of customers) {
    await expect(booked(page).or(refused(page))).toBeVisible();
  }
  // Either of them may have been the faster one.
  const [winner, loser] = (await booked(customers[0]).isVisible())
    ? customers
    : customers.toReversed();
  await expect(booked(winner)).toBeVisible();
  await expect(refused(loser)).toBeVisible();
  await expect(loser.getByRole('radio', { name: start })).toHaveCount(0);

  await cancel(winner);
});

test('a guest logs in, books and cancels, and the hour is free again', async ({
  page,
}) => {
  const { address, start } = await findFreeHour(page.request);
  await page.goto(address);
  await page.getByRole('link', { name: 'Đăng nhập để đặt sân' }).click();
  await fillLoginPage(page, 'user1');
  await expect(page).toHaveURL(address);

  await bookButton(page).click();
  await expect(status(page, 'Chờ xác nhận')).toBeVisible();
  await page.goBack();
  await expect(page.getByText('Giờ bắt đầu')).toBeVisible();
  await expect(page.getByRole('radio', { name: start })).toHaveCount(0);

  await page.goForward();
  await cancel(page);
  await page.goto(address);
  await expect(bookButton(page)).toBeEnabled();
});

test.describe('when the connection breaks', () => {
  test.use({ storageState: loginOf('user2') });

  test('finds the booking whose answer got lost', async ({ page }) => {
    const { address } = await findFreeHour(page.request);
    let sent = 0;
    await page.route('**/api/v1/bookings', async (route) => {
      sent++;
      await route.fetch(); // the API books
      await route.abort(); // but the browser never hears about it
    });
    await page.goto(address);

    await bookButton(page).click();

    await expect(status(page, 'Chờ xác nhận')).toBeVisible();
    expect(sent).toBe(1);
    await cancel(page);
  });
});
