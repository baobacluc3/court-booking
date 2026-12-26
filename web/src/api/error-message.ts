import { ApiError } from './client.ts';

/** The API writes its messages in English, so they are translated by code. */
const MESSAGES: Record<string, string> = {
  NETWORK_ERROR: 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.',
  INVALID_CREDENTIALS: 'Email hoặc mật khẩu không đúng.',
  EMAIL_TAKEN: 'Email này đã có tài khoản. Hãy đăng nhập.',
  TOO_MANY_REQUESTS: 'Bạn thử quá nhiều lần. Chờ một phút rồi thử lại.',
  VALIDATION_ERROR: 'Thông tin chưa hợp lệ. Kiểm tra lại các ô đã nhập.',
};

export function errorMessage(error: Error): string {
  const message = error instanceof ApiError ? MESSAGES[error.code] : undefined;
  return message ?? 'Máy chủ đang gặp lỗi. Thử lại sau ít phút.';
}
