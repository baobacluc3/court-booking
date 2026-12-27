# PLAN: Court Booking API (NestJS)

API đặt sân thể thao, dùng làm project portfolio khi ứng tuyển Junior Backend.
File này là spec. Claude Code đọc file này trước mỗi phase và build đúng theo nó.

## 1. Mục tiêu

- Chạy được bằng một lệnh, có link demo, Swagger, test và CI.
- Trọng tâm kỹ thuật: **không bao giờ có hai booking còn hiệu lực trùng giờ trên cùng một sân**, kể cả khi nhiều request đến cùng lúc.
- Chủ repo phải giải thích được mọi dòng code khi phỏng vấn. Code đơn giản, dễ đọc được ưu tiên hơn code "xịn".

**Không làm:** microservices, Kafka, Kubernetes, CQRS, GraphQL, thanh toán bằng tiền thật.

Web đặt sân nằm trong `web/` và có kế hoạch riêng: [docs/FRONTEND_PLAN.md](docs/FRONTEND_PLAN.md).

## 2. Quy tắc làm việc cho Claude Code

1. Mỗi lần chỉ làm **một phase**. Xong thì dừng, chờ tôi xác nhận rồi mới sang phase sau.
2. Đầu phase: nêu ngắn gọn các file sẽ tạo hoặc sửa. Chỗ nào spec chưa rõ và ảnh hưởng đến schema hoặc API thì hỏi tôi, đừng tự đoán.
3. Cuối phase, chạy `npm run lint`, `npm run build`, `npm test`, `npm run test:e2e` và cho tôi xem kết quả. Còn lỗi thì phase chưa xong. Không skip, xóa hay nới lỏng test để cho pass.
4. Sau đó:
   - Thêm vào `docs/DECISIONS.md` các quyết định của phase: vấn đề, cách chọn, cách đã loại, lý do.
   - Giải thích cho tôi luồng code chính bằng tiếng Việt.
   - Hỏi tôi các câu ở mục "Tự kiểm tra" của phase, chờ tôi trả lời rồi góp ý.
   - Đề xuất cách chia commit theo Conventional Commits. Chỉ commit khi tôi đồng ý.
5. Không thêm thư viện ngoài mục 3 nếu chưa hỏi. NestJS 12 có sẵn package cho idempotency, webhook, authentication, nhưng project này **tự viết các phần đó** để học.
6. Không ghi số liệu hiệu năng nếu chưa đo thật. Không commit `.env` hay secret.
7. NestJS 12 có thể mới hơn kiến thức của bạn. Không chắc API nào thì tra https://docs.nestjs.com/llms.txt.

## 3. Stack

| Phần | Chọn |
|---|---|
| Runtime | Node.js bản LTS hiện hành, npm |
| Framework | NestJS 12, TypeScript strict, ESM |
| Database | PostgreSQL 16 trở lên, TypeORM 1.x, `@nestjs/typeorm` |
| Validate | `class-validator`, `class-transformer`; env cũng validate bằng class-validator |
| Auth | `@nestjs/jwt`, `argon2`, guard tự viết (không dùng Passport) |
| Queue, cache | Redis, `@nestjs/bullmq`, `bullmq` (từ phase 4) |
| Khác | `@nestjs/config`, `@nestjs/swagger`, `@nestjs/throttler`, `@nestjs/terminus`, `nestjs-pino`, `helmet`, `@nestjs/serve-static` (phục vụ web đã build) |
| Test | Vitest và Supertest (mặc định của NestJS 12, không dùng Jest) |
| Web | React 19, React Router 8, TanStack Query 5, Tailwind CSS 4, Vite 8, TypeScript 6, font Archivo |
| Test web | Vitest, Testing Library, happy-dom, oxlint; Playwright từ phase W2 |

**Lưu ý với ESM (phần API, không áp cho `web/`):**
- Import tương đối phải có đuôi `.js`. Mock dùng `vi.fn()`.
- Quan hệ hai chiều giữa entity dùng kiểu `Relation<T>` của TypeORM để tránh lỗi circular import.
- DTO và class được inject phải import thường, không dùng `import type`, nếu không validation và DI sẽ mất metadata.

