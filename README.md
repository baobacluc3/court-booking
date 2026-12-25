# Court Booking API

REST API đặt sân thể thao, viết bằng NestJS 12, TypeScript, PostgreSQL và Redis.
Trọng tâm kỹ thuật: không bao giờ có hai booking còn hiệu lực trùng giờ trên cùng một sân, kể cả khi nhiều request đến cùng lúc.
Booking chưa được xác nhận sau 10 phút sẽ tự hết hạn và trả lại chỗ.

**Trạng thái:** xong phase 0 đến 4, đang làm phase 7 (deploy). Chưa có thanh toán. Lộ trình ở [PLAN.md](PLAN.md).

## Demo

Chưa deploy. Hướng dẫn ở [docs/DEPLOY.md](docs/DEPLOY.md).
<!-- Sau khi deploy, thay dòng trên bằng: link Swagger, link health, mật khẩu demo. Không ghi mật khẩu ADMIN. -->

Tài khoản thử: `user1@example.com` (USER) và `owner1@example.com` (OWNER).

Đặt thử một sân trên Swagger (`/docs`):

1. `POST /auth/login` với tài khoản `user1@example.com`, chép `accessToken`, bấm **Authorize** rồi dán vào.
2. `GET /courts`, chép `id` của một sân.
3. `GET /courts/{id}/availability` với `date` là ngày mai để xem giờ trống.
4. `POST /bookings` với `courtId` và giờ trong khoảng trống, dài 1 đến 4 giờ. Giờ gửi lên là UTC: 10:00 ở Việt Nam là `03:00:00.000Z`. Ngày mẫu có sẵn trên Swagger đã qua, phải sửa lại.
5. Gửi lại đúng request đó: nhận `409 SLOT_TAKEN`.
6. Đăng nhập bằng `owner1@example.com` hoặc `owner2@example.com` (tùy sân của ai) và gọi `POST /bookings/{id}/confirm` trong vòng 10 phút.

## Bài toán đặt trùng và cách giải

Cách dễ nghĩ tới là SELECT xem giờ đó còn trống không, rồi INSERT. Cách này sai khi hai request đến cùng lúc: cả hai cùng thấy trống, rồi cả hai cùng ghi.

Project này để PostgreSQL quyết định, bằng một exclusion constraint:

```sql
ALTER TABLE bookings ADD CONSTRAINT bookings_no_overlap
EXCLUDE USING gist (
  court_id WITH =,
  tstzrange(start_at, end_at) WITH &&
) WHERE (status IN ('PENDING', 'CONFIRMED'));
```

- Cùng sân và giao nhau về thời gian thì INSERT sau bị từ chối. API trả `409 SLOT_TAKEN`.
- Khoảng thời gian là nửa mở `[start, end)`, nên 10:00-11:00 và 11:00-12:00 không trùng nhau.
- Booking đã hủy hoặc hết hạn không còn giữ chỗ, nhờ điều kiện `WHERE`.
- Đúng cả khi chạy nhiều instance, vì luật nằm ở database chứ không nằm trong bộ nhớ của app.

Test gửi 20 request đồng thời cho cùng một giờ: đúng 1 request nhận 201, 19 request nhận 409. Bỏ constraint rồi chạy lại thì cả 20 đều nhận 201, nên test thật sự bắt được lỗi. Chi tiết ở [docs/DECISIONS.md](docs/DECISIONS.md).

## Yêu cầu

- Node.js 26 (xem `.nvmrc`)
- Docker có Docker Compose

## Chạy trên máy

```bash
npm ci
```

```bash
cp .env.example .env
```

```bash
docker compose up -d --wait
```

```bash
npm run migration:run
```

```bash
npm run seed
```

```bash
npm run start:dev
```

- Health check: http://localhost:3000/api/v1/health (200 khi kết nối được database, 503 khi không)
- Swagger: http://localhost:3000/docs

Nếu cổng 5432 (PostgreSQL) hoặc 6379 (Redis) đã bị chương trình khác trên máy chiếm, hãy tắt nó hoặc đổi cổng trong `docker-compose.yml` và `.env`.

## Kiểm tra

```bash
npm run lint
```

```bash
npm run build
```

```bash
npm test
```

```bash
npm run test:e2e
```

Test e2e cần PostgreSQL và Redis đang chạy, dùng database riêng (`TEST_DATABASE_URL`, `TEST_REDIS_URL`). Database PostgreSQL này bị xóa và dựng lại bằng migration mỗi lần chạy.

## Biến môi trường

Thiếu hoặc sai một biến thì app không khởi động.

| Biến | Ý nghĩa |
|---|---|
| `NODE_ENV` | `development`, `test` hoặc `production` |
| `PORT` | Cổng HTTP |
| `DATABASE_URL` | Chuỗi kết nối PostgreSQL |
| `REDIS_URL` | Chuỗi kết nối Redis, dùng cho hàng đợi |
| `JWT_SECRET` | Khóa ký access token, ít nhất 32 ký tự. Khi deploy phải dùng chuỗi ngẫu nhiên: `openssl rand -base64 48` |
| `CLIENT_IP_HEADER` | Không bắt buộc. Header chứa IP thật của client, dùng cho rate limit. Chỉ đặt khi app chạy sau proxy luôn ghi đè header này (Railway: `x-real-ip`) |
| `SEED_ADMIN_PASSWORD`, `SEED_DEMO_PASSWORD` | Chỉ dùng cho `npm run seed`, ít nhất 8 ký tự |
| `TEST_DATABASE_URL` | Chỉ dùng cho e2e, tên database phải kết thúc bằng `_test` |
| `TEST_REDIS_URL` | Chỉ dùng cho e2e, phải khác `REDIS_URL` (ví dụ `/1` thay vì `/0`) |

