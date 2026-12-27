# Deploy lên Railway

Railway build từ `Dockerfile` ở gốc repo. Cấu hình đặt trên dashboard. Tên nút trên dashboard có thể thay đổi theo thời gian.

Giá xem ngày 2026-12-25: gói Free có $5 usage mỗi tháng, không cần thẻ; Hobby $5 mỗi tháng, gồm $5 usage. RAM $10/GB/tháng, CPU $20/vCPU/tháng. Kiểm tra lại tại https://docs.railway.com/reference/pricing/plans.

## 1. Tạo project

1. Tạo project mới trên Railway, thêm **PostgreSQL** và **Redis**.
2. Thêm service từ repo GitHub này, chọn branch `main`. Trên `main` phải có `Dockerfile` và thư mục `web/`; chưa có thì merge nhánh `phase-w6` vào `main` và chờ CI xanh trước.
3. Không bật Public Access cho PostgreSQL và Redis: app gọi chúng qua mạng nội bộ.

## 2. Biến môi trường của service app

| Biến | Giá trị |
|---|---|
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| `REDIS_URL` | `${{Redis.REDIS_URL}}` |
| `JWT_SECRET` | Chuỗi ngẫu nhiên: `openssl rand -base64 48` |
| `PAYMENT_WEBHOOK_SECRET` | Một chuỗi ngẫu nhiên khác, tạo cùng cách. Ai biết chuỗi này thì xác nhận được booking mà không trả tiền |
| `CLIENT_IP_HEADER` | `x-real-ip` |
| `RAILWAY_DEPLOYMENT_DRAINING_SECONDS` | `10` (mặc định 0: app bị tắt ngay, không kịp đóng kết nối) |
| `SEED_ADMIN_PASSWORD` | Mật khẩu mạnh, **không công khai**, chỉ cần cho lần deploy đầu |
| `SEED_DEMO_PASSWORD` | Mật khẩu của tài khoản demo, sẽ ghi trong README. Đừng dùng lại mật khẩu ở nơi khác |
| `VITE_DEMO_PASSWORD` | Không bắt buộc. Cùng giá trị với `SEED_DEMO_PASSWORD` thì trang đăng nhập có nút dùng thử. Biến này dùng lúc build nên phải giữ lại, và ai cũng đọc được nó trong file JS |

App không khởi động nếu dùng khóa mẫu trong `.env.example` hoặc CI, vì repo công khai nên ai cũng biết chúng.

`Postgres` và `Redis` là tên hai service; đổi tên thì sửa theo. `PORT` do Railway cấp, `NODE_ENV=production` có sẵn trong image.

## 3. Cài đặt của service app

| Mục | Giá trị |
|---|---|
| Pre-deploy Command | Lần đầu: `npm run release:seed`. Từ lần sau: `npm run release` |
| Healthcheck Path | `/api/v1/health` |
| Serverless | Tắt. App ngủ thì booking quá hạn không được xử lý |
| Wait for CI | Bật: CI đỏ thì không deploy |

Pre-deploy chạy một lần cho mỗi lần deploy, trước khi bản mới nhận request. Migration lỗi thì deploy dừng, bản cũ vẫn chạy.

## 4. Sau lần deploy đầu

1. Tạo domain trong phần Networking của service.
2. Đổi Pre-deploy Command thành `npm run release`, rồi xóa `SEED_ADMIN_PASSWORD` và `SEED_DEMO_PASSWORD`.
3. Kiểm tra:
   - `https://<domain>/api/v1/health` trả 200.
   - `https://<domain>/` hiện danh sách sân. Tải lại trang của một sân vẫn ra trang đó.
   - Làm theo mục Demo trong README với hai cửa sổ. Bước thanh toán phải chuyển lượt đặt sang **Đã xác nhận**: lúc đó app tự gọi webhook của chính nó ở `127.0.0.1`.
   - DevTools, tab Application: hai cookie `access_token` và `refresh_token` có `HttpOnly`, `Secure`, `SameSite=Strict`.
   - DevTools, tab Console: không có lỗi CSP.
   - DevTools, tab Network: file `.js` có header `Content-Encoding` không. App gửi không nén (khoảng 335 KB, nén gzip còn khoảng 105 KB), nên việc nén tùy vào proxy của Railway.
   - Mở bằng điện thoại, đặt rồi hủy một sân. CI chỉ kiểm tra trên Chrome của máy tính.
   - Mở `https://<domain>/docs`, đăng nhập và đặt sân theo README.
   - Đặt một sân rồi chờ 10 phút: booking chuyển sang `EXPIRED`.
   - Login sai 11 lần thì nhận 429. Dùng mạng khác (ví dụ 4G) vẫn đăng nhập được: rate limit đang tính theo từng IP.
   - Trong Redis: `CONFIG GET maxmemory-policy` là `noeviction`, để Redis không tự xóa job.
4. Điền link web và mật khẩu demo vào README.
5. Đặt giới hạn chi tiêu trong phần Usage nếu dùng gói trả tiền.

## Quay lại bản cũ

Rollback trên Railway chỉ đổi code, không đổi schema. Migration vì vậy nên tương thích với bản code liền trước.