## 4. Cấu trúc

```
src/
  common/        # decorators, guards, filters, pagination
  config/        # schema và validate env
  database/      # data-source, migrations/, seeds/
  health/
  auth/  users/  courts/  bookings/  payments/
test/            # e2e
web/             # web React, package riêng
docs/            # DECISIONS.md, erd.md (Mermaid)
```

- Controller chỉ xử lý HTTP. Nghiệp vụ nằm ở service.
- Service dùng trực tiếp `Repository` của TypeORM, không bọc thêm lớp repository.
- `synchronize: false` ở mọi môi trường. Schema chỉ thay đổi qua migration.

## 5. Nghiệp vụ

### Vai trò
| Vai trò | Quyền |
|---|---|
| USER | Xem sân, đặt sân, xem và hủy booking của mình |
| OWNER | Như USER, thêm: quản lý sân của mình, xem booking trên sân của mình |
| ADMIN | Như OWNER nhưng trên mọi sân, thêm: đổi role người dùng |

Đăng ký luôn tạo USER; client gửi field `role` thì trả 400. ADMIN đầu tiên tạo bằng seed.

### Quy tắc đặt sân
- Giờ bắt đầu và kết thúc rơi vào phút 00 hoặc 30. Thời lượng từ 1 đến 4 giờ.
- Phải ở tương lai, không quá 30 ngày, và nằm trong giờ mở cửa của sân trong cùng một ngày.
- Lưu `timestamptz` (UTC). Giờ mở cửa hiểu theo `Asia/Ho_Chi_Minh`.
- Khoảng thời gian là nửa mở `[start, end)`: 10:00-11:00 và 11:00-12:00 không trùng nhau.
- Server tính tiền và lưu vào booking. Đổi giá sân không ảnh hưởng booking cũ. Tiền là số nguyên VND.
- Chỉ được hủy booking CONFIRMED khi còn ít nhất 2 giờ trước giờ bắt đầu.

### Trạng thái booking
```
PENDING ──thanh toán thành công──> CONFIRMED ──hủy trước 2 giờ──> CANCELLED
   ├──người dùng hủy──> CANCELLED
   └──quá 10 phút──> EXPIRED
```
Mọi chuyển trạng thái dùng UPDATE có điều kiện trạng thái cũ (`WHERE id = ? AND status = 'PENDING'`) rồi kiểm tra số dòng bị ảnh hưởng. Mục đích là để hết hạn, hủy và thanh toán xảy ra cùng lúc thì chỉ một bên thắng.

## 6. Database

**users:** id uuid PK, email (unique, lưu chữ thường), password_hash, full_name, role, created_at, updated_at

**refresh_tokens:** id uuid PK, user_id FK, family_id uuid, token_hash (unique), expires_at, revoked_at null, created_at

**courts:** id uuid PK, owner_id FK, name, sport (FOOTBALL, BADMINTON, TENNIS, PICKLEBALL), district, address, price_per_hour int > 0, open_time time, close_time time, is_active bool, created_at, updated_at

**bookings:** id uuid PK, court_id FK, user_id FK, start_at timestamptz, end_at timestamptz, status, total_price int, expires_at timestamptz null, created_at, updated_at

**payments** (phase 5): id uuid PK, booking_id FK, provider, provider_ref (unique), amount int, status (PENDING, SUCCEEDED, FAILED, REFUND_REQUIRED), created_at, updated_at

**webhook_events** (phase 5): provider, event_id, received_at, PK (provider, event_id)

Constraint quan trọng nhất, viết bằng raw SQL trong migration:

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE bookings ADD CONSTRAINT bookings_valid_range CHECK (end_at > start_at);

