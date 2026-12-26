import { ApiError } from './client.ts';

/** The API writes its messages in English, so they are translated by code. */
const MESSAGES: Record<string, string> = {
  NETWORK_ERROR: 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.',
};

export function errorMessage(error: Error): string {
  const message = error instanceof ApiError ? MESSAGES[error.code] : undefined;
  return message ?? 'Máy chủ đang gặp lỗi. Thử lại sau ít phút.';
}
