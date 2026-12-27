# PLAN: Web đặt sân

Web tiếng Việt cho API của repo này: khách tìm sân và đặt giờ, chủ sân xác nhận trong 10 phút giữ chỗ.
Trạng thái: đã duyệt ngày 2026-12-27. Xong phase W0 đến W4 và W6. W5 còn bước deploy, chủ repo tự làm vì cần tài khoản và secret.

Quy tắc làm việc theo mục 2 của [PLAN.md](../PLAN.md). Riêng W1 đến W5, chủ repo yêu cầu làm liền một mạch (2026-12-27) nên không dừng chờ xác nhận giữa các phase. Cuối mỗi phase chạy thêm `npm run lint`, `npm run build`, `npm test` trong `web/`.

## 1. Đã quyết

1. **PLAN.md** không còn ghi "Không làm: frontend". Thư viện và endpoint bên dưới đã thêm vào mục 3 và 7 của file đó.
2. **Thư viện.** Web: React 19, React Router 8, TanStack Query 5, Tailwind CSS 4, Vite 8, TypeScript 6, font Archivo. Test và lint: Vitest, Testing Library, happy-dom, oxlint, và Playwright từ phase W2. API: `@nestjs/serve-static`. Công cụ `openapi-typescript` chạy qua `npx`, không nằm trong `package.json`.
3. **Đăng nhập bằng cookie.** Login và refresh đặt cả hai token vào cookie `httpOnly`, JSON không trả token nữa. Hợp đồng API thay đổi, nhưng chưa deploy nên chưa ảnh hưởng ai. Chi tiết, phương án khác và phần chưa kiểm chứng ở mục 4.
4. **Booking trả thêm dữ liệu:** `expiresAt`, `courtName`, `courtDistrict`, `courtAddress`, `customerName`. Chủ sân thấy họ tên khách, không thấy email. Thêm endpoint `GET /bookings/pending`. Không cần migration.
5. **Không làm màn hình ADMIN.** Đổi role vẫn qua Swagger.
6. **Lỗi phân quyền có sẵn.** Chủ sân bị hạ xuống USER vẫn xác nhận được booking trên sân cũ, vì `POST /bookings/:id/confirm` chỉ kiểm tra quyền sở hữu. DECISIONS.md lại ghi chỉ ADMIN quản lý được sân đó. Đã thêm `@Roles(OWNER, ADMIN)` ở phase W4, và `GET /bookings/:id` cũng xét role.
7. **Thanh toán trên web (chọn ngày 2026-12-27, làm ở phase W6).** Khách trả tiền ở một trang cổng thanh toán giả lập nằm trong web. API có thêm endpoint đóng vai cổng, tự ký và gửi webhook thật, nên bản demo online cũng trả được. Phạm vi là luồng đặt sân của khách, từ lúc đặt tới lúc xong. Quản lý sân cho chủ sân vẫn để sau.

## 2. Cách tổ chức

- Production: NestJS phục vụ luôn `web/dist`, cùng origin với API. Không cần CORS, dùng được cookie `SameSite=Strict`, không thêm service nào trên Railway.
- Dev: Vite chạy cổng 5173 và chuyển `/api` sang cổng 3000. Proxy viết dạng `{ target: 'http://localhost:3000' }`; dạng chuỗi ngắn tự đổi header `Host`, nên POST bị chặn 403 khi mở bằng IP trong mạng LAN.
- `web/` là package riêng, có lockfile riêng. Không dùng npm workspaces, để image của API không cài kèm React.
- Các trang: `/`, `/courts/:id`, `/login`, `/register`, `/bookings`, `/bookings/:id`, `/manage`, `/manage/upcoming`, `/fake-gateway/:providerRef`.
- Thông báo lỗi dịch theo `code`, vì `message` của API là tiếng Anh. Quy tắc import đuôi `.js` trong AGENTS.md không áp cho `web/`.
- Đã loại Next.js: thêm một server, và login gọi từ server đó dùng chung một IP nên dễ dính giới hạn 10 lần mỗi phút.
- Đã loại host tĩnh riêng: phải mở CORS, và cookie `SameSite=Strict` không gửi được giữa hai site.

## 3. Các phase

**Nhánh:** web tách từ `origin/phase7`. Nhánh này đã gồm phase 3, 4, 5 và là nơi duy nhất có Dockerfile, `.dockerignore`, job CI cho Docker; `origin/main` mới tới phase 2. Vẫn nên đưa phase 7 vào `main` và deploy API sớm: mục tiêu là Junior Backend, và phase W5 dựa vào bản deploy đó.

