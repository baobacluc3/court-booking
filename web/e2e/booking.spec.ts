import {
  type APIRequestContext,
  expect,
  type Locator,
  type Page,
  test,
} from '@playwright/test';
import { fullDate, vietnamDate, vietnamTime } from '../src/lib/vietnam-time.ts';
import { fillLoginPage, loginOf } from './accounts.ts';

/** A free hour on a court of owner1. The tests cancel what they book. */
async function findFreeHour(request: APIRequestContext) {
  const courts = await (await request.get('/api/v1/courts')).json();
  // The seed gives owner1 the courts with an odd number.
  const court = courts.data.find(({ name }: { name: string }) =>
    /[13579]$/.test(name),
  );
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
    court: court.name as string,
    day: fullDate(date),
    start,
    address: `/courts/${court.id}?date=${date}&start=${start}&minutes=60`,
  };
}
type FreeHour = Awaited<ReturnType<typeof findFreeHour>>;

/** The row of a booking in a list. The start with its dash: 07:00–08:00, not 06:00–07:00. */
const rowOf = (page: Page, { court, day, start }: FreeHour) =>
  page
    .getByRole('listitem')
    .filter({ hasText: court })
    .filter({ hasText: day })
    .filter({ hasText: `${start}–` });

const bookButton = (page: Page) =>
  page.getByRole('button', { name: 'Đặt sân', exact: true });
const status = (page: Page, name: string) =>
  page.getByRole('heading', { name, exact: true });
const goToPayment = (page: Page) =>
  page.getByRole('button', { name: /^Thanh toán/ });
const payButton = (page: Page) => page.getByRole('button', { name: /^Trả/ });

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

