// Plain-text reports in the layouts the worker has produced over time.
// See docs/report.md: every one of them must still export.

/** Current format (Hướng dẫn 42-HD/BTCTW), as the worker emits it today. */
export const CURRENT_REPORT = `ĐẢNG ỦY PHƯỜNG CẨM LỆ
CHI BỘ KHU DÂN CƯ SỐ 3
Số 05-NQ/CB
Cẩm Lệ, ngày 04 tháng 4 năm 2026

NGHỊ QUYẾT
Lãnh đạo thực hiện nhiệm vụ tháng 5/2026

Ngày 04/4/2026, tại Nhà sinh hoạt cộng đồng, Chi bộ tổ chức sinh hoạt chi bộ thường kỳ tháng 4/2026.

I. ĐÁNH GIÁ KẾT QUẢ THỰC HIỆN NHIỆM VỤ THÁNG 4
1. Về công tác chính trị, tư tưởng
Đồng chí Bí thư phát biểu: "Chi bộ đã hoàn thành tốt nhiệm vụ."
a) Công tác tuyên truyền
• Tuyên truyền bầu cử đến từng hộ gia đình.
- Tổng vệ sinh khu dân cư.
2. Thu nộp đảng phí
| STT | Họ và tên | Số tiền | Ghi chú |
|---|---|---|---|
| 1 | Nguyễn Văn A | 50.000đ | Đã nộp |
| 2 | Trần Thị <B> & C | 30.000đ |  |

II. NHIỆM VỤ THÁNG 5
1. Tổ chức kỷ niệm ngày 19/5.

Nơi nhận:
- Đảng ủy phường,
- Đảng viên chi bộ,
- Lưu Chi bộ.

T/M CHI ỦY
BÍ THƯ
Nguyễn Văn Bình
`;

/** Earliest format: no header block, body only. */
export const HEADERLESS_REPORT = `I. ĐÁNH GIÁ KẾT QUẢ
1. Công tác đón Tết
Chi bộ tặng quà cho đảng viên khó khăn.
II. NHIỆM VỤ THÁNG 3
1. Công tác bầu cử
`;

/** Format with the verbatim transcript in a PHỤ LỤC appendix. */
export const APPENDIX_REPORT = `ĐẢNG ỦY PHƯỜNG CẨM LỆ
CHI BỘ SỐ 7
Số 02-NQ/CB
Cẩm Lệ, ngày 10 tháng 3 năm 2026

NGHỊ QUYẾT
Lãnh đạo thực hiện nhiệm vụ tháng 4/2026

I. ĐÁNH GIÁ
1. Công tác an ninh.

Nơi nhận:
- Lưu Chi bộ.

T/M CHI ỦY
BÍ THƯ
Lê Văn C

PHỤ LỤC: Ý KIẾN PHÁT BIỂU
Đồng chí A: "Tôi đồng ý."
Đồng chí B: "Tôi cũng đồng ý."
`;
