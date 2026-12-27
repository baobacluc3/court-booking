# Court Booking API

REST API đặt sân thể thao, viết bằng NestJS 12, TypeScript, PostgreSQL và Redis. Kèm web React trong `web/`.
Trọng tâm kỹ thuật: không bao giờ có hai booking còn hiệu lực trùng giờ trên cùng một sân, kể cả khi nhiều request đến cùng lúc.
Booking chưa được xác nhận sau 10 phút sẽ tự hết hạn và trả lại chỗ.

**Trạng thái:** xong phase 0 đến 5, đang làm phase 7 (deploy). Thanh toán là giả lập, không có tiền thật. Web đã xong, sẽ deploy cùng API. Lộ trình ở [PLAN.md](PLAN.md) và [docs/FRONTEND_PLAN.md](docs/FRONTEND_PLAN.md).

## Demo

Chưa deploy. Hướng dẫn ở [docs/DEPLOY.md](docs/DEPLOY.md).
<!-- Sau khi deploy, thay dòng trên bằng: link web, link Swagger, mật khẩu demo. Không ghi mật khẩu ADMIN. -->

![Trang đặt sân: dải giờ của một ngày vẽ như mặt sân, giờ đã có người đặt bị gạch chéo, giờ đang chọn màu vàng](docs/images/court-page.png)

Đi hết luồng đặt sân trên web:

1. Đăng nhập bằng `user1@example.com`, chọn môn **Tennis** hoặc **Bóng đá** (các sân này có số lẻ ở cuối tên), mở một sân, chọn ngày giờ (còn hơn 2 giờ nữa mới tới, để hủy được ở bước 5) rồi bấm **Đặt sân**. Chỗ được giữ 10 phút.
2. Bấm **Thanh toán** để sang trang cổng thanh toán giả lập, không cần thẻ. Bấm **Trả** thì lượt đặt chuyển sang **Đã xác nhận** ngay. Nút còn lại cho xem trường hợp thanh toán thất bại, sau đó thanh toán lại được.
3. Mở một cửa sổ ẩn danh, đăng nhập bằng `owner1@example.com`, vào **Chờ xác nhận** rồi **Sắp tới**: lượt vừa trả nằm ở đó. Cần cửa sổ ẩn danh vì các tab thường dùng chung một phiên đăng nhập.
4. Khách cũng có thể trả tại sân: đặt một lượt khác và không bấm **Thanh toán**. Chủ sân bấm **Xác nhận** ở trang **Chờ xác nhận**, trang của khách tự chuyển sang **Đã xác nhận**, không cần tải lại.
5. Hủy lượt đã trả: giờ đó mở lại cho người khác, và trang ghi số tiền đang chờ hoàn.

Sân số lẻ là của `owner1@example.com`, sân số chẵn là của `owner2@example.com`.

![Trang lượt đặt: thời gian giữ chỗ còn lại và bước tiếp theo là thanh toán](docs/images/payment-step.png)

![Trang của chủ sân: các lượt đặt đang chờ, thời gian còn lại và nút xác nhận](docs/images/owner-page.png)

### Thử bằng Swagger

Mở `/docs` rồi đặt một sân:

