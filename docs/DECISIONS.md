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
- **Chọn lúc đầu:** JSON body, vì API chưa có web và thử được ngay trên Swagger.
- **Đã đổi ở phase W2:** cookie `httpOnly`, xem mục "Web, phase W2". Có web thì cookie an toàn hơn trước XSS.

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
- **Hạn chế:** chạy nhiều instance thì mỗi instance đếm riêng. Sau proxy phải đặt `CLIENT_IP_HEADER`, nếu không mọi người dùng chung một IP: xem mục "Rate limit sau proxy" ở phase 7.

### UUID
- **Chọn:** `gen_random_uuid()` có sẵn trong PostgreSQL, tắt việc TypeORM tự cài extension.
- **Loại:** `uuid-ossp` (mặc định của TypeORM).
- **Lý do:** không cần quyền tạo extension mỗi lần kết nối. Phase 3 tạo `btree_gist` trong migration.

### Database test được dựng lại mỗi lần chạy e2e
- **Chọn:** `test/global-setup-e2e.ts` xóa sạch database test rồi chạy toàn bộ migration.
- **Loại:** `synchronize: true` cho riêng test.
- **Lý do:** test chạy trên đúng schema thật, và migration hỏng thì lộ ra ngay.

## Phase 2: Sân và phân quyền

### Hai lớp phân quyền
- **Vấn đề:** có quyền theo role và quyền theo chủ sở hữu.
- **Chọn:** `RolesGuard` xét role từ token; `CourtsService.findManaged()` xét chủ sân.
- **Loại:** guard tự đọc sân từ database.
- **Lý do:** service đằng nào cũng phải đọc sân. Guard không cần biết về bảng `courts`.
- **Lưu ý:** `RolesGuard` đăng ký sau `JwtAuthGuard` vì cần `request.user`.
- **Đã thử:** bỏ kiểm tra chủ sân thì 2 test fail, bỏ `RolesGuard` thì 3 test fail.

### Sân đã ẩn
- **Chọn:** `GET /courts/:id` trả 404. Chủ sân hoặc ADMIN bật lại bằng PATCH `isActive: true`.
- **Loại:** ẩn vĩnh viễn.
- **Hạn chế:** chưa có API liệt kê sân đã ẩn, chủ sân phải giữ id để bật lại.

### Chủ sân luôn là người tạo
- **Loại:** ADMIN gửi `ownerId` để tạo hộ.
- **Lý do:** bớt trường hợp phải kiểm tra. Gửi `ownerId` thì trả 400.

### Giờ mở cửa
- **Chọn:** phút 00 hoặc 30, giờ đóng tối đa 24:00. Điều kiện giờ đóng sau giờ mở là check constraint, vi phạm thì đổi mã `23514` thành `400 INVALID_OPENING_HOURS`.
- **Loại:** so sánh trong service.
- **Lý do:** PATCH có thể chỉ gửi một trong hai giờ. Hai PATCH cùng lúc có thể đều hợp lệ khi xét riêng nhưng sai khi gộp lại; database luôn thấy giá trị hiện tại.

### PATCH chỉ ghi field được gửi
- **Chọn:** `repository.update()` với đúng DTO.
- **Loại:** đọc entity, gán field rồi `save()`.
- **Lý do:** `save()` có thể ghi đè giá trị cũ lên thay đổi vừa xảy ra, ví dụ làm hiện lại sân vừa bị ẩn.
- **Lưu ý:** gửi `null` bị trả 400 nhờ `skipNullProperties: false`.

### Danh sách sân
- **Chọn:** phân trang bằng `page` và `limit`; `sort` và `order` theo whitelist; luôn sắp thêm theo `id`.
- **Lý do:** nhiều sân cùng giá mà không có `id` phân định thì một sân có thể nằm ở hai trang.
- **Giới hạn trên của số:** giá tối đa 100.000.000 VND mỗi giờ để tổng tiền 4 giờ vẫn vừa cột `int`; `page` tối đa 1.000.000 để OFFSET không vượt giới hạn.

### Đổi role
- **Chọn:** ADMIN không đổi được role của chính mình (403), để không lỡ mất ADMIN cuối cùng.
- **Hệ quả:** role mới có hiệu lực khi access token được làm mới, chậm nhất 15 phút. OWNER bị hạ xuống USER thì sân vẫn hiển thị, chỉ ADMIN quản lý được.

### Seed
- **Chọn:** mật khẩu lấy từ biến môi trường, ADMIN tách riêng với tài khoản demo. Chạy lại không tạo trùng.
- **Loại:** ghi mật khẩu trong code.
- **Lý do:** repo công khai, còn bản demo sẽ công khai mật khẩu USER và OWNER nhưng không công khai ADMIN.

## Phase 3: Đặt sân

### Endpoint xác nhận booking thủ công
- **Vấn đề:** phase này chưa có thanh toán nên booking dừng ở PENDING, không bao giờ tới CONFIRMED; PLAN yêu cầu hỏi trước khi quyết định.
- **Chọn:** thêm `POST /bookings/:id/confirm` (chủ sân hoặc ADMIN, chỉ chuyển PENDING → CONFIRMED), theo lựa chọn của chủ repo.
- **Lý do:** có booking CONFIRMED thật để demo, và để luật hủy "còn ít nhất 2 giờ" (mục 5) có đường chạy tới thay vì nằm chết trong code.

### Giờ Việt Nam: cộng cố định 7 tiếng thay vì dùng Intl timezone
- **Vấn đề:** cần đổi giữa UTC (lưu trong DB) và giờ địa phương (giờ mở cửa, ngày) để kiểm tra "trong cùng một ngày" và "trong giờ mở cửa".
- **Chọn:** `src/common/time/vietnam-time.ts` cộng/trừ thẳng 7 tiếng bằng số học `Date`, không dùng `Intl.DateTimeFormat({ timeZone: 'Asia/Ho_Chi_Minh' })`.
- **Loại:** dùng Intl timezone API.
- **Lý do:** Việt Nam không đổi giờ theo mùa (không DST) nên lệch UTC luôn là +7 cố định; cộng số học đơn giản hơn, không phụ thuộc dữ liệu ICU của môi trường chạy, và dễ viết unit test thuần.

### Thời lượng tính theo phút, giá làm tròn VND
- **Vấn đề:** giờ bắt đầu/kết thúc rơi vào phút 00 hoặc 30, "thời lượng 1-4 giờ" có thể hiểu là chỉ số giờ chẵn hoặc cho phép lẻ nửa giờ (1.5h, 2.5h...).
- **Chọn:** cho phép bất kỳ bội số 30 phút trong khoảng [60, 240] phút. Tiền = `round(giá_mỗi_giờ * phút / 60)`.
- **Lý do:** giờ mở/đóng cửa của sân đã ở lưới 30 phút (phase 2) nên không có lý do cấm đặt 1.5 giờ. Làm tròn vì giá mỗi giờ là số nguyên nhưng nhân với 1.5 có thể ra số lẻ; bắt buộc "tiền là số nguyên VND" (mục 5) nên phải tròn ở đâu đó thay vì để INSERT thất bại.

