import { isTooLateToCancel } from './booking-rules.ts';

/** For before booking and before paying: soon there may be no way back. */
export function TooLateWarning({ startAt, now }: { startAt: Date; now: Date }) {
  return (
    isTooLateToCancel(startAt, now) && (
      <p>
        Còn dưới 2 giờ là đến giờ chơi: bạn thanh toán hoặc chủ sân xác nhận rồi
        thì không hủy được nữa.
      </p>
    )
  );
}