1. `POST /auth/login` với tài khoản `user1@example.com`. Trình duyệt tự giữ cookie đăng nhập, không cần bấm **Authorize**.
2. `GET /courts`, chép `id` của một sân.
3. `GET /courts/{id}/availability` với `date` là ngày mai để xem giờ trống.
4. `POST /bookings` với `courtId` và giờ trong khoảng trống, dài 1 đến 4 giờ. Giờ gửi lên là UTC: 10:00 ở Việt Nam là `03:00:00.000Z`. Ngày mẫu có sẵn trên Swagger đã qua, phải sửa lại.
5. Gửi lại đúng request đó: nhận `409 SLOT_TAKEN`.
6. Đăng nhập bằng `owner1@example.com` hoặc `owner2@example.com` (tùy sân của ai) và gọi `POST /bookings/{id}/confirm` trong vòng 10 phút. Trang này và web dùng chung cookie đăng nhập, nên đang mở web bằng tài khoản khác thì mở Swagger ở cửa sổ ẩn danh. Muốn thử thanh toán thay cho bước này thì xem mục [Thanh toán](#thanh-toán-giả-lập).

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
- Ghi bằng `INSERT ... ON CONFLICT DO NOTHING` để nhiều người cùng bấm một giờ không làm PostgreSQL deadlock.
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

### Web

Web là package riêng trong `web/`. Mở terminal thứ hai, để API vẫn chạy:

```bash
npm ci --prefix web
```

```bash
npm run dev --prefix web
```

Mở http://localhost:5173. Vite chuyển các request `/api` sang cổng 3000; đổi `PORT` thì sửa cả `web/vite.config.ts`.

Muốn trang đăng nhập có nút vào thẳng bằng tài khoản demo thì tạo `web/.env` trước khi chạy hoặc build:

```bash
cp web/.env.example web/.env
```

Để xem như bản deploy, build web rồi mở http://localhost:3000, vì API phục vụ luôn `web/dist`:

```bash
npm run build --prefix web
```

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

Các lệnh trên chỉ kiểm tra API. Web có bộ lệnh riêng, không cần database:

```bash
npm run lint --prefix web
```

```bash
npm run build --prefix web
```

```bash
npm test --prefix web
```

Test trên trình duyệt thật (Playwright) cần Google Chrome, API đang chạy ở cổng 3000 với dữ liệu mẫu, và web đã build. Test dùng database dev, không dùng database của e2e:

```bash
npm run e2e --prefix web
```

Đổi `SEED_DEMO_PASSWORD` thì đặt biến đó cho cả lệnh này. API chạy ở địa chỉ khác thì đặt `BASE_URL`. Mỗi lần chạy đăng nhập 6 lần, mà API chỉ cho 10 lần mỗi phút, nên muốn chạy lại thì chờ một phút.

## Biến môi trường

Thiếu hoặc sai một biến thì app không khởi động. Khi `NODE_ENV=production`, hai khóa mẫu trong `.env.example` cũng bị từ chối.

| Biến | Ý nghĩa |
|---|---|
| `NODE_ENV` | `development`, `test` hoặc `production` |
| `PORT` | Cổng HTTP |
| `DATABASE_URL` | Chuỗi kết nối PostgreSQL |
| `REDIS_URL` | Chuỗi kết nối Redis, dùng cho hàng đợi |
| `JWT_SECRET` | Khóa ký access token, ít nhất 32 ký tự. Khi deploy phải dùng chuỗi ngẫu nhiên: `openssl rand -base64 48` |
| `PAYMENT_WEBHOOK_SECRET` | Khóa ký webhook thanh toán, ít nhất 32 ký tự, khác `JWT_SECRET` |
| `CLIENT_IP_HEADER` | Không bắt buộc. Header chứa IP thật của client, dùng cho rate limit. Chỉ đặt khi app chạy sau proxy luôn ghi đè header này (Railway: `x-real-ip`) |
| `SEED_ADMIN_PASSWORD`, `SEED_DEMO_PASSWORD` | Chỉ dùng cho `npm run seed`, ít nhất 8 ký tự |
| `TEST_DATABASE_URL` | Chỉ dùng cho e2e, tên database phải kết thúc bằng `_test` |
| `TEST_REDIS_URL` | Chỉ dùng cho e2e, phải khác `REDIS_URL` (ví dụ `/1` thay vì `/0`) |
| `VITE_DEMO_PASSWORD` | Không bắt buộc, chỉ dùng khi build web. Có thì trang đăng nhập hiện nút dùng thử. Giá trị nằm trong file JS nên ai cũng đọc được |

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
| POST | `/api/v1/auth/login` | 204, đặt cookie `access_token` và `refresh_token` |
| POST | `/api/v1/auth/refresh` | 204, đặt cặp cookie mới; refresh token cũ hết dùng được |
| POST | `/api/v1/auth/logout` | 204, xóa hai cookie |
| GET | `/api/v1/users/me` | 200, cần đăng nhập |

Hai token chỉ nằm trong cookie `httpOnly`, không có trong JSON. Trình duyệt và Swagger tự gửi cookie.
Access token sống 15 phút, refresh token sống 7 ngày và chỉ dùng được một lần.

Gọi bằng curl thì lưu cookie vào file:

```bash
curl -c cookies.txt --json '{"email":"user1@example.com","password":"demo-dev-password"}' http://localhost:3000/api/v1/auth/login
```

```bash
curl -b cookies.txt http://localhost:3000/api/v1/users/me
```

Script cũng có thể gửi access token qua header `Authorization: Bearer <token>`. POST, PATCH, DELETE từ một trang ở origin khác bị chặn 403.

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
| GET | `/api/v1/bookings/pending` | OWNER, ADMIN; các lượt đang chờ trên mọi sân mình quản lý |
| GET | `/api/v1/bookings/upcoming` | OWNER, ADMIN; các lượt đã xác nhận và chưa chơi xong trên những sân đó |
| GET | `/api/v1/bookings/:id` | Người đặt, chủ sân, ADMIN |
| POST | `/api/v1/bookings/:id/cancel` | Người đặt |
| POST | `/api/v1/bookings/:id/confirm` | Chủ sân, ADMIN |
| GET | `/api/v1/courts/:id/bookings` | Chủ sân, ADMIN |

Booking mới ở trạng thái PENDING và giữ chỗ 10 phút. Khách trả tiền hoặc chủ sân xác nhận thì chuyển sang CONFIRMED. Quá 10 phút thì chuyển sang EXPIRED và giờ đó đặt lại được.
Việc này do một delayed job BullMQ cho từng booking thực hiện, cộng với một job quét mỗi phút phòng khi delayed job bị mất.
Redis chết thì vẫn đặt sân được, chỉ có việc hết hạn bị trễ tới khi Redis chạy lại.

## Thanh toán (giả lập)

`FakePaymentProvider` đóng vai cổng thanh toán: không cần tài khoản bên ngoài, không có tiền thật.

| Method | Path | Quyền |
|---|---|---|
| POST | `/api/v1/bookings/:id/payments` | Người đặt. Gọi lại thì nhận đúng payment đang chờ. Mỗi booking có tối đa 10 payment, quá thì trả `409 TOO_MANY_PAYMENTS` |
| POST | `/api/v1/payments/webhook` | Cổng thanh toán, kiểm tra bằng chữ ký HMAC-SHA256 |
| GET | `/api/v1/fake-gateway/:providerRef` | Công khai. Cổng giả lập: xem giao dịch |
| POST | `/api/v1/fake-gateway/:providerRef` | Công khai. Cổng giả lập: trả tiền (`payment.succeeded`) hoặc thất bại (`payment.failed`) |

Trên web, nút **Thanh toán** ở trang lượt đặt mở payment rồi chuyển sang trang của cổng giả lập. Khách bấm trả thì cổng này không tự sửa gì trong database: nó ký một event và gửi webhook qua HTTP tới app, như cổng thật. Booking đổi trạng thái nhờ webhook đó, và `paymentStatus` của booking cho biết tiền đang ở đâu.

Muốn thử những trường hợp mà trang đó không có, như sai số tiền hay một event gửi hai lần, thì gọi `POST /bookings/:id/payments` rồi tự báo về bằng `providerRef` và `amount` nhận được:

```bash
npm run fake:pay -- --ref <providerRef> --amount <amount>
```

Booking chuyển sang CONFIRMED. Thêm `--event-id evt_1` và chạy hai lần: lần sau nhận `{"duplicate":true}`. Thêm `--failed` để báo thanh toán thất bại.

| Tình huống | Payment | Booking |
|---|---|---|
| Trả đủ tiền | SUCCEEDED | CONFIRMED |
| Thanh toán thất bại | FAILED | giữ PENDING, tạo payment mới được |
| Sai số tiền | REFUND_REQUIRED | giữ PENDING |
| Tiền về sau khi booking EXPIRED hoặc CANCELLED | REFUND_REQUIRED | không đổi |
| Trả hai lần cho một booking | cái sau là REFUND_REQUIRED | CONFIRMED |
| Hủy booking đã trả tiền | REFUND_REQUIRED | CANCELLED |

## Định dạng lỗi

Mọi lỗi trả về cùng một dạng:

```json
{ "code": "VALIDATION_ERROR", "message": "Validation failed", "details": ["..."] }
```

## Hạn chế còn lại

- Thanh toán là giả lập, kể cả trên bản deploy: ai cũng trả được tiền giả cho lượt đặt của mình.
- `REFUND_REQUIRED` chỉ là đánh dấu, trên web là "Chờ hoàn tiền". Sau đó khách thanh toán thành công bằng một payment khác thì web chỉ còn ghi "Đã thanh toán", không nhắc khoản cần hoàn nữa. Chưa có API hoàn tiền hay liệt kê payment cần hoàn.
- Tiền về sai số thì số tiền thực nhận chỉ nằm trong log, bảng `payments` chỉ lưu số tiền phải trả.
- Nếu webhook không bao giờ tới, booking tự hết hạn. Chưa có job hỏi lại cổng thanh toán để đối soát.
- `webhook_events` chưa được dọn, bảng lớn dần theo thời gian.
- Rate limit đếm trong bộ nhớ, chạy nhiều instance thì mỗi instance đếm riêng.
- Đổi role của một user thì access token cũ còn hiệu lực với role cũ tối đa 15 phút.
- Chưa có màn hình quản lý sân: thêm, sửa, ẩn sân phải gọi API. Chưa có API liệt kê sân đã ẩn; chủ sân phải giữ id để bật lại.
- Tài khoản demo dùng chung, nên dữ liệu trên bản demo có thể bị người khác sửa.
- Bảng `payments` chưa có index theo `booking_id`, nên đọc booking chậm dần khi bảng lớn. Số đo ở [docs/DECISIONS.md](docs/DECISIONS.md). Phase 6 (đo và tối ưu) chưa làm.

## Tài liệu

- [PLAN.md](PLAN.md): spec
- [docs/FRONTEND_PLAN.md](docs/FRONTEND_PLAN.md): spec của web
- [docs/erd.md](docs/erd.md): sơ đồ database
- [docs/DECISIONS.md](docs/DECISIONS.md): các quyết định kỹ thuật
- [docs/DEPLOY.md](docs/DEPLOY.md): deploy lên Railway