### Luật hủy: PENDING hủy lúc nào cũng được, CONFIRMED cần còn ít nhất 2 giờ
- **Vấn đề:** mục 5 chỉ nói rõ luật "còn ít nhất 2 giờ" cho CONFIRMED; không nói PENDING.
- **Chọn:** PENDING hủy bất cứ lúc nào (kể cả đã qua giờ bắt đầu, vì phase này booking chưa tự hết hạn); CONFIRMED áp dụng đúng luật 2 giờ.
- **Lý do:** luật 2 giờ bảo vệ chủ sân khỏi mất khách đã xác nhận sát giờ; booking chưa xác nhận (PENDING) chưa ai cam kết gì nên không cần giữ.
- **Mọi chuyển trạng thái là UPDATE có điều kiện** (`WHERE status IN (...)`), đúng mục 5: hai lần hủy cùng lúc, hoặc hủy trùng lúc chủ sân xác nhận, chỉ một bên thắng; bên thua nhận `409 BOOKING_NOT_CANCELLABLE`.

### Hủy chỉ dành cho người đặt, không phải chủ sân hay ADMIN
- **Chọn:** theo đúng bảng mục 7 (`POST /bookings/:id/cancel` chỉ ghi "Người đặt"), kể cả ADMIN cũng nhận 403.
- **Lý do:** bám sát bảng quyền trong spec thay vì mặc định thêm quyền cho ADMIN; muốn đổi thì chủ repo phải quyết định rõ ràng.

### Nhiều người cùng đặt một giờ: `ON CONFLICT DO NOTHING`
- **Vấn đề:** bản đầu dùng INSERT thường, bắt `23P01` để trả `409`, gặp deadlock `40P01` thì thử lại 2 lần. Không bao giờ có hai booking trùng giờ, nhưng đôi khi người thua nhận 500 sau khi chờ rất lâu, và test "20 request đồng thời" thỉnh thoảng đỏ.
- **Nguyên nhân:** với exclusion constraint, INSERT thường ghi dòng của mình vào index trước rồi mới quét xem có trùng không. Hai request cùng lúc đều thấy dòng của nhau và chờ nhau. PostgreSQL mất khoảng 1 giây mới phát hiện deadlock và hủy một bên; càng đông thì chuỗi này càng dài.
- **Chọn:** `INSERT ... ON CONFLICT DO NOTHING`. PostgreSQL tìm booking trùng trước khi ghi; có request khác đang đặt dở thì chờ nó xong. Không ghi được dòng nào thì trả `409 SLOT_TAKEN`. Constraint giữ nguyên và vẫn là thứ quyết định.
- **Loại:** tăng số lần thử lại (chỉ kéo dài thời gian chờ); khóa dòng của sân trước khi INSERT (cũng hết lỗi, nhưng người đặt hai giờ khác nhau trên cùng một sân phải chờ nhau).
- **Đo được** (image Docker, PostgreSQL 18, Redis, cùng một laptop, 20 request cùng bấm một giờ trống):

| Cách | Số lượt | Lượt có lỗi 500 | Lượt chậm nhất |
|---|---|---|---|
| INSERT thường, thử lại 2 lần | 17 | 1 | 59,1 giây |
| Khóa dòng của sân | 113 | 0 | 0,18 giây |
| `ON CONFLICT DO NOTHING` | 198 | 0 | 0,13 giây |