test('two fast clicks book once, and Back still leads to the court', async ({
  browser,
}) => {
  const page = await browser.newPage({ storageState: loginOf('user1') });
  const { address } = await findFreeHour(page.request);
  const answers: number[] = [];
  page.on('response', (response) => {
    if (response.request().method() === 'POST') {
      answers.push(response.status());
    }
  });
  await page.goto(address);

  // Both in one go, before React can disable the button.
  await bookButton(page).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(status(page, 'Chờ xác nhận')).toBeVisible();
  await page.waitForLoadState('networkidle');

  expect(answers.toSorted((a, b) => a - b)).toEqual([201, 409]);
  await page.goBack();
  await expect(page).toHaveURL(address);
  await page.goForward();
  await cancel(page);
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

test('the owner confirms, and the page of the customer shows it by itself', async ({
  browser,
}) => {
  const customer = await browser.newPage({ storageState: loginOf('user1') });
  const owner = await browser.newPage({ storageState: loginOf('owner1') });
  const hour = await findFreeHour(customer.request);
  await customer.goto(hour.address);
  await bookButton(customer).click();
  await expect(status(customer, 'Chờ xác nhận')).toBeVisible();

  await owner.goto('/manage');
  await rowOf(owner, hour).getByRole('button', { name: 'Xác nhận' }).click();
  await expect(owner.getByText(/^Đã xác nhận .* cho Khách 1/)).toBeVisible();

  // Nobody touches this page. It asks the API every 5 seconds.
  await expect(status(customer, 'Đã xác nhận')).toBeVisible({
    timeout: 10_000,
  });
  await cancel(customer);
});

test('pays at the second attempt, the owner sees it, and a cancellation asks for a refund', async ({
  browser,
}) => {
  const customer = await browser.newPage({ storageState: loginOf('user1') });
  const owner = await browser.newPage({ storageState: loginOf('owner1') });
  const hour = await findFreeHour(customer.request);
  await customer.goto(hour.address);
  await bookButton(customer).click();
  await expect(status(customer, 'Chờ xác nhận')).toBeVisible();
  const booking = customer.url();

  await goToPayment(customer).click();
  await customer
    .getByRole('button', { name: 'Thử trường hợp thanh toán thất bại' })
    .click();
  await expect(customer).toHaveURL(booking);
  await expect(customer.getByText(/bạn chưa mất tiền/)).toBeVisible();

  await goToPayment(customer).click();
  await payButton(customer).click();
  await expect(status(customer, 'Đã xác nhận')).toBeVisible();
  await expect(customer.getByText(/^Đã thanh toán .* qua mạng/)).toBeVisible();

  // Nobody had to confirm it: it does not wait, it is in the list of what comes.
  await owner.goto('/manage', { waitUntil: 'networkidle' });
  await expect(rowOf(owner, hour)).toHaveCount(0);
  await owner.getByRole('link', { name: 'Sắp tới' }).click();
  await expect(rowOf(owner, hour).getByText('Đã thanh toán')).toBeVisible();

  await cancel(customer);
  await expect(customer.getByText('đang chờ hoàn lại')).toBeVisible();
  await customer.goto('/bookings');
  await expect(
    rowOf(customer, hour).first().getByText('Chờ hoàn tiền'),
  ).toBeVisible();
});

test('two fast clicks pay once, and Back does not lead to the gateway', async ({
  browser,
}) => {
  const page = await browser.newPage({ storageState: loginOf('user2') });
  const { address } = await findFreeHour(page.request);
  await page.goto(address);
  await bookButton(page).click();
  await expect(status(page, 'Chờ xác nhận')).toBeVisible();
  const booking = page.url();
  /** Both in one go, before React can disable the button. */
  const clickTwice = (button: Locator) =>
    button.evaluate((element: HTMLButtonElement) => {
      element.click();
      element.click();
    });

  // Leaves the gateway in both ways first: with Back, and with the link there.
  await clickTwice(goToPayment(page));
  await expect(payButton(page)).toBeVisible();
  await page.goBack();
  await goToPayment(page).click();
  await page.getByRole('link', { name: /^Quay lại lượt đặt/ }).click();
  await goToPayment(page).click();
  await clickTwice(payButton(page));

  await expect(status(page, 'Đã xác nhận')).toBeVisible();
  await page.waitForLoadState('networkidle');
  // Each visit to the gateway has left the booking in its place.
  for (const before of [booking, booking, address]) {
    await page.goBack();
    await expect(page).toHaveURL(before);
  }
  await page.goto(booking);
  await cancel(page);
});

test('a double click confirms one booking, not the next one too', async ({
  browser,
}) => {
  const customer = await browser.newPage({ storageState: loginOf('user1') });
  const owner = await browser.newPage({ storageState: loginOf('owner1') });
  const booked: { page: string; start: string }[] = [];
  for (let i = 0; i < 2; i++) {
    const { address, start } = await findFreeHour(customer.request);
    await customer.goto(address);
    await bookButton(customer).click();
    await expect(status(customer, 'Chờ xác nhận')).toBeVisible();
    booked.push({ page: customer.url(), start });
  }
  let confirmations = 0;
  owner.on('request', (request) => {
    if (request.url().endsWith('/confirm')) {
      confirmations++;
    }
  });
  await owner.goto('/manage');

  // The clicks are 200 ms apart. By the second one, the next row has moved up.
  await owner
    .getByRole('listitem')
    .filter({ hasText: `${booked[0].start}–` })
    .getByRole('button', { name: 'Xác nhận' })
    .dblclick({ delay: 100 });

  await expect(owner.getByText(/^Đã xác nhận/)).toBeVisible();
  await owner.waitForLoadState('networkidle');
  expect(confirmations).toBe(1);
  for (const { page } of booked) {
    await customer.goto(page);
    await cancel(customer);
  }
});

/** Presses Tab until this has the focus, as somebody without a mouse would. */
async function tabTo(page: Page, target: Locator) {
  const hasFocus = () =>
    target.evaluate((element) => element === document.activeElement);
  for (let presses = 0; presses < 20; presses++) {
    await page.keyboard.press('Tab');
    if (await hasFocus()) {
      return;
    }
  }
  throw new Error('20 times Tab, and it still does not have the focus');
}

const fitsTheScreen = (page: Page) =>
  page.evaluate(
    () =>
      document.documentElement.scrollWidth <=
      document.documentElement.clientWidth,
  );

test.describe('on a phone, 360 pixels wide', () => {
  test.use({
    storageState: loginOf('owner1'),
    viewport: { width: 360, height: 640 },
  });

  test('books and cancels with the keyboard alone', async ({ page }) => {
    const { address } = await findFreeHour(page.request);
    await page.goto(address.split('&start')[0]); // the day is chosen, the hour not yet
    const group = (name: string) => page.getByRole('group', { name });

    // The day is 5 days ahead, so the row has to scroll to it.
    await expect(
      group('Chọn ngày').locator('label:has(:checked)'),
    ).toBeInViewport({ ratio: 1 });
    await tabTo(page, group('Giờ bắt đầu').getByRole('radio').first());
    await page.keyboard.press('Space');
    await expect(
      group('Thời lượng').getByRole('radio', { name: '1 giờ', exact: true }),
    ).toBeChecked();
    expect(await fitsTheScreen(page)).toBe(true);
    await tabTo(page, bookButton(page));
    await page.keyboard.press('Enter');

    await expect(status(page, 'Chờ xác nhận')).toBeVisible();
    expect(await fitsTheScreen(page)).toBe(true);
    await tabTo(page, page.getByRole('button', { name: 'Hủy đặt sân' }));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Giữ lại' })).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');

    // The button is gone, so the focus went on to the new status.
    await expect(status(page, 'Đã hủy')).toBeVisible();
    await expect(
      page.locator('section', { has: status(page, 'Đã hủy') }),
    ).toBeFocused();
  });

  test('no page has to be scrolled sideways, however long the names are', async ({
    page,
  }) => {
    const { address: court } = await findFreeHour(page.request);
    await page.goto(court);
    await bookButton(page).click();
    await expect(status(page, 'Chờ xác nhận')).toBeVisible();
    const booking = page.url();
    await page.route('**/api/v1/**', async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(
        /"(name|fullName|courtName|customerName)":"[^"]*"/g,
        `"$1":"${'W'.repeat(100)}"`,
      );
      await route.fulfill({ response, body });
    });
    for (const address of ['/', court, booking, '/bookings', '/manage']) {
      await page.goto(address, { waitUntil: 'networkidle' });
      await expect(page.getByText('W'.repeat(100)).first()).toBeVisible();
      expect(await fitsTheScreen(page), address).toBe(true);
    }
    await page.goto(booking);
    await goToPayment(page).click();
    await expect(payButton(page)).toBeVisible();
    expect(await fitsTheScreen(page), 'the gateway').toBe(true);
    await payButton(page).click();
    await expect(status(page, 'Đã xác nhận')).toBeVisible();
    expect(await fitsTheScreen(page), 'a paid booking').toBe(true);
    await page.goto('/manage/upcoming', { waitUntil: 'networkidle' });
    await expect(page.getByText('W'.repeat(100)).first()).toBeVisible();
    expect(await fitsTheScreen(page), '/manage/upcoming').toBe(true);
    await page.goto(booking);
    await cancel(page);

    await page.context().clearCookies();
    await page.evaluate(() => localStorage.clear());
    for (const address of ['/login', '/register', '/khong-co']) {
      await page.goto(address, { waitUntil: 'networkidle' });
      expect(await fitsTheScreen(page), address).toBe(true);
    }
  });
});
