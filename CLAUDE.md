@AGENTS.md

Spec nằm ở PLAN.md, làm từng phase, tuân thủ mục 2.
Khi AGENTS.md mâu thuẫn với PLAN.md thì theo PLAN.md (ví dụ: auth, idempotency, webhook tự viết; không dùng Observe).

## Lệnh hay dùng

- `docker compose up -d --wait`: PostgreSQL (database dev và test)
- `npm run start:dev`
- `npm run lint`, `npm run build`, `npm test`, `npm run test:e2e`
- `npm run migration:generate -- src/database/migrations/Ten`, `migration:run`, `migration:revert`
- `npm run seed`