### Phase W0: Bộ khung
- [x] Tạo `web/` với một trang gọi thử API. Tạo `web/.gitignore` (`node_modules`, `dist`) trước lần `npm install` đầu tiên, vì `.gitignore` ở gốc không che hai thư mục này.
- [x] Công cụ ở gốc chỉ quét code API: `vitest.config.ts` lấy `src/**/*.spec.ts`, `vitest.config.e2e.ts` lấy `test/**/*.e2e-spec.ts`, `tsconfig.json` loại `node_modules`, `dist`, `web`.
- [x] `ServeStaticModule` trỏ tới `web/dist` với `exclude: ['/api/{*path}', '/assets/{*path}']`. Viết sai mẫu này thì app vẫn khởi động, nhưng trang con trả 500 hoặc API lạ trả về HTML.
- [x] Dockerfile thêm bước build web. `.dockerignore` chặn mọi thứ nên phải mở đúng các file của `web/`; thêm file cấu hình mới trong `web/` thì nhớ mở thêm.
- [x] CI: lint, test, build cho web. Trên image Docker, kiểm tra `/courts/1` trả trang web và `/api/v1/nope` vẫn trả JSON 404. Test e2e hiện có không bắt được lỗi này, vì `Test.createTestingModule()` không nạp phần phục vụ file tĩnh.

**Xong khi:** mở thẳng một trang con thì ra web; các lệnh cũ ở gốc và CI vẫn xanh.
**Tự kiểm tra:** Vì sao cùng origin thì không cần CORS? F5 ở một trang con thì server phải trả gì?

### Phase W1: Xem sân
- [x] Danh sách sân: lọc theo môn, quận, giá, có phân trang, bộ lọc nằm trên URL. Bỏ tham số rỗng trước khi gọi API: `maxPrice=` bị hiểu là 0 và trả danh sách trống.
- [x] Danh sách quận là hằng số trong web, vì API so khớp chính xác từng chữ và chưa có endpoint liệt kê quận.
- [x] Chi tiết sân: chọn ngày, giờ, thời lượng, xem giá tạm tính.
- [x] Hàm thuần tính giờ đặt được, có unit test. API chỉ trả khoảng trống, nên web tự bỏ giờ đã qua của hôm nay, giờ cách hiện tại quá 30 × 24 giờ, và khoảng trống dưới 60 phút. Luôn hiện giờ Việt Nam; giờ đóng cửa 24:00 hiện đúng là 24:00.
- [x] Kiểu dữ liệu sinh từ `/docs-json` bằng `openapi-typescript` kèm TypeScript 5, vì công cụ này chưa nhận bản 6. CI sinh lại và so với file đã commit.

**Xong khi:** khách chưa đăng nhập tìm được sân và chỉ thấy những giờ thật sự đặt được.
**Tự kiểm tra:** Vì sao `new Date().toISOString().slice(0, 10)` cho sai ngày vào sáng sớm ở Việt Nam?

### Phase W2: Đăng nhập
- [x] API: cookie, guard và chống CSRF như mục 4. Trong `test/auth.e2e-spec.ts` chỉ đổi cách lấy và gửi token, giữ nguyên các điều đang kiểm tra. Sửa DECISIONS.md và các bước Swagger trong README.
- [x] Web: đăng ký, đăng nhập, đăng xuất. Đăng nhập xong quay lại đúng sân, ngày và giờ đang chọn.
- [x] Nút điền sẵn tài khoản demo USER và OWNER. Mật khẩu lấy từ biến `VITE_DEMO_PASSWORD` lúc build, không có biến thì ẩn nút.
- [x] Playwright chạy với `AuthService` và PostgreSQL thật, trên database dev. Không dùng database của e2e API, vì e2e đó xóa schema mỗi lần chạy. Đăng nhập một lần rồi dùng lại phiên, vì login giới hạn 10 lần mỗi phút.

**Xong khi** Playwright có: ba tab cùng hết hạn access token → cả ba vẫn đăng nhập; đăng xuất một tab → tab khác ra theo; POST từ origin khác → 403 và dữ liệu không đổi. F5 đúng lúc đang refresh thì đo và ghi kết quả vào DECISIONS.md.
**Tự kiểm tra:** Có XSS thì cookie `httpOnly` chặn được gì và không chặn được gì? Đã có `SameSite=Strict`, vì sao vẫn kiểm tra CSRF?

### Phase W3: Đặt sân (quan trọng nhất)
- [x] API: `BookingResponseDto` thêm `expiresAt` và ba trường của sân. `expiresAt` phải khai báo `type: Date, nullable: true` cho Swagger, nếu không kiểu sinh ra cho web bị sai. Cập nhật test đang so khớp nguyên response.
- [x] Xác nhận, gọi `POST /bookings`, rồi sang trang booking. Mất mạng thì không gửi lại mà xem `GET /bookings/me`, vì lần đầu có thể đã thành công. Đặt `networkMode: 'always'` cho mutation: mặc định TanStack Query giữ request khi mất mạng rồi tự gửi sau, khách không biết sân đã bị đặt.
- [x] Gặp `409 SLOT_TAKEN` thì báo giờ vừa có người đặt và tải lại giờ trống.
- [x] Trang booking đếm ngược 10 phút và hỏi lại API mỗi 5 giây khi còn PENDING. Về 0 thì hiện "đang cập nhật", không tự ghi là hết hạn: trạng thái do server quyết và có thể trễ khoảng một phút.
- [x] Danh sách booking của tôi, nút hủy. Nhắc trước khi đặt: nếu giờ chơi còn dưới 2 giờ thì chủ sân xác nhận xong là không hủy được nữa.

