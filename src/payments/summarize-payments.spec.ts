import { PaymentStatus } from './payment-status.enum.js';
import { summarizePayments } from './summarize-payments.js';

const { PENDING, SUCCEEDED, FAILED, REFUND_REQUIRED } = PaymentStatus;

describe('summarizePayments', () => {
  it.each([
    ['nothing was ever opened', [], null],
    ['the customer is at the gateway', [PENDING], PENDING],
    ['the last attempt failed', [FAILED, FAILED], FAILED],
    ['they try again after a failure', [FAILED, PENDING], PENDING],
    ['it was paid at the second attempt', [FAILED, SUCCEEDED], SUCCEEDED],
    [
      'the first attempt went through late, and a second one is still open',
      [SUCCEEDED, PENDING],
      SUCCEEDED,
    ],
    [
      'it was paid twice, and only one goes back',
      [REFUND_REQUIRED, SUCCEEDED],
      SUCCEEDED,
    ],
    [
      'a wrong amount came in and a new payment is open',
      [REFUND_REQUIRED, PENDING],
      REFUND_REQUIRED,
    ],
  ])('when %s', (_name, statuses, expected) => {
    expect(summarizePayments(statuses.map((status) => ({ status })))).toBe(
      expected,
    );
  });
});
