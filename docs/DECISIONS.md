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

### Chống đặt trùng bằng exclusion constraint
- **Vấn đề:** nhiều request đặt cùng sân, cùng giờ đến cùng lúc.
- **Chọn:** constraint `bookings_no_overlap` trong PostgreSQL. Service cứ INSERT, không kiểm tra trước.
- **Loại:** SELECT kiểm tra rồi INSERT; khóa bằng Redis.
- **Lý do:** giữa SELECT và INSERT có khoảng hở. Khóa ở ngoài database thì chỉ đúng khi mọi nơi ghi dữ liệu đều nhớ khóa, còn constraint thì không ai lách được.

### `ON CONFLICT DO NOTHING` thay cho bắt lỗi `23P01` (khác PLAN mục 6)
- **Vấn đề:** INSERT thường ghi dòng trước rồi mới kiểm tra. Nhiều INSERT cùng giờ thấy dòng chưa commit của nhau, chờ vòng tròn và thành deadlock. PostgreSQL mất 1 giây mới gỡ được một lần.
- **Chọn:** `INSERT ... ON CONFLICT DO NOTHING`. Không có dòng nào trả về thì báo `409 SLOT_TAKEN`. Constraint vẫn là thứ quyết định, nhưng PostgreSQL tự tránh deadlock.
- **Loại:** bắt `23P01`, gặp `40P01` thì thử lại 2 lần (cách PLAN ghi); khóa dòng sân bằng `FOR UPDATE` rồi INSERT.
- **Đã đo:** mỗi lượt 20 request cùng giờ qua HTTP, pool 10 kết nối, Node 26, PostgreSQL 18 trong Docker, máy 4 nhân:

| Cách | Số lượt | Lượt có lỗi 500 | Deadlock | Trung vị một lượt | Lâu nhất |
|---|---|---|---|---|---|
| Bắt `23P01`, thử lại `40P01` | 66 | 1 (19 request) | 41 | 54 ms | 41 giây |
| Khóa dòng sân | 200 | 0 | 0 | 56 ms | 0,4 giây |
| `ON CONFLICT DO NOTHING` | 200 | 0 | 0 | 30 ms | 0,3 giây |

- **Lý do:** cả ba đều không để lọt booking trùng, nhưng cách đầu đôi khi bắt khách chờ rất lâu rồi trả 500. Khóa dòng sân thì hai lượt đặt khác giờ trên cùng sân cũng phải chờ nhau.

### Chứng minh test có giá trị
Mỗi dòng là một lần sửa hỏng code trên bản sao rồi chạy lại `test/bookings.e2e-spec.ts` (52 test):

| Sửa hỏng | Kết quả |
|---|---|
| Bỏ `bookings_no_overlap` | 8 test fail. Test 20 request: cả 20 đều nhận 201 |
| Bỏ constraint, thay bằng SELECT rồi INSERT | Test "sees a booking that is not committed yet" fail |
| Hủy không kèm điều kiện trạng thái cũ | Test "does not overwrite a status that changes meanwhile" fail |

- **Bài học:** ban đầu cách SELECT rồi INSERT vẫn pass hết. Pool mới có 1 kết nối nên 20 request chạy gần như lần lượt. Giờ test mở sẵn cả pool, và có thêm một test giữ transaction chưa commit để lần nào chạy cũng có va chạm.

### Khai báo constraint trong entity
- **Chọn:** migration viết raw SQL, entity lặp lại bằng `@Exclusion`.
- **Lý do:** `migration:generate` xóa những constraint mà entity không biết. Thiếu khai báo thì migration của phase sau sẽ lặng lẽ bỏ mất `bookings_no_overlap`.

### Khung giờ đặt được
- **Chọn:** cả booking, tính đến giờ kết thúc, phải nằm trong 30 ngày tới.
- **Loại:** chỉ xét giờ bắt đầu.
- **Lý do:** availability và lúc đặt dùng chung một khung, nên khoảng nào hiện ra cũng đặt được.
- **Availability:** bỏ giờ đã qua và khoảng ngắn hơn 1 giờ. Ngày đã qua hoặc quá xa trả danh sách rỗng, không báo lỗi.

### Múi giờ
- **Chọn:** cộng cố định `+07:00`. Request phải ghi rõ múi giờ, thiếu thì trả 400.
- **Loại:** thêm thư viện múi giờ; tự hiểu giờ không ghi múi giờ là giờ Việt Nam.
- **Lý do:** Việt Nam không đổi giờ mùa hè. Chuỗi không có múi giờ được JavaScript hiểu theo giờ của server, nên đổi máy là ra giờ khác.
- **Lưu ý:** `new Date('2026-02-30T...')` tự nhảy sang 2/3. DTO chặn ngày không tồn tại để khách không đặt nhầm ngày.

### Làm tròn tiền
- **Chọn:** làm tròn tới đồng gần nhất.
- **Lý do:** chỉ lẻ khi giá mỗi giờ là số lẻ và thời lượng có nửa giờ, lệch nhiều nhất 0,5 đồng.

### Hủy booking
- **Chọn:** đọc booking để kiểm tra quyền và quy tắc 2 giờ, rồi `UPDATE ... WHERE id = ? AND status = <trạng thái vừa đọc>`. Không có dòng nào bị ảnh hưởng thì trả 409.
- **Loại:** gán `status` rồi `save()`.
- **Lý do:** `save()` ghi đè trạng thái vừa bị thay đổi, ví dụ booking vừa được thanh toán.
- **Quyền:** chỉ người đặt được hủy, chủ sân và ADMIN cũng nhận 403, đúng bảng API.

### Thông tin người đặt
- **Chọn:** `GET /courts/:id/bookings` trả thêm `customerName`, không trả email.
- **Lý do:** đủ để chủ sân nhận khách, không lộ thông tin liên hệ.

### Hạn chế còn lại
- Booking PENDING giữ chỗ mãi cho tới khi người đặt hủy; phase 4 sẽ tự hết hạn. Chưa giới hạn số booking mỗi người.
- Chưa có đường nào sang CONFIRMED (chờ phase 5). Test đặt trạng thái này thẳng trong database.
- Đổi giờ mở cửa hoặc ẩn sân không đụng tới booking đã có.