**Xong khi** Playwright có: hai khách cùng bấm một giờ → một người đặt được, người kia thấy thông báo và giờ trống mới; đặt rồi hủy → giờ đó trống lại.
**Tự kiểm tra:** Web đã ẩn giờ bận, vì sao vẫn phải xử lý 409?

### Phase W4: Chủ sân xác nhận
- [x] API: `GET /bookings/pending` cho OWNER và ADMIN, trả booking PENDING trên mọi sân của người gọi (ADMIN thấy mọi sân), sắp hết hạn đứng trước. Khai báo trước `GET /bookings/:id`, nếu không chữ "pending" bị đọc thành id và trả 400.
- [x] API: booking thêm `customerName`; sửa phân quyền của confirm theo quyết định 6.
- [x] Màn hình chờ xác nhận: tên khách, sân, giờ, thời gian còn lại, nút xác nhận. Hỏi lại mỗi 15 giây kể cả khi tab đang ẩn, số booking chờ hiện trên tiêu đề tab.
- [x] Không có nút từ chối, vì spec chỉ cho người đặt hủy. Màn hình ghi rõ booking không được xác nhận sẽ tự hết hạn.

**Xong khi:** chủ sân xác nhận thì trang của khách tự chuyển sang CONFIRMED. E2e có: USER gọi endpoint mới → 403; chủ sân A không thấy booking trên sân của chủ sân B.
**Tự kiểm tra:** Hỏi lại định kỳ hơn và kém gì so với WebSocket?

### Phase W5: Hoàn thiện và deploy
- [x] Dùng được bằng bàn phím và trên màn hình rộng 360 px.
- [x] Playwright chạy trong CI trên image Docker.
- [ ] Deploy theo `docs/DEPLOY.md`, rồi kiểm tra trên bản HTTPS: cookie có `Secure`, console không có lỗi CSP, file JS có được nén không (Express gửi không nén). Thử điện thoại trên bản này, vì bản build mở qua HTTP trong mạng LAN chỉ ra trang trắng.
- [ ] README: điền link web sau khi deploy.
- [x] README: tài khoản demo USER và OWNER, ảnh chụp. Muốn xem hai vai cùng lúc thì mở thêm cửa sổ ẩn danh, vì các tab dùng chung cookie. Sân số lẻ là của `owner1`, số chẵn của `owner2`.

**Xong khi:** người lạ mở link, đặt được sân trên web, rồi đăng nhập chủ sân demo và xác nhận được.
**Tự kiểm tra:** Header nào của helmet làm bản build trắng trang khi mở qua HTTP trong mạng LAN?

### Phase W6: Thanh toán
Trước phase này, đặt xong thì trang chỉ đếm ngược 10 phút và chờ chủ sân. API có thanh toán từ phase 5, nhưng chỉ trả được bằng lệnh `npm run fake:pay`.

- [x] API: `GET` và `POST /fake-gateway/:providerRef` đóng vai cổng thanh toán. Nó chỉ ký rồi gửi webhook thật qua HTTP, không tự sửa payment hay booking.
- [x] API: booking trả thêm `paymentStatus`, gộp từ mọi payment của booking đó. Vì vậy mỗi booking có tối đa 10 payment, quá thì trả 409 `TOO_MANY_PAYMENTS`.
- [x] API: `GET /bookings/upcoming` cho OWNER và ADMIN. Lượt trả qua mạng tự thành CONFIRMED, không qua danh sách chờ, nên thiếu danh sách này thì chủ sân không biết là có khách. Khai báo trước `GET /bookings/:id` như `pending`.
- [x] Trang lượt đặt có bước tiếp theo: nút thanh toán, hoặc chờ chủ sân xác nhận để trả tại sân. Trang nói rõ khi thanh toán thất bại, khi đã trả, và khi tiền đang chờ hoàn. Còn dưới 2 giờ là tới giờ chơi thì báo trước là thanh toán hoặc chủ sân xác nhận rồi thì không hủy được nữa.
- [x] Trang cổng thanh toán giả lập: trả tiền, thử trường hợp thất bại, hoặc quay lại. Ghi rõ là không có tiền thật.
- [x] Trang "Sắp tới" của chủ sân: các lượt đã xác nhận, ai đã thanh toán, ai trả tại sân.

