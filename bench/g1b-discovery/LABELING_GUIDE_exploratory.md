# Hướng dẫn gán nhãn lượt mù (EXPLORATORY, DRAFT)

Áp dụng cho `EXPLORATORY-labels-blind.csv`. Căn cứ: lock mục 7.4, 8.2, 8.4. Kết quả của chế độ này KHÔNG phải bằng chứng gate. Người viết analyzer (tôi, Claude) không điền, sửa hay duyệt phiếu này.

## 1. Phiếu có gì
- 570 dòng = 30 thay đổi x 19 step. Mỗi dòng là một cặp (thay đổi, step).
- Cột có sẵn: `change_id`, `category`, `file`, `symbol` (tên hàm và dòng bắt đầu), `journey`, `step`.
- Cột bạn điền: `impact`, `impact_basis`, `chain`, `confidence`.
- Không có cột `reachable`. Đừng tự mở file coverage hay danh sách hàm đã chạy khi gán nhãn lượt này. Cột đó chỉ được nối vào sau khi nhãn đóng băng.

## 2. Câu hỏi cho mỗi dòng
"Nếu hành vi của hàm này bị thay đổi (kết quả trả về hoặc tác dụng phụ khác đi), thì người dùng ở bước này có thấy kết quả khác không?"
- Đây là thay đổi giả định về hành vi của hàm, không phải một dòng sửa cụ thể. Phiếu chỉ cho biết hàm nào bị đổi.
- Ngoại lệ `cosmetic`: thay đổi chỉ là comment hoặc khoảng trắng.
- Với `types`: thay đổi giả định là đổi hình dạng của kiểu hoặc interface (thêm, bỏ hay đổi kiểu một thành viên).

## 3. Giá trị các cột
| Cột | Giá trị | Ghi chú |
|---|---|---|
| `impact` | `impacted` hoặc `not-impacted` | Bắt buộc ở mọi dòng. Không để trống. |
| `impact_basis` | một câu | Bắt buộc khi `impacted`: hành vi hay kết quả quan sát được nào đổi. Với `not-impacted` có thể để trống, nhưng nên ghi lý do ngắn khi hàm rõ ràng nằm trên đường chạy của step. |
| `chain` | các bước `symbol (file:dòng)` từ hàm bị đổi lên tới entrypoint của step | Bắt buộc khi bạn đánh `impacted` mà không chắc hàm đó có chạy trong step. Nếu có bước đi qua dispatch (event bus, strategy, handler, DI), ghi loại dispatch và đích cụ thể. |
| `confidence` | để trống hoặc `unsure` | Dùng `unsure` khi bạn chưa chắc. Không tự đoán cho xong. |

## 4. Quy tắc phải theo
1. Bạn quyết `impact` bằng hiểu biết về ứng dụng và đọc mã. Coverage không bao giờ quyết thay bạn.
2. `impacted` chỉ khi bạn nêu được hiệu ứng quan sát được. Hàm "có chạy" chưa đủ để là `impacted`.
3. Một hàm không có chuỗi gọi nào tới step thì là `not-impacted`. Một hàm không chạy trong test vẫn có thể `impacted` nếu bạn ghi được chuỗi gọi hợp lệ.
4. Cosmetic luôn `not-impacted` ở mọi step. Phiếu sẽ báo lỗi nếu bạn đánh `impacted`.
5. Nhóm `unrelated`: ngoài `not-impacted`, hãy ghi lại một lần cho mỗi thay đổi rằng bạn đã kiểm tra và không có chuỗi gọi nào từ entrypoint của hành trình tới hàm đó (điều kiện của lock 7.2).
6. Không sửa nhãn sau khi đóng băng. Lỗi phát hiện sau đó được ghi là phát hiện "labeling error", không sửa tay.

## 5. Cách làm hiệu quả (gợi ý, không bắt buộc)
- Làm theo thay đổi, không theo từng dòng. Với mỗi `change_id`, đọc hàm một lần, tự hỏi nó dùng ở hành trình nào (giỏ hàng, tài khoản, quản trị đơn, khuyến mãi), rồi điền 19 dòng của nó. Phần lớn các dòng sẽ là `not-impacted` cùng một lý do.
- Điền các dòng `impacted` trước, mỗi dòng kèm `impact_basis`. Sau đó chuyển phần còn lại sang `not-impacted`.
- Hàm nằm ở chỗ dispatch (handler, strategy, listener) là chỗ dễ sai nhất. Ghi `unsure` nếu chuỗi gọi phải đi qua container hoặc event bus mà bạn không theo dõi được trọn vẹn.

## 6. Kiểm tra và đóng băng (hai bước tách riêng)
- Kiểm tra cấu trúc (không đọc nội dung nhãn): `node scripts/labels.mjs validate --labels <phiếu đã điền> --changes EXPLORATORY-changes.json --entrypoints entry.json`. Chỉ báo thiếu dòng, giá trị sai hoặc `impacted` thiếu `impact_basis`.
- Đóng băng: tính SHA-256 của phiếu đã điền, ghi vào DECISIONS trước khi chạy `labels.mjs join` (thêm cột `reachable`) và trước khi chạy analyzer. Chưa có bước nào trong số này được phép chạy cho tới khi bạn cho phép.

## 7. Giới hạn của "lượt mù" ở nhánh này
Bạn là chủ journey và đã nhìn số lượng ứng viên coverage mỗi step, nên lượt mù của bạn chỉ mù một phần. Bước hai người review và kiểm tra đồng thuận (mục 8.2 bước 4 và 5) được ghi là "absent". Mọi bảng kết quả phải mang nhãn EXPLORATORY.
