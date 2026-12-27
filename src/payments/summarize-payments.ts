import { PaymentStatus } from './payment-status.enum.js';

/** The first of these that a booking has says the most about its money. */
const MOST_IMPORTANT_FIRST = [
  PaymentStatus.SUCCEEDED,
  PaymentStatus.REFUND_REQUIRED,
  PaymentStatus.PENDING,
  PaymentStatus.FAILED,
];

/**
 * One status for all payments of a booking, or null when there are none.
 * Several are normal: after a failed payment the customer opens a new one.
 */
export function summarizePayments(
  payments: { status: PaymentStatus }[],
): PaymentStatus | null {
  const statuses = payments.map(({ status }) => status);
  return (
    MOST_IMPORTANT_FIRST.find((status) => statuses.includes(status)) ?? null
  );
}
