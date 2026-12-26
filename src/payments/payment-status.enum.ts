export enum PaymentStatus {
  PENDING = 'PENDING',
  SUCCEEDED = 'SUCCEEDED',
  FAILED = 'FAILED',
  /** Money was received but must go back. Refunding is done by hand. */
  REFUND_REQUIRED = 'REFUND_REQUIRED',
}
