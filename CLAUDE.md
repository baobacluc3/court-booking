@AGENTS.md

Spec nằm ở PLAN.md, làm từng phase, tuân thủ mục 2.
Web nằm ở `web/`, spec ở docs/FRONTEND_PLAN.md, cũng làm từng phase. Trong `web/`, import tương đối giữ đuôi `.ts`, `.tsx`.
Khi AGENTS.md mâu thuẫn với PLAN.md thì theo PLAN.md (ví dụ: auth, idempotency, webhook tự viết; không dùng Observe).

## Lệnh hay dùng

- `docker compose up -d --wait`: PostgreSQL (database dev và test)
- `npm run start:dev`
- `npm run lint`, `npm run build`, `npm test`, `npm run test:e2e`
- `npm run migration:generate -- src/database/migrations/Ten`, `migration:run`, `migration:revert`
- `npm run seed`
- Web: `npm run dev --prefix web` (cổng 5173, cần API đang chạy), `npm run lint --prefix web`, `npm run build --prefix web`, `npm test --prefix web`
- Test trên trình duyệt: `npm run e2e --prefix web` (cần API ở cổng 3000, dữ liệu seed và web đã build)
