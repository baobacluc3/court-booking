# Court Booking API

REST API đặt sân thể thao, viết bằng NestJS 12, TypeScript và PostgreSQL.
Mục tiêu kỹ thuật chính: không bao giờ có hai booking còn hiệu lực trùng giờ trên cùng một sân.

**Trạng thái:** mới xong Phase 0 (khung dự án). Chưa có đăng nhập, sân hay đặt sân. Lộ trình ở [PLAN.md](PLAN.md).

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

Test e2e cần PostgreSQL đang chạy và dùng database riêng (`TEST_DATABASE_URL`).

## Biến môi trường

Thiếu hoặc sai một biến thì app không khởi động.

| Biến | Ý nghĩa |
|---|---|
| `NODE_ENV` | `development`, `test` hoặc `production` |
| `PORT` | Cổng HTTP |
| `DATABASE_URL` | Chuỗi kết nối PostgreSQL |
| `TEST_DATABASE_URL` | Chỉ dùng cho e2e, tên database phải kết thúc bằng `_test` |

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

## Định dạng lỗi

Mọi lỗi trả về cùng một dạng:

```json
{ "code": "VALIDATION_ERROR", "message": "Validation failed", "details": ["..."] }
```

## Tài liệu

- [PLAN.md](PLAN.md): spec
- [docs/DECISIONS.md](docs/DECISIONS.md): các quyết định kỹ thuật
