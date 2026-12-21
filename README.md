# Mốc câu hỏi CBCC

## Mở Chrome CBCC

1. Nhấp đúp **Chrome CBCC** trên Desktop hoặc trong thư mục dự án. Cũng có thể chạy `npm.cmd start`.
2. Đăng nhập VNeID trong cửa sổ mới ở lần đầu tiên.
3. Mở trang bài học để thấy bảng **Mốc câu hỏi**. Lối tắt tự nạp tiện ích mỗi lần mở trình duyệt.

Hãy mở bằng lối tắt để dùng đúng hồ sơ. Chrome CBCC dùng bản Chrome for Testing đặt tại `browser\chrome-win64` và hồ sơ riêng ở `%LOCALAPPDATA%\CBCC-Study\User Data`. Phiên của Chrome chính không được sao chép sang. Chrome CBCC giữ phiên đăng nhập khi CBCC còn cho phép. Nếu đăng xuất, xóa dữ liệu trang hoặc hết phiên, bạn có thể phải xác nhận VNeID lại.

## Mở lại và dùng các mốc đã lưu

- Trong một bài, mở **Cả khóa** rồi bấm **Tải mốc và câu hỏi cả khóa**. Tiện ích đọc lần lượt các trang bài học từ mục lục của khóa đang mở. CBCC có thể ghi nhận lượt truy cập. Bấm **Dừng tải** để dừng.
- Mở **Tổng hợp câu hỏi** rồi bấm **Lưu JSON** để tải `cau-hoi-cbcc.json`. Các bài chưa tải có danh sách trống. Mỗi mốc có tên video, số giây, phút và giây, câu hỏi và các lựa chọn. Tiện ích lưu nội dung này cùng các mốc, không lưu lựa chọn của người học.
- Bấm mốc dưới tên bài để mở đúng bài và tua sau khi kiểm tra lại thời gian. Chrome có thể yêu cầu bấm phát thủ công sau khi chuyển trang. Nếu trang thay đổi mốc, chọn thời gian mới ở đầu bảng.
- Tiện ích lưu tên phần video, mã bài, mã video và số giây trong bộ nhớ cục bộ của trang CBCC. Sau 7 ngày, tiện ích bỏ qua dữ liệu cũ khi mở trang. Mỗi khóa có danh sách riêng. Không xuất cookie hay thông tin VNeID.

## Dùng khi học

- Trong trang bài giảng, bảng **Mốc câu hỏi** nằm bên phải. Bấm tên video kèm thời gian để tua thẳng đến đúng giây của câu hỏi. Nếu Chrome yêu cầu thao tác phát, bấm Play trên video rồi chọn lại mốc.
- Bấm **Trang sau** để đi tiếp từng trang bằng nút của khóa học. Khi đang làm câu hỏi, dùng nút của CBCC để tiếp tục. Bảng tự thu gọn khi câu hỏi mở. Có thể dùng dấu **−** hoặc **+** để thu gọn và mở lại.
- Bảng đọc `InVideoQuizXBlockV2.config` trong JavaScript của từng bài. Hãy mở trực tiếp bài thiếu mốc nếu cấu hình chỉ được nạp khi phát video. Nếu trang không cung cấp mốc, bảng không thể dự đoán trước.
- Tiện ích dùng thanh tua của CBCC, không trả lời, gửi bài hoặc đánh dấu hoàn thành. Tiện ích không cần máy chủ Node.js, không lưu thông tin đăng nhập và không gửi bản sao bài học ra ngoài.

## Cập nhật và kiểm thử

- [Chrome for Testing](https://developer.chrome.com/docs/automation-and-testing/chrome-for-testing) không tự cập nhật. Dùng bản này riêng cho CBCC. Đóng các cửa sổ Chrome CBCC và chạy `npm.cmd run browser:install` trong thư mục dự án để cài hoặc cập nhật từ Google. Giữ nguyên thư mục dự án để lối tắt trên Desktop hoạt động.
- Sau khi sửa tiện ích, đóng hết cửa sổ Chrome CBCC và mở lại bằng lối tắt.
- `npm.cmd ci` và `npm.cmd test` dành cho kiểm thử với bài học mô phỏng và hồ sơ tạm riêng.
