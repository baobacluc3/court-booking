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

## Phase 1: Auth

### Cách gửi refresh token
- **Vấn đề:** spec không nói refresh token đi qua đâu.
- **Chọn:** JSON body, cả lúc trả về lẫn lúc gửi lên.
- **Loại:** cookie httpOnly.
- **Lý do:** API không có frontend, thử được ngay trên Swagger. Nếu sau này có web thì cookie httpOnly an toàn hơn trước XSS, nhưng phải xử lý thêm CSRF.

### Đăng ký trả thông tin user, không trả token
- **Loại:** đăng nhập luôn sau khi đăng ký.
- **Lý do:** mỗi endpoint một việc, chỉ có một chỗ cấp family mới là login.

### Quy tắc mật khẩu
- **Chọn:** 8 đến 72 ký tự, không bắt buộc loại ký tự.
- **Lý do:** độ dài quan trọng hơn độ phức tạp. Giới hạn trên tránh việc gửi chuỗi rất dài bắt server hash.

### Email trùng
- **Vấn đề:** hai request đăng ký cùng email đến cùng lúc.
- **Chọn:** cứ INSERT, bắt mã `23505` của unique constraint rồi trả `409 EMAIL_TAKEN`.
- **Loại:** SELECT kiểm tra trước rồi INSERT.
- **Lý do:** giữa SELECT và INSERT có khoảng hở. Test gửi 5 request song song: một 201, bốn 409.

### Login không để lộ email tồn tại
- **Chọn:** cùng một lỗi `INVALID_CREDENTIALS`. Khi email không tồn tại vẫn chạy argon2 trên một hash giả để thời gian trả lời tương đương.
- **Hạn chế:** `/auth/register` vẫn cho biết email đã dùng (409, theo spec). Rate limit chỉ làm việc dò chậm lại.

### Refresh và logout chạy tuần tự theo từng user
- **Vấn đề:** token cũ T1 bị dùng lại đúng lúc T2 đang đổi sang T3. Lệnh thu hồi family không thấy T3 vì T3 chưa commit, nên T3 sống sót.
- **Chọn:** transaction khóa dòng của user (`SELECT ... FOR UPDATE`) trước khi đổi hoặc thu hồi token. Việc đổi token vẫn dùng UPDATE có điều kiện `revoked_at IS NULL` rồi xem số dòng bị ảnh hưởng.
- **Loại:** chỉ dùng UPDATE có điều kiện, không khóa.
- **Đã thử:** bỏ khóa thì test "reuse and rotation happen at once" fail cả 3 lần chạy. Bỏ điều kiện `revoked_at IS NULL` thì 5 test fail, 5 request song song đều nhận 200.
- **Lưu ý:** lỗi 401 được ném sau khi transaction commit. Ném bên trong thì việc thu hồi family bị rollback.
- **Hệ quả:** client gửi trùng một refresh token (ví dụ do retry) sẽ phải đăng nhập lại.

### Logout thu hồi cả family
- **Chọn:** token cũ, token đã thu hồi hay token lạ đều trả 204.
- **Lý do:** kết quả client muốn là "không còn đăng nhập", gọi lại nhiều lần vẫn an toàn. Các lần đăng nhập khác của user không bị ảnh hưởng.

### Role nằm trong access token
- **Chọn:** guard chỉ kiểm tra chữ ký và hạn dùng, không đọc database.
- **Loại:** đọc user từ database ở mỗi request.
- **Lý do:** đơn giản, không thêm query. Đổi lại, khi role bị đổi thì token cũ còn mang role cũ tối đa 15 phút.

### Guard mặc định đóng
- **Chọn:** `JwtAuthGuard` toàn cục, mở từng route bằng `@Public()`.
- **Loại:** gắn guard vào từng controller.
- **Lý do:** quên gắn decorator thì route bị khóa, không bị hở.

### Rate limit
- **Chọn:** 10 request mỗi phút cho mỗi IP, tính riêng cho login và register, đếm trong bộ nhớ.
- **Hạn chế:** chạy nhiều instance thì mỗi instance đếm riêng. Khi deploy sau proxy phải cấu hình `trust proxy`, nếu không mọi người dùng chung một IP.

### UUID
- **Chọn:** `gen_random_uuid()` có sẵn trong PostgreSQL, tắt việc TypeORM tự cài extension.
- **Loại:** `uuid-ossp` (mặc định của TypeORM).
- **Lý do:** không cần quyền tạo extension mỗi lần kết nối. Phase 3 tạo `btree_gist` trong migration.

### Database test được dựng lại mỗi lần chạy e2e
- **Chọn:** `test/global-setup-e2e.ts` xóa sạch database test rồi chạy toàn bộ migration.
- **Loại:** `synchronize: true` cho riêng test.
- **Lý do:** test chạy trên đúng schema thật, và migration hỏng thì lộ ra ngay.
