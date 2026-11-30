# LifeOS

LifeOS là ứng dụng web có thể cài lên màn hình chính để theo dõi thời khóa biểu, kế hoạch, phiên tập trung, giấc ngủ và chi tiêu. Tab Lịch sử giúp xem lại hoạt động theo ngày.

## Chạy trên máy

```bash
npm install
npm run dev
npm test
npm run lint
npm run build
```

`npm run dev` mở máy chủ phát triển. `npm run build` tạo bản production trong `dist/`. Dùng `npm run preview` để thử bản build và chế độ ngoại tuyến.

## Lưu trữ và sao lưu

Dữ liệu nằm trong trình duyệt trên từng thiết bị. IndexedDB giữ bản dữ liệu chính và điều phối thao tác ghi giữa các tab. LocalStorage giữ bản sao phục vụ khởi động và tương thích dữ liệu cũ. Sau khi service worker tải xong tài nguyên của bản production, LifeOS có thể mở lại khi mất mạng.

Trong **Cài đặt → Sao lưu dữ liệu**, bạn có thể xuất JSON để giữ một bản riêng hoặc chuyển sang thiết bị khác. Khôi phục JSON sẽ thay thế dữ liệu hiện tại sau khi xác nhận.

## PIN và thông báo

PIN 4 số khóa giao diện **Ví & Kho**. Dữ liệu lưu trên thiết bị và bản sao lưu JSON ở dạng đọc được. Phạm vi che dữ liệu trên Tìm kiếm, Lịch sử và CSV phụ thuộc vào các màn hình áp dụng trạng thái khóa.

Nhắc nhở cần quyền thông báo của trình duyệt. LifeOS chỉ quét nhắc khi ứng dụng đang mở hoặc khi bạn quay lại trang. Nếu cần nhắc theo lịch hệ thống, bạn có thể xuất kế hoạch có giờ thành tệp `.ics` và nhập vào ứng dụng lịch.