## Dữ liệu mẫu

`npm run seed` tạo 30 sân và các tài khoản dưới đây. Chạy lại không tạo trùng và không đổi mật khẩu đã có.

| Email | Role | Mật khẩu |
|---|---|---|
| `admin@example.com` | ADMIN | `SEED_ADMIN_PASSWORD` |
| `owner1@example.com`, `owner2@example.com` | OWNER | `SEED_DEMO_PASSWORD` |
| `user1@example.com` đến `user3@example.com` | USER | `SEED_DEMO_PASSWORD` |

## Migration

Schema chỉ thay đổi qua migration (`synchronize: false`).

```bash
npm run migration:generate -- src/database/migrations/TenMigration
```

```bash
npm run migration:run
```

```bash
npm run migration:revert
```

## Đăng nhập

| Method | Path | Kết quả |
|---|---|---|
| POST | `/api/v1/auth/register` | 201, thông tin user |
| POST | `/api/v1/auth/login` | 200, `{ accessToken, refreshToken }` |
| POST | `/api/v1/auth/refresh` | 200, cặp token mới; token cũ hết dùng được |
| POST | `/api/v1/auth/logout` | 204 |
| GET | `/api/v1/users/me` | 200, cần header `Authorization: Bearer <accessToken>` |

Trên Swagger: gọi login, chép `accessToken`, bấm **Authorize** rồi dán vào.
Access token sống 15 phút, refresh token sống 7 ngày và chỉ dùng được một lần.

## Sân

| Method | Path | Quyền |
|---|---|---|
| GET | `/api/v1/courts` | Công khai |
| GET | `/api/v1/courts/:id` | Công khai |
| POST | `/api/v1/courts` | OWNER, ADMIN |
| PATCH | `/api/v1/courts/:id` | Chủ sân, ADMIN |
| DELETE | `/api/v1/courts/:id` | Chủ sân, ADMIN; chỉ ẩn sân, bật lại bằng PATCH `isActive: true` |
| PATCH | `/api/v1/users/:id/role` | ADMIN, không đổi được role của chính mình |

`GET /courts` nhận `page`, `limit` (tối đa 100), `sport`, `district` (khớp chính xác), `minPrice`, `maxPrice`,
`sort` (`createdAt`, `pricePerHour`, `name`) và `order` (`asc`, `desc`). Mặc định sân mới nhất lên đầu.

## Đặt sân

| Method | Path | Quyền |
|---|---|---|
| GET | `/api/v1/courts/:id/availability?date=YYYY-MM-DD` | Công khai |
| POST | `/api/v1/bookings` | Đăng nhập |
| GET | `/api/v1/bookings/me` | Đăng nhập |
| GET | `/api/v1/bookings/:id` | Người đặt, chủ sân, ADMIN |
| POST | `/api/v1/bookings/:id/cancel` | Người đặt |
| POST | `/api/v1/bookings/:id/confirm` | Chủ sân, ADMIN |
| GET | `/api/v1/courts/:id/bookings` | Chủ sân, ADMIN |

Booking mới ở trạng thái PENDING và giữ chỗ 10 phút. Không được xác nhận trong thời gian đó thì chuyển sang EXPIRED và giờ đó đặt lại được.
Việc này do một delayed job BullMQ cho từng booking thực hiện, cộng với một job quét mỗi phút phòng khi delayed job bị mất.
Redis chết thì vẫn đặt sân được, chỉ có việc hết hạn bị trễ tới khi Redis chạy lại.

## Định dạng lỗi

Mọi lỗi trả về cùng một dạng:

```json
{ "code": "VALIDATION_ERROR", "message": "Validation failed", "details": ["..."] }
```

## Hạn chế còn lại

- Chưa có thanh toán: chủ sân xác nhận booking bằng tay, trong vòng 10 phút.
- Rate limit đếm trong bộ nhớ, chạy nhiều instance thì mỗi instance đếm riêng.
- Đổi role của một user thì access token cũ còn hiệu lực với role cũ tối đa 15 phút.
- Chưa có API liệt kê sân đã ẩn; chủ sân phải giữ id để bật lại.
- Tài khoản demo dùng chung, nên dữ liệu trên bản demo có thể bị người khác sửa.
- Chưa đo hiệu năng.

## Tài liệu

- [PLAN.md](PLAN.md): spec
- [docs/erd.md](docs/erd.md): sơ đồ database
- [docs/DECISIONS.md](docs/DECISIONS.md): các quyết định kỹ thuật
- [docs/DEPLOY.md](docs/DEPLOY.md): deploy lên Railway
