# Quyết định kỹ thuật

## Phase 0: Khởi tạo

### Phiên bản Node
- **Vấn đề:** PLAN yêu cầu bản LTS hiện hành.
- **Chọn:** Node 26, ghi trong `.nvmrc`, `engines` và CI.
- **Loại:** Node 22, 24 (cũng là LTS nhưng cũ hơn).
- **Lý do:** đúng spec, máy dev và CI dùng chung một nguồn là `.nvmrc`.

### Đường dẫn health check và Swagger
- **Vấn đề:** mục 7 đặt prefix `/api/v1`, Phase 0 yêu cầu Swagger tại `/docs`.
- **Chọn:** `/api/v1/health` và `/docs`.
- **Loại:** đưa `/health` ra ngoài prefix.
- **Lý do:** `/health` nằm trong bảng API có prefix. Swagger không phải API nghiệp vụ.

### Đăng ký pipe và filter toàn cục
- **Vấn đề:** e2e phải chạy đúng cấu hình như app thật.
- **Chọn:** `APP_PIPE` và `APP_FILTER` trong `AppModule`; phần còn lại (prefix, helmet, Swagger) trong `configureApp()` dùng chung cho `main.ts` và test.
- **Loại:** gọi `app.useGlobalPipes()` trong `main.ts`.
- **Lý do:** cách bị loại khiến test dựng app thiếu validation mà vẫn pass.

### Định dạng lỗi
- **Vấn đề:** mọi lỗi phải có dạng `{ code, message, details }`, không lộ lỗi SQL.
- **Chọn:** một exception filter. `code` là tên HTTP status, trừ khi exception tự mang `code` (ví dụ `SLOT_TAKEN`); lỗi validation là `VALIDATION_ERROR`. Lỗi lạ trả 500 chung chung, chỉ log `message` và `stack`.
- **Loại:** tạo một lớp exception riêng cho từng lỗi; log nguyên object lỗi.
- **Lý do:** ít code hơn. Object `QueryFailedError` chứa tham số query, có thể là dữ liệu nhạy cảm.
- **Hệ quả:** `/health` lỗi trả 503 với `details` rỗng; nguyên nhân chỉ nằm trong log.

### Validate biến môi trường
- **Vấn đề:** thiếu biến thì app không được khởi động.
- **Chọn:** class `EnvironmentVariables` với `class-validator`; database cấu hình bằng một `DATABASE_URL`.
- **Loại:** đọc thẳng `process.env`; tách host, port, user, password thành nhiều biến.
- **Lý do:** lỗi lộ ra ngay lúc khởi động; nền tảng deploy thường cấp sẵn một connection string.

### TypeORM CLI với ESM
- **Vấn đề:** CLI cần nạp `data-source` viết bằng TypeScript.
- **Chọn:** các script build trước rồi chạy CLI trên `dist/`.
- **Loại:** `typeorm-ts-node-esm` (phải thêm `ts-node`).
- **Lý do:** không thêm thư viện, và chạy đúng file sẽ chạy khi deploy. Đổi lại mỗi lệnh chậm thêm vài giây.

### Nạp file `.env` ngoài Nest
- **Chọn:** `process.loadEnvFile()` có sẵn trong Node.
- **Loại:** thêm `dotenv`.
- **Lý do:** không cần thư viện; không ghi đè biến đã có.

### Database cho test
- **Vấn đề:** test không được đụng vào dữ liệu dev.
- **Chọn:** database `court_booking_test` trên cùng server; `test/setup-e2e.ts` từ chối chạy nếu tên không kết thúc bằng `_test`.
- **Loại:** thêm một container PostgreSQL thứ hai; dùng chung database dev.
- **Lý do:** nhẹ, và tránh được việc lỡ xóa dữ liệu dev ở các phase sau.

### Thư viện ngoài bảng ở mục 3
- `pg`: driver PostgreSQL mà TypeORM bắt buộc phải có.
- `pino`, `pino-http`: peer dependency của `nestjs-pino`.
- Đã gỡ `@nestjs/mau` (CLI tự thêm) và script `deploy`.