ALTER TABLE bookings ADD CONSTRAINT bookings_no_overlap
EXCLUDE USING gist (
  court_id WITH =,
  tstzrange(start_at, end_at) WITH &&
) WHERE (status IN ('PENDING', 'CONFIRMED'));
```

Tạo booking bằng `INSERT ... ON CONFLICT DO NOTHING` (TypeORM: `.orIgnore()`). Không ghi được dòng nào nghĩa là giờ đã có người đặt, trả `409 SLOT_TAKEN`. Không dùng INSERT thường rồi bắt mã `23P01`: nhiều INSERT cùng lúc vào một giờ sẽ chờ lẫn nhau thành deadlock (đã đo, xem DECISIONS.md). Index khác chỉ thêm ở phase 6, sau khi đã xem `EXPLAIN ANALYZE`.

## 7. API (prefix `/api/v1`)

| Method | Path | Quyền | Phase |
|---|---|---|---|
| GET | /health | Public | 0 |
| POST | /auth/register, /auth/login, /auth/refresh, /auth/logout | Public | 1 |
| GET | /users/me | Đăng nhập | 1 |
| PATCH | /users/:id/role | ADMIN | 2 |
| GET | /courts, /courts/:id | Public | 2 |
| POST | /courts | OWNER, ADMIN | 2 |
| PATCH, DELETE | /courts/:id | Chủ sân, ADMIN | 2 |
| GET | /courts/:id/availability?date=YYYY-MM-DD | Public | 3 |
| POST | /bookings | Đăng nhập | 3 |
| GET | /bookings/me | Đăng nhập | 3 |
| GET | /bookings/:id | Người đặt, chủ sân, ADMIN | 3 |
| POST | /bookings/:id/cancel | Người đặt | 3 |
| POST | /bookings/:id/confirm | Chủ sân, ADMIN | 3 |
| GET | /courts/:id/bookings | Chủ sân, ADMIN | 3 |
| GET | /bookings/pending | OWNER, ADMIN | W4 |
| POST | /bookings/:id/payments | Người đặt | 5 |
| POST | /payments/webhook | Public, kiểm tra chữ ký | 5 |
| GET | /bookings/upcoming | OWNER, ADMIN | W6 |
| GET, POST | /fake-gateway/:providerRef | Public, đóng vai cổng thanh toán | W6 |

- `DELETE /courts/:id` chỉ đặt `is_active = false`, không xóa dữ liệu.
- Danh sách: `page`, `limit` (mặc định 20, tối đa 100), trả `{ data, meta: { page, limit, total } }`. `GET /courts` lọc theo `sport`, `district`, `minPrice`, `maxPrice`, sắp xếp theo whitelist.
- Mọi lỗi có dạng `{ "code": "SLOT_TAKEN", "message": "...", "details": [] }`. Không lộ stack trace hay lỗi SQL.
- 400 dữ liệu sai, 401 chưa đăng nhập, 403 không đủ quyền, 404 không tồn tại, 409 xung đột trạng thái.

## 8. Các phase

**Bản tối thiểu để nộp CV:** phase 0, 1, 2, 3, 7. Phase 4, 5, 6 là điểm cộng, chọn 1-2. Phase 5 cần phase 4.

Các phase của web, W0 đến W6, nằm ở [docs/FRONTEND_PLAN.md](docs/FRONTEND_PLAN.md).

### Phase 0: Khởi tạo
- [ ] Trong thư mục đang chứa file này, chạy:
  `npx @nestjs/cli@12 new court-booking --directory . -p npm --strict --type esm --no-observe --skip-skills --no-interactive`
- [ ] Tạo `CLAUDE.md` thật ngắn: dòng đầu `@AGENTS.md`, sau đó các lệnh hay dùng và câu "Spec nằm ở PLAN.md, làm từng phase, tuân thủ mục 2".
- [ ] `docker-compose.yml` có PostgreSQL và healthcheck. Có database dev và database test riêng.
- [ ] Config validate env, thiếu biến thì app không khởi động. Có `.env.example`.
- [ ] TypeORM data-source, script `migration:generate`, `migration:run`, `migration:revert`, `seed`.
- [ ] ValidationPipe toàn cục (`whitelist`, `forbidNonWhitelisted`, `transform`), exception filter, Swagger tại `/docs`, pino, helmet, `/health` kiểm tra DB.
- [ ] GitHub Actions: lint, build, unit test, e2e với PostgreSQL service.

**Xong khi:** clone mới, làm theo README là chạy được; `/health` trả 200; tắt DB thì `/health` trả 503; CI xanh.
**Tự kiểm tra:** Middleware, guard, interceptor, pipe, filter chạy theo thứ tự nào? Vì sao không dùng `synchronize: true`?

### Phase 1: Auth
- [ ] Hash mật khẩu bằng argon2id. Login sai email hay sai mật khẩu trả cùng một lỗi.
- [ ] Access token JWT sống 15 phút. Refresh token là chuỗi ngẫu nhiên 32 byte, sống 7 ngày, DB chỉ lưu SHA-256.
- [ ] Refresh thì thu hồi token cũ và cấp token mới cùng `family_id`. Token đã thu hồi mà bị dùng lại thì thu hồi cả family.
- [ ] Guard JWT toàn cục, mở route bằng `@Public()`. Decorator `@CurrentUser()`.
- [ ] Rate limit cho login và register. Không log mật khẩu và token.

**Xong khi** e2e có: đăng ký trùng email → 409; gửi `role: ADMIN` khi đăng ký → 400; token cũ dùng lại → 401 và token mới cùng family cũng bị vô hiệu; logout xong refresh → 401.
**Tự kiểm tra:** Vì sao hash refresh token bằng SHA-256 mà mật khẩu thì dùng argon2? Access token bị lộ thì sao?

### Phase 2: Sân và phân quyền
- [ ] `@Roles()` và RolesGuard. Kiểm tra quyền sở hữu nằm ở service.
- [ ] CRUD sân, lọc, sắp xếp, phân trang.
- [ ] Seed: 1 admin, 2 owner, 3 user, khoảng 30 sân.

**Xong khi** e2e có: USER tạo sân → 403; OWNER A sửa sân của OWNER B → 403; `limit=1000` → 400; sân đã ẩn không có trong danh sách public.
**Sau phase này:** deploy thử một lần (xem phase 7) để phát hiện lỗi môi trường sớm.
**Tự kiểm tra:** RolesGuard đã chặn được OWNER A sửa sân của B chưa, vì sao?

### Phase 3: Đặt sân (quan trọng nhất)
- [ ] Migration có `bookings_no_overlap` như mục 6.
- [ ] Tạo booking theo quy tắc mục 5. Hàm validate giờ và tính giá là hàm thuần, có unit test, nhận `now` qua tham số.
- [ ] Availability trả các khoảng còn trống trong ngày.
- [ ] Hủy và xem booking theo đúng quyền.
- [ ] Phase này chưa có thanh toán, booking dừng ở PENDING và chưa tự hết hạn (`expires_at` để null). Nếu bỏ qua phase 5, hỏi tôi để thêm endpoint cho chủ sân xác nhận booking.

**Xong khi** e2e có:
- 20 request đồng thời cùng sân, cùng giờ → đúng 1 request 201, 19 request 409, DB có đúng 1 dòng.
- 10:00-11:00 rồi 11:00-12:00 → cả hai 201. 10:30-11:30 → 409.
- Hủy xong đặt lại đúng giờ đó → 201.
- User A xem hoặc hủy booking của user B → 403.

**Chứng minh test có giá trị:** tạm bỏ constraint, chạy lại test đồng thời để thấy nó fail, rồi khôi phục. Ghi kết quả vào DECISIONS.md.
**Tự kiểm tra:** Vì sao SELECT kiểm tra trước rồi INSERT vẫn bị trùng? So với `SELECT ... FOR UPDATE` hoặc khóa bằng Redis thì constraint hơn, kém gì?

### Phase 4: Tự hủy booking quá hạn (điểm cộng)
- [ ] Thêm Redis vào compose và CI. Đặt `expires_at` là 10 phút sau khi tạo.
- [ ] Sau khi lưu booking, thêm delayed job BullMQ, `jobId` gắn với booking id, có retry và backoff.
- [ ] Job lặp mỗi phút quét booking PENDING đã quá `expires_at`, phòng khi thêm job thất bại.
- [ ] Đóng app thì worker và kết nối đóng gọn.

**Xong khi:** job chạy hai lần không gây lỗi; job không động tới booking đã CONFIRMED; hết hạn xong giờ đó đặt lại được. Test không chờ thật 10 phút.
**Tự kiểm tra:** Redis chết đúng lúc vừa lưu booking thì chuyện gì xảy ra?

### Phase 5: Thanh toán giả lập (điểm cộng, cần phase 4)
- [ ] Interface `PaymentProvider` và `FakePaymentProvider`, không cần tài khoản bên ngoài. Ghi rõ trong README đây là giả lập.
- [ ] Webhook ký HMAC-SHA256 trên raw body kèm timestamp, so sánh bằng `timingSafeEqual`, từ chối timestamp lệch quá 5 phút.
- [ ] Trong một transaction: ghi `webhook_events`, cập nhật payment, chuyển booking sang CONFIRMED. Event trùng thì trả 200 và không làm gì thêm.
- [ ] Số tiền không khớp thì không xác nhận. Tiền về sau khi booking đã EXPIRED hoặc CANCELLED thì payment là `REFUND_REQUIRED`, không hồi sinh booking.
- [ ] Hủy booking đã CONFIRMED thì payment chuyển `REFUND_REQUIRED`.
- [ ] Tùy chọn: thêm provider sandbox thật (VNPay hoặc Stripe). Hỏi tôi trước.

**Xong khi** test có: cùng event gửi 5 lần song song → xử lý 1 lần; sai chữ ký → 401 và DB không đổi; thanh toán và hết hạn cùng lúc → trạng thái cuối nhất quán.
**Tự kiểm tra:** Vì sao cổng thanh toán có thể gọi webhook nhiều lần?

### Phase 6: Đo và tối ưu (điểm cộng)
- [ ] Script tạo khoảng 100.000 sân và 500.000 booking ở database riêng.
- [ ] Đo `GET /courts` và `GET /bookings/me` bằng autocannon hoặc k6. Lưu lệnh, cấu hình máy, p50 và p95.
- [ ] Đọc `EXPLAIN ANALYZE`, thêm index cần thiết, đo lại cùng điều kiện.
- [ ] Nếu đã có Redis: cache danh sách sân với TTL ngắn và xóa cache khi sân thay đổi. Đo lại.
- [ ] Ghi bảng trước/sau vào `docs/BENCHMARK.md`, kể cả khi kết quả không cải thiện.

**Tự kiểm tra:** Index làm chậm thao tác nào? Khi nào PostgreSQL bỏ qua index?

### Phase 7: Deploy và README
- [ ] Dockerfile multi-stage, chạy bằng user không phải root, có `.dockerignore`.
- [ ] Hỏi tôi muốn deploy ở đâu, kiểm tra giá và giới hạn hiện tại của nền tảng đó. Tôi tự tạo tài khoản và nhập secret.
- [ ] Nền tảng phải hỗ trợ extension `btree_gist`. Migration chạy một lần khi deploy, không chạy trong từng instance.
- [ ] Bản demo có tài khoản USER và OWNER để dùng thử. Không công khai tài khoản ADMIN.
- [ ] README: giới thiệu 3 câu, link demo và Swagger, tài khoản thử, ERD, cách chạy, cách test, mục "Bài toán đặt trùng và cách giải", hạn chế còn lại.

**Xong khi:** người lạ mở link, đăng nhập và đặt được sân qua Swagger; clone về chạy được theo README trên máy sạch.

## 9. Review cuối

Dùng một subagent chưa tham gia viết code để đối chiếu toàn bộ repo với PLAN.md, tập trung vào: lỗ hổng phân quyền, race condition, thiếu test cho các tình huống đã nêu, secret bị commit, README sai thực tế. Báo cáo lỗi theo mức độ, tôi quyết định sửa gì.
