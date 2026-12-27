import { ApiError } from './client.ts';

/** The API writes its messages in English, so they are translated by code. */
const MESSAGES: Record<string, string> = {
  NETWORK_ERROR: 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.',
  INVALID_CREDENTIALS: 'Email hoặc mật khẩu không đúng.',
  EMAIL_TAKEN: 'Email này đã có tài khoản. Hãy đăng nhập.',
  TOO_MANY_REQUESTS: 'Bạn thử quá nhiều lần. Chờ một phút rồi thử lại.',
  VALIDATION_ERROR: 'Thông tin chưa hợp lệ. Kiểm tra lại các ô đã nhập.',
  UNAUTHORIZED: 'Phiên đăng nhập đã hết. Hãy đăng nhập lại.',
  SLOT_TAKEN: 'Giờ này vừa có người đặt. Hãy chọn giờ khác còn trống.',
  INVALID_BOOKING_WINDOW: 'Giờ này không còn đặt được. Hãy chọn giờ khác.',
  OUTSIDE_OPENING_HOURS: 'Giờ này ngoài giờ mở cửa. Hãy chọn giờ khác.',
  COURT_NOT_FOUND: 'Sân này không còn nhận đặt.',
  BOOKING_NOT_PENDING: 'Lượt đặt này không còn chờ xác nhận.',
  FORBIDDEN: 'Tài khoản này không được phép làm việc đó.',
  BOOKING_NOT_CANCELLABLE: 'Lượt đặt này không còn hủy được.',
  BOOKING_NOT_PAYABLE: 'Lượt đặt này không còn chờ thanh toán.',
  TOO_MANY_PAYMENTS:
    'Thanh toán đã lỗi quá nhiều lần. Bạn vẫn có thể chờ chủ sân xác nhận rồi trả tại sân.',
  PAYMENT_ALREADY_FINISHED: 'Giao dịch này đã kết thúc rồi.',
  CANCELLATION_TOO_LATE:
    'Còn dưới 2 giờ là đến giờ chơi nên không hủy được nữa.',
};

export function errorMessage(error: Error): string {
  if (error instanceof ApiError && MESSAGES[error.code]) {
    return MESSAGES[error.code];
  }
  // Refused although this page offered it, so the page is out of date. For
  // example: somebody else has logged in meanwhile, on the Swagger page.
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
    return 'Trang này có thể đã cũ. Tải lại trang rồi thử lại.';
  }
  return 'Máy chủ đang gặp lỗi. Thử lại sau ít phút.';
}