**Xong khi** Playwright có: đặt sân → thanh toán thất bại → thanh toán lại → "Đã xác nhận"; chủ sân thấy lượt đó ở "Sắp tới"; hủy lượt đã trả → "đang chờ hoàn lại".
**Tự kiểm tra:** Trang cổng biết khách đã trả xong, vì sao vẫn phải chờ webhook mà không để trang đó gọi API xác nhận booking? Khách mở cổng thanh toán rồi 15 phút sau mới bấm trả thì tiền và lượt đặt ra sao?

**Điểm cộng, làm sau:** quản lý sân cho chủ sân (danh sách gồm cả sân đã ẩn, thêm, sửa, ẩn, lịch theo ngày; cần thêm `GET /courts/managed`); hoàn tiền (hiện chỉ đánh dấu `REFUND_REQUIRED`; cần thêm một trạng thái cho `payments`, tức là đổi schema).
**Không làm:** tìm sân theo giờ trống, ảnh sân, bản đồ, đa ngôn ngữ, SSR, WebSocket.

## 4. Auth: cách làm và phần chưa kiểm chứng

### Cách làm
- Hai cookie `httpOnly`, `SameSite=Strict`, thêm `Secure` ở production: `access_token` (path `/api/v1`, 15 phút) và `refresh_token` (path `/api/v1/auth`, 7 ngày). Login và refresh trả 204.
- `JwtAuthGuard` đọc header `Authorization` trước, không có mới đọc cookie. Test e2e của sân và booking dùng header nên không phải đổi cách đăng nhập.
- `app.enableCsrfProtection()` có sẵn trong NestJS, gọi trong `configureApp()` ngay sau `helmet()`. Request không đến từ trình duyệt vẫn qua được, gồm cả webhook thanh toán.
- Refresh thiếu cookie thì trả 401 `INVALID_REFRESH_TOKEN`. Refresh lỗi thì không xóa cookie, vì câu trả lời đến muộn sẽ xóa nhầm phiên vừa đăng nhập lại.
- Backend thu hồi cả phiên khi một refresh token bị dùng hai lần. Vì vậy web dùng `navigator.locks` để mỗi lúc chỉ một tab được refresh, login hoặc logout. Không gọi refresh trong `useEffect`.

### Đã kiểm chứng ở phase W2
Chạy web thật với `AuthService` và PostgreSQL thật, trên Chrome. Số liệu ở DECISIONS.md, mục "Web, phase W2".
- Ba tab cùng hết hạn token: có khóa thì không mất phiên, bỏ khóa thì mất.
- Đăng xuất một tab thì tab khác ra theo. Form ở origin khác bị chặn 403.
- F5 đúng lúc đang refresh: mạng chậm đều thì không mất phiên. Chỉ mất khi riêng câu trả lời của refresh bị chậm. Chấp nhận, không thêm code.
- Bấm Back sau khi đăng xuất: trang cũ hiện lại, đã sửa bằng cách tải lại trang.

### Chưa kiểm chứng
1. **Safari, Firefox, điện thoại.** Chưa chạy. Bảng hỗ trợ của MDN ghi `navigator.locks` có từ Safari 15.4 và Firefox 96.
2. **Railway.** Chưa biết cookie `Secure` và các header `Origin`, `Sec-Fetch-Site` có tới app nguyên vẹn không. Mới thấy hai header này đi qua nguyên vẹn trên một trang công khai khác chạy trên Railway.
3. **Máy ngủ giữa lúc refresh.** Chưa thử.

### Phương án khác
Chỉ để refresh token trong cookie, access token giữ trong `sessionStorage`. Guard không phải sửa, và bản thử phần web đã chạy theo cách này với API giả lập. Không chọn vì mã độc trong trang đọc được access token ([OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) khuyên không lưu token ở đó), và mỗi tab phải tự refresh riêng.

## 5. Giao diện

- Điểm nhấn là dải giờ của một ngày, vẽ như mặt sân nhìn từ trên: giờ trống mang màu sân, giờ đã đặt gạch chéo xám, giờ đang chọn màu vàng bóng tennis. Bên dưới là nút chọn thật của HTML nên dùng được bằng bàn phím.
- Danh sách sân xếp thành hàng để dễ so giá. Trạng thái luôn có chữ đi kèm, không chỉ phân biệt bằng màu.
- Font Archivo: đủ dấu tiếng Việt, có ký hiệu ₫, chữ số đều cột nên giá và giờ thẳng hàng.
- Màu: nền `#EDF1F4`, chữ `#13293D`, giờ đang chọn `#DCEB3C`. Màu sân: bóng đá `#2F7A3B`, cầu lông `#0C6F6A`, tennis `#1F5FA8`, pickleball `#6A4BB0`; chữ trên màu sân luôn là trắng để đủ tương phản.