- **Nguồn:** [INSERT](https://www.postgresql.org/docs/18/sql-insert.html), và ghi chú đầu file [execIndexing.c](https://github.com/postgres/postgres/blob/REL_18_STABLE/src/backend/executor/execIndexing.c) của PostgreSQL.

### Hai controller cùng tiền tố `/courts` ở hai module khác nhau
- **Vấn đề:** `/courts/:id/availability` và `/courts/:id/bookings` cần dữ liệu booking, còn `/courts` gốc thuộc `CourtsModule`.
- **Chọn:** `CourtBookingsController` nằm trong `BookingsModule`, cùng tiền tố `courts` nhưng khác module; `BookingsModule` import `CourtsModule` để dùng `CourtsService`.
- **Loại:** đặt hai route này trong `CourtsController` và cho `CourtsModule` import `BookingsModule`.
- **Lý do:** tránh phụ thuộc vòng (`CourtsModule` ↔ `BookingsModule`); hướng phụ thuộc một chiều giống `AuthModule` dùng `UsersModule`.

### Chứng minh test có giá trị
- **Cách làm:** tạm comment hai dòng tạo extension `btree_gist` và constraint `bookings_no_overlap` trong migration, chạy lại riêng test "20 request đồng thời", rồi khôi phục.
- **Kết quả đo được:** không có constraint, cả 20 request đều nhận `201`, bảng `bookings` có đúng 20 dòng trùng giờ trên cùng một sân (lẽ ra phải là 1 dòng thắng + 19 lần `409`). Có constraint, kết quả đúng như mong đợi: 1×201, 19×409, 1 dòng trong DB.

### Số kết nối PostgreSQL tối đa
- **Vấn đề:** test "20 request đồng thời" occasionally timeout khi chạy cùng cả bộ e2e: pool mặc định của `pg` chỉ có 10 kết nối, 20 request cùng lúc phải xếp hàng, kéo dài thời gian giữ lock trên index GiST và làm tăng khả năng deadlock dây chuyền.
- **Chọn:** `extra: { max: 20 }` trong `databaseOptions`, áp dụng cho cả app chạy thật lẫn test.
- **Lý do:** đã chạy lại 3 lần liên tiếp toàn bộ e2e sau khi tăng pool, không còn timeout.
- **Về sau mới rõ:** pool 20 kết nối vẫn còn bị treo, vì nguyên nhân thật là deadlock. Đã sửa ở mục "Nhiều người cùng đặt một giờ".

## Phase 4: Tự hủy booking quá hạn

### PostgreSQL giữ sự thật, Redis chỉ nhắc việc
- **Vấn đề:** ghi booking vào PostgreSQL và thêm job vào Redis là hai hệ thống, không có transaction chung. Bước sau có thể thất bại khi bước trước đã xong.
- **Chọn:** hạn giữ chỗ nằm ở cột `expires_at`. Delayed job chỉ giúp hết hạn đúng lúc; job quét mỗi phút đọc `expires_at` nên bắt được mọi booking bị sót.
- **Loại:** chỉ dùng delayed job (mất job thì giờ đó bị khóa mãi); chỉ dùng job quét (đơn giản hơn nhưng trễ tới một phút); transactional outbox (thêm một bảng mà vẫn phải có job quét).
- **Khi Redis chết:** booking vẫn 201, việc hết hạn bị trễ tới khi Redis chạy lại.

### Không chờ Redis khi trả lời request
- **Vấn đề:** mất kết nối thì `queue.add()` không báo lỗi mà chờ kết nối lại, nên `await` sẽ treo `POST /bookings`.
- **Chọn:** gọi `add()` không `await`, có `.catch()` ghi log.
- **Loại:** `await` kèm `enableOfflineQueue: false`: `@nestjs/bullmq` cho worker dùng chung cấu hình kết nối với queue, mà worker thì cần chờ kết nối lại. BullMQ cũng ghi rõ cách này vẫn treo nếu Redis chết từ lúc khởi động.
- **Đã thử:** thêm lại `await` thì test "never answers" fail vì hết giờ.

### Job chạy hai lần vẫn đúng
- **Vấn đề:** BullMQ đảm bảo chạy ít nhất một lần, không phải đúng một lần.
- **Chọn:** `UPDATE ... WHERE id = ? AND status = 'PENDING' AND expires_at <= now`. Không khớp thì không làm gì và job vẫn thành công.
- **Đã thử:** bỏ `status = 'PENDING'` thì 2 test fail (booking CONFIRMED bị hết hạn); bỏ điều kiện `expires_at` thì test "does nothing before expires_at" fail.
- **Hệ quả:** hủy hoặc xác nhận booking không cần xóa job. Job tới hạn thấy không còn PENDING thì bỏ qua.

### `jobId`, retry và dọn job
- **Chọn:** `jobId` là id của booking nên mỗi booking có tối đa một job đang chờ. Thử 5 lần, chờ 1, 2, 4, 8 giây; vẫn lỗi thì còn job quét. Job xong thì xóa, giữ 1000 job lỗi gần nhất để xem lại.

### Lên lịch job quét khi worker sẵn sàng
- **Chọn:** `upsertJobScheduler` trong sự kiện `ready` của worker.
- **Loại:** gọi trong `onApplicationBootstrap`: Redis chết lúc khởi động thì phải chọn giữa treo app và bỏ luôn lịch.
- **Lý do:** app khởi động được khi chưa có Redis. Upsert nên khởi động lại hoặc chạy nhiều instance vẫn chỉ có một lịch.
- **Hạn chế:** `ready` chỉ phát một lần. Nếu Redis mất sạch dữ liệu khi app đang chạy thì lịch mất tới khi khởi động lại app. Compose bật AOF để dữ liệu sống qua lần khởi động lại Redis; khi deploy cũng cần Redis có persistence và `maxmemory-policy noeviction`.

### Đóng app
- **Chọn:** đóng worker ở `onModuleDestroy` (chờ job đang chạy, lúc này PostgreSQL còn mở), đóng queue ở `onApplicationShutdown` (sau khi HTTP xong). Mỗi bước tối đa 3 giây, quá thì ngắt kết nối.
- **Loại:** để mặc cho `@nestjs/bullmq` tự đóng. Thứ tự của nó đúng, nhưng `close()` chờ Redis trả lời.
- **Đã đo:** tắt Redis thật rồi `app.close()`: trước khi sửa quá 15 giây chưa xong, sau khi sửa khoảng 3 giây. `test/redis-outage.e2e-spec.ts` cắt kết nối TCP thật để giữ hành vi này.
- **Hệ quả:** job bị ngắt giữa chừng sẽ được chạy lại, và chạy lại là an toàn.

### `/health` không kiểm tra Redis
- **Lý do:** Redis chết thì API vẫn phục vụ được. Trả 503 sẽ khiến nền tảng deploy ngừng gửi request tới một app còn dùng tốt.

### Booking quá hạn nhưng job chưa chạy
- **Chọn:** `status` quyết định, không phải `expires_at`. Trong khoảng trễ đó booking vẫn giữ chỗ, và chủ sân vẫn xác nhận được.
- **Lý do:** cùng một luật với constraint `bookings_no_overlap`, vốn chỉ nhìn `status`.
- **Dữ liệu cũ:** booking tạo ở phase 3 có `expires_at` null nên không tự hết hạn. Project chưa deploy nên không viết migration cho chúng.

### Redis cho test
- **Chọn:** database số 1 trên cùng Redis (`TEST_REDIS_URL`).
- **Lý do:** nếu dùng chung với app dev đang chạy, worker của app dev sẽ lấy mất job của test.

### Thư viện ngoài bảng ở mục 3
- `ioredis`: driver Redis mà `bullmq` cần, tương tự `pg` với TypeORM.

## Phase 5: Thanh toán giả lập

### Webhook: một transaction cho tất cả
- **Vấn đề:** cổng thanh toán gửi một event nhiều lần, và app có thể chết giữa chừng.
- **Chọn:** ghi `webhook_events`, cập nhật payment và booking trong cùng một transaction. Trùng khóa chính `(provider, event_id)` thì trả 200 và không làm gì.
- **Loại:** ghi event trước ở transaction riêng: nếu bước sau lỗi, lần gửi lại bị coi là trùng và tiền bị mất dấu.
- **Đã thử:** ghi event ngoài transaction thì 2 test ở nhóm "when something goes wrong half way" fail. Bỏ kiểm tra trùng thì test "5 times in parallel" fail.
- **Hệ quả:** lỗi bất kỳ trả mã khác 2xx và không để lại gì trong DB, nên lần gửi lại chạy như lần đầu. Vì vậy ở đây không cần tự retry deadlock.

### Mọi luồng khóa booking trước
- **Vấn đề:** webhook đọc booking CONFIRMED, đúng lúc đó người dùng hủy, rồi webhook ghi SUCCEEDED. Kết quả: booking đã hủy mà vẫn giữ tiền. UPDATE có điều kiện chỉ bảo vệ được một bảng.
- **Chọn:** webhook và hủy booking đều `SELECT ... FOR UPDATE` dòng booking trước, rồi mới xét trạng thái và sửa payment. UPDATE vẫn giữ điều kiện trạng thái cũ như mục 5.
- **Lý do:** cùng một thứ tự khóa (booking rồi payment) nên hai luồng chờ nhau thay vì deadlock.
- **Đã thử:** bỏ khóa ở webhook thì 2 test fail.

### Sửa lỗi có sẵn: hủy sát giờ
- **Vấn đề:** từ phase 3, `cancel()` đọc trạng thái rồi mới UPDATE. Booking được xác nhận ở giữa hai bước thì hủy được dù còn dưới 2 giờ.
- **Chọn:** đọc và cập nhật dưới cùng một khóa. Bỏ khóa thì test "applies the 2 hour rule when a confirmation lands just before" fail.

### Gọi lặp `POST /bookings/:id/payments`
- **Chọn:** theo lựa chọn của chủ repo, trả lại payment đang PENDING. Partial unique index `payments_one_pending_per_booking` bảo đảm khi các request chạy song song.
- **Loại:** header `Idempotency-Key`: phải thêm bảng lưu key và response. Trả 409: client mất response đầu thì không lấy lại được payment.
- **Lưu ý:** gọi cổng thanh toán ngoài transaction, để mạng chậm không giữ khóa database. Request thua cuộc bỏ đi `providerRef` của nó, và chưa ai nhìn thấy mã đó nên không ai trả tiền vào được.
- **Đã thử:** đổi unique index thành index thường thì test 10 request song song fail.

### Có tiền thì phải ghi nhận
- **Sai số tiền:** payment là `REFUND_REQUIRED` chứ không phải `FAILED`, vì tiền đã về. Booking vẫn PENDING nên trả lại đúng số được.
- **Thành công tới sau thất bại:** vẫn nhận, vì có cổng báo một lần thử hỏng rồi mới báo thành công. Thất bại tới sau thành công thì bỏ qua.
- **Trả hai lần cho một booking:** cái sau là `REFUND_REQUIRED`.
- **Không tìm thấy payment:** trả 404 và không ghi event, để lần gửi lại vẫn được xử lý.

### Chữ ký
- **Chọn:** HMAC-SHA256 trên `timestamp.rawBody`, đặt trong hai header. Kiểm tra trong guard, chạy trước validation, nên body chưa ký không được xét tới.
- **Loại:** ký trên `JSON.stringify(body)`: chuỗi tạo lại có thể khác từng byte với chuỗi đã nhận.
- **Lý do ký cả timestamp:** nếu không, kẻ nghe lén gắn timestamp mới vào request cũ là qua được giới hạn 5 phút.

### Giữ endpoint xác nhận bằng tay
- **Chọn:** theo lựa chọn của chủ repo, dùng cho khách trả tiền mặt. Tiền online về sau đó thì payment là SUCCEEDED, booking giữ nguyên CONFIRMED.

### Giả lập trả tiền bằng script
- **Chọn:** `npm run fake:pay` ký và gửi webhook thật, theo lựa chọn của chủ repo.
- **Loại:** endpoint "đã trả": thêm API ngoài spec.
- **Đổi ở phase W6:** web có trang cổng thanh toán giả lập, nên người xem bản demo online cũng tự trả được. Script vẫn giữ để thử những trường hợp mà trang đó không có: sai số tiền, một event gửi hai lần.

### Migration tự sinh đòi xóa constraint chống trùng
- **Vấn đề:** `migration:generate` sinh ra `DROP CONSTRAINT "bookings_no_overlap"`, vì constraint chỉ có trong migration mà không có trong entity.
- **Chọn:** xóa dòng đó, và khai báo constraint bằng `@Exclusion` trong `Booking`. Chạy lại `migration:generate` thì báo không còn khác biệt.
- **Bài học:** luôn đọc migration tự sinh trước khi chạy.

### Từ chối khóa mẫu khi chạy production
- **Vấn đề:** repo công khai, mà `JWT_SECRET` trong `.env.example` đủ 32 ký tự nên production vẫn nhận. Ai cũng tự ký được token ADMIN.
- **Chọn:** khóa bắt đầu bằng `dev-only-`, `ci-only-`, `e2e-only-` thì app không khởi động khi `NODE_ENV=production`. Job `docker` của CI tạo khóa ngẫu nhiên.
- **Loại:** chỉ nhắc trong tài liệu: quên là mất toàn bộ phân quyền mà không có dấu hiệu gì.

## Phase 7: Deploy

### Nơi deploy
- **Chọn:** Railway, theo lựa chọn của chủ repo. App, PostgreSQL và Redis ở cùng một chỗ, app chạy liên tục, có bước pre-deploy cho migration.
- **Loại:** Render bản free: app ngủ sau 15 phút nên booking không tự hết hạn đúng lúc, PostgreSQL free bị xóa sau 30 ngày.
- **Đổi lại:** tính tiền theo RAM và CPU dùng thật, có thể vượt mức $5 mỗi tháng.

### Cấu hình trên dashboard, không dùng `railway.json`
- **Lý do:** Railway đã ngừng khuyến khích `railway.json` và chỉ hỗ trợ service cũ tới 2027-01-01. Các giá trị cần đặt ghi trong `docs/DEPLOY.md`.

### Migration chạy ở bước pre-deploy
- **Vấn đề:** nhiều instance khởi động cùng lúc sẽ cùng chạy migration.
- **Chọn:** `npm run release`, chạy một lần trước khi bản mới nhận request.
- **Loại:** `migrationsRun: true` hoặc chạy migration trong `CMD`.
- **Lý do:** migration lỗi thì deploy dừng và bản cũ vẫn chạy.

### Dockerfile nhiều stage
- **Chọn:** stage build có dev dependencies, stage `deps` chỉ có production dependencies, stage `web` build React (thêm ở phase W0), stage cuối chép kết quả của ba stage kia và chạy bằng user `node`.
- **Lý do:** image cuối không có source TypeScript và công cụ build. File thuộc về root nên app bị chiếm quyền cũng không sửa được code.
- **`CMD` gọi thẳng `node`:** để tiến trình node trực tiếp nhận SIGTERM và chạy phần đóng worker, queue của phase 4.
- **`node:26-slim` thay vì alpine:** Debian dùng glibc, là môi trường phổ biến nhất của các gói có mã native như `argon2`. Đổi lại image lớn hơn.

### `.dockerignore` chặn tất cả rồi mở từng file
- **Loại:** liệt kê những thứ cần bỏ.
- **Lý do:** quên một dòng thì build lỗi ngay, thay vì âm thầm chép `.env` vào image.

### Rate limit sau proxy
- **Vấn đề:** sau proxy, `req.ip` là IP của proxy, nên mọi người dùng chung một giới hạn 10 lần đăng nhập mỗi phút.
- **Chọn:** `ClientIpThrottlerGuard` đọc IP từ header có tên trong `CLIENT_IP_HEADER`. Trên Railway là `X-Real-IP`, header mà tài liệu của họ ghi là IP của client.
- **Loại:** `trust proxy` của Express: nó đếm số proxy trong `X-Forwarded-For`, mà Railway không công bố con số này.
- **Mặc định tắt:** không có proxy thì client tự gửi header này được và né được rate limit.
- **Hạn chế:** việc Railway luôn ghi đè `X-Real-IP` mới chỉ thấy trên diễn đàn của họ, chưa có trong tài liệu chính thức.

### CI chạy thử image
- **Chọn:** job `docker` build image, chạy migration và seed hai lần, khởi động app, gọi `/health`, đăng nhập, rồi gửi SIGTERM.
- **Lý do:** e2e chạy từ source nên không phát hiện được image thiếu file hoặc thiếu dependency.

## Web, phase W0: Bộ khung

### API phục vụ luôn web, cùng origin
- **Vấn đề:** web và API ở hai địa chỉ thì phải mở CORS, và cookie `SameSite=Strict` của phase W2 không gửi được giữa hai site.
- **Chọn:** build React ra file tĩnh trong `web/dist`, `ServeStaticModule` phục vụ ngay trong process NestJS.
- **Loại:** Next.js: thêm một server phải chạy, và login gọi từ server đó dùng chung một IP nên dính rate limit. Host tĩnh riêng: lại thành hai origin.
- **Đổi lại:** sửa một chữ trên web cũng phải build và deploy lại cả API.

### `exclude` trong `ServeStaticModule`
- **Vấn đề:** F5 ở `/courts/1` thì server phải trả `index.html`, vì trang đó chỉ có trong React Router. Nhưng gọi nhầm đường dẫn API thì phải là 404, không phải trang HTML với mã 200.
- **Chọn:** mọi GET không có controller nào nhận thì trả `index.html`, trừ `/api/...` và `/assets/...`.
- **Đã thử:** bỏ `exclude` thì `/api/v1/nope` trả 200 kèm trang web.
- **Bẫy:** viết mẫu kiểu Express 4 (`/api/*`) thì app vẫn khởi động, tới khi mở trang con mới lỗi 500.

### Kiểm tra trên image Docker, không phải trong e2e
- **Vấn đề:** `Test.createTestingModule()` không nạp phần phục vụ file tĩnh, nên e2e vẫn xanh khi `exclude` sai.
- **Chọn:** job `docker` của CI mở `/courts/1`, tải file JS mà trang đó trỏ tới, rồi gọi `/api/v1/nope`.
- **Đã thử:** bỏ `exclude`, để trống `web/dist`, xóa thư mục `assets`: cả ba đều làm bước này báo lỗi.

### `web/` là package riêng
- **Chọn:** `package.json` và lockfile riêng.
- **Loại:** npm workspaces: `npm ci --omit=dev` ở gốc sẽ cài cả React vào image của API.
- **Đổi lại:** phải chạy `npm ci` hai lần, và Vitest, TypeScript ở gốc phải được giới hạn để không đọc `web/`.

### Vite chuyển `/api` sang cổng 3000 khi dev
- **Chọn:** `proxy: { '/api': { target: '...' } }`, để trình duyệt chỉ thấy một origin như khi deploy.
- **Loại:** dạng ngắn `'/api': '...'`: nó đổi header `Host`, và kiểm tra CSRF của phase W2 sẽ chặn request khi mở web bằng IP trong mạng LAN.

### Không cache dài hạn file tĩnh
- **Chọn:** giữ mặc định `max-age=0` kèm ETag: trình duyệt hỏi lại mỗi lần và thường nhận 304.
- **Loại:** cache một năm cho `/assets` (tên file có mã băm nên an toàn). Bớt được vài request, đổi lại thêm cấu hình; đặt nhầm cho cả `index.html` thì người dùng kẹt ở bản cũ.

## Web, phase W1: Xem sân

### Bộ lọc nằm trên địa chỉ trang
- **Vấn đề:** F5, nút Back và link gửi cho bạn bè phải giữ nguyên bộ lọc. Ai cũng sửa được địa chỉ, mà API đọc `maxPrice=` thành 0 và trả danh sách trống.
- **Chọn:** địa chỉ là nơi duy nhất giữ bộ lọc. `readFilters()` chỉ nhận giá trị có trong danh sách lựa chọn, giá trị khác coi như không lọc. Đổi bộ lọc thì thay địa chỉ hiện tại và về trang 1; chuyển trang là link thật nên Back hoạt động.
- **Loại:** giữ bộ lọc trong `useState` (F5 là mất); gửi thẳng tham số trên địa chỉ cho API.

### Web tự tính giờ đặt được
- **Vấn đề:** API trả các khoảng trống, gồm cả giờ đã qua của hôm nay và khoảng trống dưới 1 giờ.
- **Chọn:** hàm thuần `startOptions(khoảng trống, now)` trong `web/src/courts/booking-times.ts`, có unit test. Giới hạn "không quá 30 ngày" tính theo 30 × 24 giờ như API, nên ngày cuối chỉ đặt được tới giờ hiện tại.
- **Loại:** sửa API để trả sẵn danh sách giờ. Endpoint này chỉ trả lời "khi nào sân trống"; bước 30 phút hay thời lượng là cách hiển thị.
- **Hệ quả:** luật đặt sân nằm ở hai nơi. API vẫn kiểm tra lại, nên web sai thì người dùng nhận thông báo lỗi chứ không có booking sai.

### Luôn là giờ Việt Nam
- **Vấn đề:** máy của người xem có thể ở múi giờ khác. `new Date().toISOString().slice(0, 10)` cho ngày UTC, tức là ngày hôm qua trong khoảng 00:00 đến 07:00 ở Việt Nam.
- **Chọn:** cộng cố định 7 giờ như phía API, gói trong `web/src/lib/vietnam-time.ts`. Kết thúc lúc nửa đêm hiện là 24:00 của ngày đó.
- **Loại:** thêm thư viện ngày giờ (chỉ cần vài hàm ngắn).

### Ngày, giờ và thời lượng đang chọn cũng nằm trên địa chỉ
- **Lý do:** đăng nhập xong (phase W2) quay lại đúng lựa chọn đó mà không cần lưu ở đâu khác. Giờ vừa bị người khác đặt thì không còn trong danh sách, nên tự thành "chưa chọn".

### Dải giờ chỉ để nhìn, chọn bằng nút radio thật
- **Vấn đề:** trên điện thoại, nửa giờ trên dải chỉ rộng khoảng 9 px, không bấm được.
- **Chọn:** dải giờ là hình có mô tả bằng chữ cho trình đọc màn hình. Ngày, giờ, thời lượng là `<input type="radio">` được trang trí thành nút, nên phím mũi tên và trình đọc màn hình dùng được mà không phải viết thêm.

### Kiểu dữ liệu sinh từ Swagger
- **Chọn:** `npm run api:types` đọc `/docs-json` và ghi `web/src/api/schema.d.ts`. File này được commit; CI sinh lại từ image đang chạy và so sánh, nên đổi DTO mà quên cập nhật web thì CI đỏ.
- **Loại:** chép tay kiểu dữ liệu. Công cụ chạy qua `npx` với TypeScript 5 riêng, vì nó chưa nhận TypeScript 6 của `web/`.
- **Giới hạn:** Swagger chỉ mô tả câu trả lời thành công. Mã lỗi vẫn phải dịch bằng một bảng viết tay.

### Gọi API lỗi thì thử lại khi nào
- **Chọn:** lỗi 4xx không thử lại, lỗi mạng và 5xx thử lại 2 lần, chỉ với request đọc. `networkMode: 'always'`: mất mạng thì báo lỗi ngay. Mặc định của TanStack Query là giữ request rồi tự gửi khi có mạng, tức là một lệnh đặt sân có thể được gửi đi rất lâu sau khi bấm.

## Web, phase W2: Đăng nhập

### Cả hai token nằm trong cookie `httpOnly`
- **Vấn đề:** token để ở `localStorage` hay `sessionStorage` thì mã độc chạy được trong trang (XSS) đọc và gửi nó đi nơi khác.
- **Chọn:** login và refresh trả 204 kèm hai cookie `httpOnly`, `SameSite=Strict`, thêm `Secure` ở production. Cookie `refresh_token` chỉ gửi tới `/api/v1/auth`, vì các endpoint khác không cần nó.
- **Loại:** chỉ để refresh token trong cookie, access token trả qua JSON và giữ trong bộ nhớ của tab. Guard không phải sửa, nhưng mã độc đọc được access token và mỗi tab phải tự refresh.
- **Giới hạn:** `httpOnly` chỉ chặn việc lấy token mang đi. Có XSS thì mã độc vẫn gọi được API ngay trong trang đó.
- `JwtAuthGuard` nhận cả header `Authorization: Bearer`, cho script và cho các test e2e có sẵn. Có header thì bỏ qua cookie.

### Kiểm tra CSRF dù đã có `SameSite=Strict`
- **Vấn đề:** `SameSite` tính theo *site*, không theo *origin*. Trang ở cổng khác hoặc subdomain khác vẫn là cùng site, nên form ở đó gửi kèm được cookie.
- **Chọn:** `app.enableCsrfProtection()` của NestJS: POST, PATCH, DELETE có `Sec-Fetch-Site` hoặc `Origin` cho thấy đến từ origin khác thì trả 403. Request không đến từ trình duyệt (curl, webhook thanh toán) không có hai header này nên vẫn qua.
- **Loại:** CSRF token: phải phát, lưu và gửi kèm ở mọi form.
- **Đã thử:** bỏ dòng này thì form ở `localhost:4999` đặt được sân bằng phiên của khách (201), và test báo lỗi.
- Hàm này có từ NestJS 12.1.0, nên `package.json` yêu cầu từ bản đó.

### Mỗi lúc chỉ một tab được refresh
- **Vấn đề:** refresh token chỉ dùng được một lần, dùng lại thì server thu hồi cả phiên. Các tab dùng chung cookie, nên hai tab cùng refresh là tự đăng xuất.
- **Chọn:** `web/src/api/session.ts` bọc login, logout và refresh trong `navigator.locks`, khóa chung cho mọi tab. Tab chờ khóa xong thấy phiên đã được làm mới thì không refresh nữa.
- **Loại:** cho server bỏ qua việc dùng lại trong vài giây đầu: kẻ trộm token cũng được hưởng vài giây đó.
- **Đã đo:** ba tab cùng hết hạn token, chạy với `AuthService` và PostgreSQL thật: không khóa thì mất phiên 8/12 lần, có khóa thì 0/12.
- **Bẫy:** tab khác thấy thay đổi trong `localStorage` chậm hơn việc nhận khóa, nên đôi khi có thêm một lần refresh. Lần đó đã mang cookie mới nên vẫn hợp lệ.
- Khóa này chỉ có trên HTTPS và localhost. Không có thì web vẫn chạy, chỉ là không có khóa.

### `localStorage` chỉ ghi "đang đăng nhập"
- **Vấn đề:** JavaScript không đọc được cookie `httpOnly`, nên web không biết có đang đăng nhập không.
- **Chọn:** ghi một số ngẫu nhiên, đổi sau mỗi lần login hoặc refresh. Khách chưa đăng nhập thì không phải gọi API để nhận 401. Tab khác thấy giá trị này xuất hiện hay biến mất thì tải lại trang, nên đăng xuất một tab là mọi tab ra theo.
- **Loại:** ghi thời điểm (cách làm đầu tiên). Trên máy CI, hai lần ghi rơi vào cùng một mili giây nên giá trị không đổi, request đang chờ khóa tưởng chưa ai refresh và test đỏ ngẫu nhiên. Test giờ cho đồng hồ đứng yên để giữ điều này.
- **Đăng xuất là tải lại cả trang**, để không còn dữ liệu của người cũ trong bộ nhớ. Bấm Back sau đó cũng tải lại: đã thử bỏ đoạn này thì Chrome hiện lại trang cũ kèm tên người vừa đăng xuất.

### Refresh lỗi thì không xóa cookie
- **Lý do:** câu trả lời lỗi có thể đến muộn, sau khi người dùng đã đăng nhập lại, và sẽ xóa nhầm cookie mới.

### F5 đúng lúc đang refresh
- **Vấn đề:** trang mới có thể gửi lại refresh token cũ trước khi câu trả lời của lần đầu về tới nơi, và bị đăng xuất.
- **Đã đo** với backend thật, mỗi trường hợp 10 lần, F5 đúng lúc xấu nhất: mạng chậm đều (mỗi request thêm 50, 150 hoặc 300 ms) thì mất phiên 0/10. Chỉ riêng câu trả lời của refresh chậm thêm 50 ms: 0/10; thêm 100 hoặc 300 ms: 10/10.
- **Hiểu:** trang mới phải tải HTML, JS rồi hỏi `/users/me` mới refresh, tức là ba lượt mạng, trong khi câu trả lời cũ chỉ còn chưa tới một lượt.
- **Chọn:** chấp nhận. Chỉ xảy ra khi riêng việc refresh bị nghẽn và người dùng F5 đúng lúc đó; hậu quả là đăng nhập lại.
- **Loại:** đánh dấu "đang refresh" rồi bắt trang mới chờ: thêm code khó giải thích, và trang có thể phải chờ 2 giây.

### Playwright chạy với backend thật
- **Chọn:** Vitest với API giả cho từng trang, Playwright cho những gì chỉ có ở trình duyệt thật: cookie, nhiều tab, origin. Dùng Chrome có sẵn trên máy và trên GitHub Actions nên không phải tải trình duyệt.
- Login giới hạn 10 lần mỗi phút, nên một bước chuẩn bị đăng nhập từng tài khoản một lần rồi lưu phiên lại cho các test sau.
- Trình duyệt trong test đặt múi giờ New York, để lộ ra chỗ nào quên dùng giờ Việt Nam.

### Nút dùng thử trên trang đăng nhập
- **Chọn:** build với `VITE_DEMO_PASSWORD` thì có nút vào thẳng bằng tài khoản mẫu, không có biến thì ẩn.
- **Lý do:** người xem demo không phải tìm mật khẩu trong README. Biến này nằm trong file JS công khai, nên chỉ dùng cho USER và OWNER, không bao giờ cho ADMIN.

## Web, phase W3: Đặt sân

### Đặt lỗi thì đi tìm, không gửi lại
- **Vấn đề:** mất mạng sau khi server đã ghi booking nhưng trước khi câu trả lời về tới. Khách thấy lỗi, bấm lại thì nhận `409 SLOT_TAKEN` do chính lượt đặt của mình.
- **Chọn:** đặt lỗi thì không gửi lại mà xem `GET /bookings/me`: có lượt đặt đúng sân, đúng giờ và còn hiệu lực thì mở luôn lượt đó, không có mới báo lỗi. Ngoại lệ duy nhất là 401 do access token hết hạn: refresh xong thì gửi lại, an toàn vì API từ chối trước khi ghi gì.
- **Mất mạng hẳn** thì lần tìm này cũng không tới nơi. Web nói rõ có thể đã đặt được và dẫn tới "Lượt đặt của tôi", không đoán.
- **Loại:** idempotency key: thêm header, cột và luật mới ở API, trong khi constraint chống trùng giờ đã làm cho request thứ hai không thể tạo thêm booking.
- **Đã thử:** Playwright cho request tới server rồi cắt câu trả lời: web mở đúng lượt đặt và chỉ có một request được gửi.

### Vẫn phải xử lý 409 dù web đã ẩn giờ bận
- **Lý do:** giờ trống trên màn hình là ảnh chụp lúc tải trang. Giữa lúc đó và lúc bấm, người khác đặt được.
- **Chọn:** báo "Giờ này vừa có người đặt" ngay tại thanh đặt sân và tải lại giờ trống. Thông báo ở lại dù giờ đang chọn đã biến mất, và mất đi khi khách chọn giờ khác.

### Đếm ngược chỉ để nhìn, trạng thái do server quyết
- **Vấn đề:** đồng hồ của khách có thể lệch, còn job hết hạn có thể trễ khoảng một phút nếu mất delayed job, và trễ tới khi Redis chạy lại nếu Redis chết.
- **Chọn:** về 0 thì hiện "đang cập nhật". Chỉ ghi "Đã hết hạn" khi API trả `EXPIRED`. Khi còn PENDING, trang hỏi lại API mỗi 5 giây; đổi trạng thái rồi thì thôi.
- **Hạn chế:** đồng hồ máy khách lệch bao nhiêu thì số đếm ngược lệch bấy nhiêu. Trạng thái vẫn đúng.

### Booking trả kèm tên và địa chỉ sân
- **Vấn đề:** danh sách lượt đặt chỉ có `courtId`. Gọi `GET /courts/:id` cho từng dòng thì chậm, và sân đã ẩn trả 404 nên khách không xem lại được mình đã đặt ở đâu.
- **Chọn:** join bảng `courts` khi đọc booking, trả thêm `courtName`, `courtDistrict`, `courtAddress`, `expiresAt`.
- **Loại:** trả cả object sân lồng bên trong: kéo theo các trường không liên quan như `ownerId`.

### Hỏi lại trước khi hủy bằng `<dialog>` của HTML
- **Lý do:** trình duyệt lo sẵn việc giữ focus trong hộp thoại, phím Esc và trả focus về nút cũ. Nút đứng đầu là "Giữ lại", nên bấm Enter nhầm không làm mất lượt đặt.
- Hủy xong thì nút cũ biến mất, nên web tự đưa focus sang khung trạng thái. Nếu không, người dùng bàn phím bị đưa về đầu trang.
- Hủy bị từ chối thì tải lại trạng thái: có thể lần bấm trước đã hủy xong mà câu trả lời không về tới.

### Giờ trong địa chỉ luôn đi kèm ngày
- **Vấn đề:** ngày và giờ đang chọn nằm trong địa chỉ trang. Mở lại một địa chỉ cũ thì ngày đã qua, trang chuyển sang hôm nay mà vẫn giữ giờ cũ: bấm "Đặt sân" là đặt nhầm ngày.
- **Chọn:** giờ chỉ có hiệu lực khi ngày trong địa chỉ đúng là ngày đang hiện. Chọn giờ thì ghi luôn cả ngày vào địa chỉ.

### Lỗi thì trang vẫn còn
- Cập nhật nền bị lỗi (mất sóng, server khởi động lại): giữ dữ liệu đang có và báo lỗi, không thay cả trang bằng thông báo lỗi.
- Một component ném lỗi thì React gỡ cả trang, chỉ còn màn hình trắng. `ErrorBoundary` bắt lỗi đó và hiện đường về trang tìm sân. Đây là class component duy nhất trong web, vì React chưa có hook làm được việc này.

## Web, phase W4: Chủ sân xác nhận

### `GET /bookings/pending` cho mọi sân của chủ sân
- **Vấn đề:** chủ sân chỉ có 10 phút để xác nhận, mà API mới có danh sách booking theo từng sân.
- **Chọn:** một endpoint trả booking PENDING trên mọi sân của người gọi, sắp hết hạn đứng trước, gồm cả sân đã ẩn (sân ẩn thì booking cũ vẫn còn). ADMIN thấy mọi sân.
- **Loại:** web gọi `GET /courts/:id/bookings` cho từng sân: 15 sân là 15 request mỗi lần hỏi, và API không có danh sách sân của một chủ sân.
- **Đã đo:** bảng có 200.040 booking, máy dev, từng request một: p50 22 ms, p95 28 ms. `EXPLAIN ANALYZE` cho thấy PostgreSQL đọc cả bảng. Index để dành cho phase 6, đúng như PLAN.md.

### Hỏi lại định kỳ thay vì WebSocket
- **Chọn:** hỏi lại mỗi 15 giây, kể cả khi tab đang ẩn. Số lượt chờ hiện trên đầu trang và trên tiêu đề tab.
- **Lý do:** chậm 15 giây trong 10 phút giữ chỗ là chấp nhận được. Không phải giữ kết nối, không phải lo kết nối lại, và chạy được với nhiều instance mà không cần chia sẻ sự kiện giữa chúng.
- **Hạn chế:** trình duyệt có thể giãn đồng hồ của tab ẩn lâu ([Chrome](https://developer.chrome.com/blog/timer-throttling-in-chrome-88) còn mỗi phút một lần). Đóng tab thì không có thông báo nào.
- Hỏi lại mà lỗi thì trang phải báo. Im lặng thì chủ sân tưởng là chưa có ai đặt.

### Chủ sân bị hạ quyền không xác nhận được nữa
- **Vấn đề:** `POST /bookings/:id/confirm` chỉ kiểm tra quyền sở hữu, nên người đã bị hạ xuống USER vẫn xác nhận được booking trên sân cũ. Trái với quyết định "Đổi role" ở phase 2.
- **Chọn:** thêm `@Roles(OWNER, ADMIN)`, giống các endpoint quản lý sân khác. `GET /bookings/:id` cũng xét role: thiếu thì người đó vẫn xem được tên khách trên sân cũ.
- **Đã thử:** bỏ dòng đó thì test "answers 403 for an owner who is only a USER now" fail. Bỏ điều kiện lọc theo chủ sân ở endpoint trên thì test "does not show one owner the bookings of another" fail.

### Mỗi lần chỉ xác nhận một lượt
- **Vấn đề:** nhấn đúp "Xác nhận" thì dòng đầu biến mất, dòng sau trượt lên đúng chỗ con trỏ, và cú bấm thứ hai xác nhận luôn khách kế tiếp. Chủ sân không tự gỡ xác nhận được. Còn khi mạng chậm, bấm hai dòng liền nhau mà dòng đầu bị từ chối thì chỉ thấy thông báo của dòng sau.
- **Chọn:** bỏ qua cú bấm có `event.detail` từ 2 trở lên (trình duyệt đếm số lần bấm liên tiếp), và khóa mọi nút khi đang chờ trả lời.
- **Loại:** hỏi lại bằng hộp thoại như khi hủy. Chủ sân có nhiều lượt chờ thì lượt nào cũng tốn thêm một lần bấm.
- **Đã thử:** bỏ điều kiện đó thì test Playwright "a double click confirms one booking, not the next one too" fail vì API nhận 2 lần xác nhận.
- Mất kết nối ngay sau khi bấm thì không ai biết server đã xác nhận chưa. Trang nói rõ điều đó và đưa link tới lượt đặt.

### Không có nút từ chối
- **Lý do:** spec chỉ cho người đặt hủy. Chủ sân không nhận thì không cần làm gì, hết 10 phút booking tự hết hạn. Màn hình ghi rõ điều này.
- **Đổi ở phase W6:** khách thanh toán qua mạng thì lượt đặt được xác nhận luôn, và chủ sân không từ chối được.

## Web, phase W5: Hoàn thiện

### Playwright trong CI chạy trên chính image Docker
- **Vấn đề:** image là thứ sẽ deploy, mà CI mới chỉ dùng curl để hỏi nó. Lỗi cookie, CSP hay thiếu file tĩnh chỉ lộ ra trong trình duyệt.
- **Chọn:** CI dựng image, migrate, seed, chạy container, rồi cho Playwright đặt sân và xác nhận trên đó. Dùng Chrome có sẵn trên máy của GitHub nên không phải tải trình duyệt.
- **Loại:** chạy trên server dev của Vite: nhanh hơn, nhưng đó không phải thứ người dùng mở.
- **Hạn chế:** Chrome nhận cookie `Secure` trên `http://localhost`, nên CI chưa chứng minh được gì về HTTPS. Phần đó kiểm tra tay sau khi deploy, theo DEPLOY.md.

### Dùng được chỉ bằng bàn phím, trên màn hình 360 px
- **Chọn:** nút chọn ngày, giờ, thời lượng là `<input type="radio">` thật được vẽ lại bằng CSS. Tab, phím mũi tên và tên đọc cho trình đọc màn hình đều có sẵn, không phải tự viết.
- **Đã kiểm tra** bằng Playwright: đặt rồi hủy một sân chỉ bằng bàn phím ở 360 px, và không trang nào phải cuộn ngang, kể cả khi tên khách, tên sân dài 100 chữ liền nhau.
- Tên dài như vậy tự xuống dòng nhờ `overflow-wrap: anywhere` cho `h1`, `h2`, `p`. Không áp cho cả trang: ở 360 px, nút "Pickleball" sẽ bị bẻ giữa chữ.
- **Chưa kiểm tra:** trình đọc màn hình thật, Safari, Firefox và điện thoại thật.

## Web, phase W6: Thanh toán

### Cổng giả lập gửi webhook thật
- **Vấn đề:** đặt sân xong, khách chỉ thấy đồng hồ đếm ngược. Tiền giả lập phải trả bằng `npm run fake:pay` trên máy lập trình, nên trên web không có bước tiếp theo.
- **Chọn:** theo lựa chọn của chủ repo, web có một trang đóng vai cổng thanh toán. `POST /fake-gateway/:providerRef` ký một event rồi gửi webhook qua HTTP tới chính app. Nó không tự sửa payment hay booking, nên các luật của phase 5 vẫn nằm ở một chỗ duy nhất.
- **Loại:** endpoint "đã trả tiền", hoặc gọi thẳng `handleWebhook()` trong code: ít dòng hơn, nhưng bỏ qua chữ ký và raw body, và có cổng thật thì phải viết lại.
- **Loại:** sandbox của VNPay hay Stripe: cần tài khoản bên ngoài, và khi chạy trên máy cá nhân thì phải mở thêm đường cho cổng gọi webhook vào app.
- **Nơi nhận webhook** là `127.0.0.1`, đúng cổng mà request vừa đi vào. Không lấy từ header `Host`, vì client tự đặt được header đó. Đổi sang `Host` thì test "sends the webhook to this app, whatever the Host header says" fail.
- **App không nhận webhook thì** cổng trả 502 và ghi lý do vào log. Payment vẫn PENDING nên khách bấm lại được.
- **Quyền:** không cần đăng nhập, vì cổng thanh toán không biết tài khoản của app. Ai có `providerRef` thì trả được. Mã này là UUID ngẫu nhiên và chỉ trả về cho người đặt.
- **Có cổng thật thì** thay `FakePaymentProvider`, và bỏ `FakeGatewayController`, `FakeGatewayService`. Cả ba còn chạy cùng nhau thì ai cũng xác nhận được lượt đặt của mình mà không trả tiền.

### Mỗi booking có tối đa 10 payment
- **Vấn đề:** ở phase 5, chỉ webhook có chữ ký mới kết thúc được một payment, nên khách không tự tạo thêm payment được. Có trang cổng thì khách bấm "thất bại" rồi mở payment mới, lặp lại bao nhiêu lần cũng được. Danh sách nào có booking đó cũng phải đọc hết số payment này để tính `paymentStatus`.
- **Đã đo** trên máy dev: một script gửi tuần tự thêm được khoảng 100 payment mỗi giây. Booking có 10.000 payment thì `GET /bookings/me` có p50 173 ms, và 10 lần gọi cùng lúc bắt request của người khác chờ tới 1,6 giây. Có 10 payment thì p50 2,6 ms, so với 2,3 ms khi chỉ có một.
- **Chọn:** quá 10 thì `POST /bookings/:id/payments` trả `409 TOO_MANY_PAYMENTS`. Khách vẫn chờ chủ sân xác nhận để trả tại sân được.
- **Loại:** rate limit: chỉ làm chậm lại, còn các dòng đã ghi thì nằm lại mãi.
- **Đã thử:** bỏ giới hạn thì test "stops after 10 payments that failed" fail.

### Quay về từ cổng thanh toán không chứng minh là đã trả
- **Chọn:** trang lượt đặt chỉ hiện những gì API trả về. Địa chỉ của nó ai cũng gõ được, nên việc khách quay về trang này không có nghĩa gì.
- Khách vừa bấm trả là trang cổng xóa bản lưu cũ của lượt đặt, không đợi câu trả lời, vì câu trả lời có thể chậm hoặc bị mất. Có câu trả lời thì xóa lần nữa, vì trong lúc chờ khách có thể đã mở lại lượt đặt. Không xóa thì nút "Thanh toán" hiện lại trong lúc tải, và khách tưởng là chưa trả.
- Trang lượt đặt thay chỗ trang cổng trong lịch sử trình duyệt, kể cả khi khách quay lại mà chưa trả. Nhờ vậy, ở trang lượt đặt bấm Back thì không gặp lại giao dịch đã xong.
- Câu trả lời bị mất trên đường, hay một tab khác đã trả trước, thì trang cổng tự hỏi lại rồi đưa khách về lượt đặt.
- Khách đã sang trang khác trong lúc chờ thì không bị kéo về. Riêng nút "Đặt sân" vẫn mở trang lượt đặt, vì chỗ chỉ được giữ 10 phút.
- Còn payment đang mở thì trang lượt đặt vẫn hỏi lại API mỗi 5 giây, dù đã được xác nhận. Chủ sân có thể xác nhận trong lúc khách đang ở trang cổng, rồi tiền mới tới. Không hỏi lại thì trang của chủ sân vẫn ghi là thu tiền tại sân.
- **Đã thử:** bỏ từng dòng đó thì lần lượt các test "never asks for the money again while the paid booking loads", "Back does not lead to the gateway", "finds out by itself that it is paid", "does not call back a customer who left" và "notices money that arrives after the owner has confirmed by hand" fail.

### Sắp tới giờ chơi thì trả tiền xong là không hủy được
- **Vấn đề:** trả tiền xong là CONFIRMED, mà CONFIRMED chỉ hủy được khi còn ít nhất 2 giờ. Đặt giờ chơi sát nút rồi trả tiền thì không hủy được nữa. Trang đặt sân mới chỉ báo trước việc này cho lúc chủ sân xác nhận.
- **Chọn:** khi còn dưới 2 giờ, trang đặt sân và trang lượt đặt đều báo trước cho cả hai trường hợp. Hai trang dùng chung một component để câu báo không lệch nhau.
- Hai nút ở trang cổng bỏ qua cú chạm thứ hai của một lần chạm đúp, như nút "Xác nhận" của chủ sân. Trên màn hình 360 px, trang cổng có khi kịp mở giữa hai cú chạm, với một trong hai nút nằm đúng chỗ ngón tay vừa chạm.
- **Đã thử:** bỏ từng dòng đó thì các test "warns that paying is final" và "ignores the second tap of a double tap on the page before" fail.

### `paymentStatus` gộp từ mọi payment
- **Vấn đề:** một booking có thể có nhiều payment, ví dụ lần đầu thất bại, lần sau thành công. Web chỉ cần biết tiền đang ở đâu.
- **Chọn:** API trả một trạng thái, xét theo thứ tự SUCCEEDED, REFUND_REQUIRED, PENDING, FAILED. Chưa mở payment nào thì là `null`. Đây là hàm thuần `summarizePayments`, có unit test.
- **Loại:** trả cả danh sách payment: web phải tự biết luật trên, và chủ sân nhìn thấy `providerRef` của khách.
- **Loại:** thêm cột vào `bookings`: phải giữ cho hai bảng luôn khớp nhau.
- **Đã đo:** 200.030 booking, mỗi booking một payment, máy dev, từng request một. `GET /bookings/:id` từ p50 2,4 ms, p95 2,9 ms thành p50 35 ms, p95 136 ms, vì PostgreSQL đọc cả bảng `payments`. Thử thêm index trên `payments.booking_id` ở database đo thì còn p50 1,8 ms, p95 2,2 ms. Index đó để dành cho phase 6, đúng như PLAN.md.

### Danh sách "Sắp tới" cho chủ sân
- **Vấn đề:** lượt trả qua mạng thành CONFIRMED mà không cần chủ sân. Nó rời danh sách chờ trước khi chủ sân kịp thấy, và không trang nào khác cho họ biết là có khách.
- **Chọn:** `GET /bookings/upcoming` trả các lượt CONFIRMED chưa chơi xong trên mọi sân của người gọi, gần giờ chơi nhất đứng trước. Mỗi dòng ghi "Đã thanh toán" hoặc "Trả tại sân", để chủ sân biết phải thu tiền ai.
- **Loại:** thêm tham số trạng thái cho `GET /bookings/pending`: hai danh sách sắp xếp theo hai cột khác nhau, và tên endpoint không còn đúng.
- **Đã thử:** bỏ điều kiện lọc theo chủ sân, theo trạng thái hay theo giờ kết thúc thì nhóm test "GET /bookings/upcoming" đều fail.

### Tiền chờ hoàn chỉ là đánh dấu
- Hủy lượt đã trả, hoặc trả tiền khi lượt đặt đã hết hạn, thì web ghi "Số tiền đã trả đang chờ hoàn lại". Không ghi con số, vì số thực nhận có thể khác giá của lượt đặt.
- **Chưa có bước hoàn tiền:** spec chỉ có bốn trạng thái payment, không có "đã hoàn". Thêm trạng thái là đổi schema, nên để chủ repo quyết.
