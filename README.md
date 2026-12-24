# Court Booking API

REST API đặt sân thể thao, viết bằng NestJS 12, TypeScript và PostgreSQL.
Mục tiêu kỹ thuật chính: không bao giờ có hai booking còn hiệu lực trùng giờ trên cùng một sân.

**Trạng thái:** xong Phase 3 (đăng nhập, phân quyền, quản lý sân, đặt sân). Chưa có thanh toán, booking dừng ở PENDING. Lộ trình ở [PLAN.md](PLAN.md).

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

Nếu cổng 5432 đã bị PostgreSQL khác trên máy chiếm, hãy tắt nó hoặc đổi cổng trong `docker-compose.yml` và `.env`.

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

Test e2e cần PostgreSQL đang chạy và dùng database riêng (`TEST_DATABASE_URL`). Database này bị xóa và dựng lại bằng migration mỗi lần chạy.

## Biến môi trường

Thiếu hoặc sai một biến thì app không khởi động.

| Biến | Ý nghĩa |
|---|---|
| `NODE_ENV` | `development`, `test` hoặc `production` |
| `PORT` | Cổng HTTP |
| `DATABASE_URL` | Chuỗi kết nối PostgreSQL |
| `JWT_SECRET` | Khóa ký access token, ít nhất 32 ký tự. Khi deploy phải dùng chuỗi ngẫu nhiên: `openssl rand -base64 48` |
| `SEED_ADMIN_PASSWORD`, `SEED_DEMO_PASSWORD` | Chỉ dùng cho `npm run seed`, ít nhất 8 ký tự |
| `TEST_DATABASE_URL` | Chỉ dùng cho e2e, tên database phải kết thúc bằng `_test` |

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
| GET | `/api/v1/bookings/me` | Đăng nhập, chỉ thấy booking của mình |
| GET | `/api/v1/bookings/:id` | Người đặt, chủ sân, ADMIN |
| POST | `/api/v1/bookings/:id/cancel` | Người đặt |
| GET | `/api/v1/courts/:id/bookings` | Chủ sân, ADMIN; có thêm tên người đặt |

```json
{
  "courtId": "...",
  "startAt": "2026-12-25T10:00:00+07:00",
  "endAt": "2026-12-25T11:30:00+07:00"
}
```

- Giờ bắt đầu và kết thúc ở phút 00 hoặc 30, dài từ 1 đến 4 giờ, trong giờ mở cửa của một ngày.
- Phải ở tương lai và kết thúc trong vòng 30 ngày tới.
- `startAt`, `endAt` bắt buộc có múi giờ (`+07:00` hoặc `Z`). Response luôn là UTC.
- Khoảng thời gian không gồm giờ kết thúc: 10:00-11:00 và 11:00-12:00 không trùng nhau.
- Trùng giờ thì trả `409 SLOT_TAKEN`. Hủy xong thì giờ đó đặt lại được.
- Booking CONFIRMED chỉ hủy được khi còn ít nhất 2 giờ.

## Định dạng lỗi

Mọi lỗi trả về cùng một dạng:

```json
{ "code": "VALIDATION_ERROR", "message": "Validation failed", "details": ["..."] }
```

## Tài liệu

- [PLAN.md](PLAN.md): spec
- [docs/erd.md](docs/erd.md): sơ đồ database
- [docs/DECISIONS.md](docs/DECISIONS.md): các quyết định kỹ thuật
