// Fourteen businesses to learn from. None sells coffee or clothes: those two shops are for grading.
//
// goods: [name, group, price, cost in % of price]. Lists of column names are alternatives; a book picks one.

const PAY = [["thanh_toan", "hinh_thuc_tt", "cach_tra"], "hình thức thanh toán", ["Tiền mặt", "Chuyển khoản", "Thẻ", "Ví điện tử"]];

export const WORLDS = {
  "nha-thuoc": {
    sales: ["ban_thuoc", "hoa_don", "phieu_ban"], key: [["so_hd", "ma_hoa_don"], "hóa đơn"], item: [["thuoc", "ten_thuoc"], "thuốc", "hộp"], list: ["danh_muc_thuoc", "thuoc_kho"], group: [["nhom", "nhom_thuoc"], "nhóm"],
    cats: [[["quay", "nha_thuoc"], "nhà thuốc", ["An Khang", "Minh Tâm", "Phúc Đức", "Hồng Ngọc", "Đại Nam"]], PAY],
    goods: [["Paracetamol 500", "Giảm đau", 25000, 60], ["Ibuprofen 400", "Giảm đau", 42000, 62], ["Amoxicillin", "Kháng sinh", 68000, 70], ["Cefuroxime", "Kháng sinh", 125000, 72], ["Vitamin C sủi", "Vitamin", 55000, 50], ["Kẽm gluconat", "Vitamin", 89000, 48], ["Men vi sinh", "Tiêu hóa", 110000, 55], ["Than hoạt tính", "Tiêu hóa", 32000, 58]],
    status: [["trang_thai"], "Đã bán", [["Đã trả lại", "bị trả lại"], ["Đã hủy", "bị hủy"]]], customer: [["ma_khach", "khach"], "khách"],
    lacks: [["Dược sĩ nào bán được nhiều nhất?", "dược sĩ của từng hóa đơn"], ["Thuốc nào sắp hết hạn?", "hạn dùng của thuốc"], ["Còn bao nhiêu hộp Amoxicillin trong kho?", "tồn kho"], ["Có bao nhiêu hóa đơn bán theo đơn bác sĩ?", "đơn bác sĩ kèm hóa đơn"]],
  },
  "hieu-sach": {
    sales: ["ban_sach", "don_sach"], key: [["ma_don", "so_phieu"], "đơn"], item: [["ten_sach", "sach"], "cuốn sách", "cuốn"], list: ["sach", "danh_muc_sach"], group: [["the_loai"], "thể loại"],
    cats: [[["chi_nhanh"], "chi nhánh", ["Tràng Tiền", "Nguyễn Huệ", "Bạch Đằng", "Ngô Quyền"]], [["kenh", "kenh_ban"], "kênh bán", ["Tại quầy", "Trang web", "Hội sách"]]],
    goods: [["Dế Mèn phiêu lưu ký", "Thiếu nhi", 68000, 55], ["Kính vạn hoa", "Thiếu nhi", 95000, 57], ["Số đỏ", "Văn học", 82000, 54], ["Tắt đèn", "Văn học", 60000, 52], ["Lược sử thời gian", "Khoa học", 145000, 60], ["Vũ trụ trong vỏ hạt dẻ", "Khoa học", 168000, 61], ["Đắc nhân tâm", "Kỹ năng", 86000, 50], ["Tư duy nhanh và chậm", "Kỹ năng", 199000, 63]],
    status: [["tinh_trang"], "Hoàn tất", [["Đổi trả", "bị đổi trả"], ["Hủy", "bị hủy"]]], customer: [["ma_kh", "thanh_vien"], "khách"],
    lacks: [["Tác giả nào bán chạy nhất?", "tác giả của từng cuốn"], ["Độc giả dưới 18 tuổi mua bao nhiêu cuốn?", "tuổi của khách"], ["Sách nào được chấm nhiều sao nhất?", "điểm đánh giá"], ["Tiền thuê mặt bằng chiếm bao nhiêu phần trăm doanh thu?", "tiền thuê mặt bằng"]],
  },
  "sieu-thi-mini": {
    sales: ["ban_le", "hoa_don_chi_tiet"], key: [["ma_hd"], "hóa đơn"], item: [["mat_hang", "ten_hang"], "mặt hàng", "sản phẩm"], list: ["hang_hoa"], group: [["nganh_hang"], "ngành hàng"],
    cats: [[["cua_hang", "diem_ban"], "điểm bán", ["Láng Hạ", "Giảng Võ", "Phú Nhuận", "Hải Châu", "Lê Chân", "Xuân Khánh"]], PAY],
    goods: [["Gạo ST25 5kg", "Lương thực", 185000, 82], ["Mì gói thùng", "Lương thực", 112000, 85], ["Dầu ăn 1 lít", "Gia vị", 52000, 80], ["Nước mắm 750ml", "Gia vị", 64000, 74], ["Bột giặt 3kg", "Hóa phẩm", 139000, 78], ["Nước rửa chén", "Hóa phẩm", 36000, 70], ["Sữa tươi lốc 4", "Sữa", 33000, 81], ["Sữa chua hộp", "Sữa", 28000, 77]],
    status: [["trang_thai", "tinh_trang"], "Đã thanh toán", [["Hoàn tiền", "được hoàn tiền"], ["Đã hủy", "bị hủy"]]], customer: [["the_thanh_vien", "ma_khach"], "khách"],
    lacks: [["Thu ngân nào làm sai sót nhiều nhất?", "thu ngân và lỗi của họ"], ["Mặt hàng nào sắp hết trong kho?", "tồn kho"], ["Nhà cung cấp nào giao hàng trễ nhất?", "nhà cung cấp và ngày giao"], ["Khách phải xếp hàng chờ trung bình bao lâu?", "thời gian chờ"]],
  },
  "vat-lieu": {
    sales: ["xuat_hang", "phieu_xuat"], key: [["so_phieu", "ma_phieu"], "phiếu"], item: [["vat_tu", "ten_hang"], "vật tư", "đơn vị"], list: ["vat_tu", "bang_gia"], group: [["loai", "phan_loai"], "loại"],
    cats: [[["kho"], "kho", ["Kho Đông", "Kho Tây", "Kho Nam", "Kho Bắc"]], [["loai_khach"], "loại khách", ["Thầu xây dựng", "Khách lẻ", "Đại lý"]]],
    goods: [["Xi măng PCB40", "Xi măng", 92000, 86], ["Xi măng trắng", "Xi măng", 210000, 84], ["Thép phi 10", "Thép", 128000, 90], ["Thép hộp 40x80", "Thép", 315000, 88], ["Gạch ống", "Gạch", 1500, 70], ["Gạch lát 60x60", "Gạch", 185000, 72], ["Sơn nội thất 5 lít", "Sơn", 620000, 66], ["Sơn chống thấm", "Sơn", 890000, 68]],
    status: [["trang_thai"], "Đã xuất", [["Chờ xuất", "chờ xuất"], ["Đã hủy", "bị hủy"]]], customer: [["ma_khach"], "khách"],
    lacks: [["Tài xế nào chở nhiều chuyến nhất?", "tài xế của từng phiếu"], ["Khách nào còn nợ tiền?", "công nợ của khách"], ["Phí vận chuyển trung bình là bao nhiêu?", "phí vận chuyển"], ["Công trình nào dùng nhiều thép nhất?", "công trình nhận hàng"]],
  },
  "phong-kham": {
    sales: ["luot_kham", "dich_vu_kham"], key: [["ma_luot", "so_ho_so"], "lượt khám"], item: [["dich_vu"], "dịch vụ", "lần"], list: ["bang_gia_dich_vu", "dich_vu_list"], group: [["chuyen_khoa", "khoa"], "chuyên khoa"], money: "tiền khám",
    cats: [[["co_so"], "cơ sở", ["Hoàn Kiếm", "Thanh Xuân", "Long Biên", "Hà Đông"]], [["bac_si"], "bác sĩ", ["BS Lan", "BS Hùng", "BS Mai", "BS Quang", "BS Thảo"]]],
    goods: [["Khám nội tổng quát", "Nội", 250000, 45], ["Điện tim", "Nội", 180000, 35], ["Siêu âm bụng", "Chẩn đoán hình ảnh", 300000, 40], ["Chụp X-quang", "Chẩn đoán hình ảnh", 220000, 42], ["Lấy cao răng", "Răng hàm mặt", 350000, 38], ["Trám răng", "Răng hàm mặt", 450000, 41], ["Khám mắt", "Mắt", 200000, 36], ["Đo khúc xạ", "Mắt", 90000, 30]],
    status: [["trang_thai"], "Đã khám", [["Không đến", "không đến"], ["Hoãn", "bị hoãn"]]], customer: [["ma_benh_nhan", "benh_nhan"], "bệnh nhân"],
    lacks: [["Bệnh nhân nữ chiếm bao nhiêu phần trăm?", "giới tính bệnh nhân"], ["Bệnh nào được chẩn đoán nhiều nhất?", "chẩn đoán của từng lượt"], ["Bao nhiêu lượt có bảo hiểm y tế?", "bảo hiểm y tế"], ["Bệnh nhân chờ trung bình bao nhiêu phút?", "thời gian chờ"]],
  },
  "khach-san": {
    sales: ["dat_phong", "luu_tru"], key: [["ma_dat", "ma_booking"], "lượt đặt"], item: [["loai_phong", "phong"], "loại phòng", "đêm"], list: ["phong", "bang_phong"], group: [["hang", "hang_phong"], "hạng"], qty: ["so_dem", "dem"],
    cats: [[["kenh_dat", "nguon"], "kênh đặt", ["Gọi điện", "Trang web", "Đại lý du lịch", "Khách vãng lai"]], [["chi_nhanh", "khach_san"], "khách sạn", ["Sầm Sơn", "Hạ Long", "Đà Lạt", "Phú Quốc"]]],
    goods: [["Phòng đơn", "Tiêu chuẩn", 450000, 40], ["Phòng đôi", "Tiêu chuẩn", 600000, 42], ["Phòng gia đình", "Cao cấp", 1100000, 45], ["Phòng hướng biển", "Cao cấp", 1450000, 44], ["Suite góc", "Hạng sang", 2600000, 48], ["Suite tổng thống", "Hạng sang", 6500000, 50]],
    status: [["trang_thai"], "Đã ở", [["Đã hủy", "bị hủy"], ["Không đến", "không đến"]]], customer: [["ma_khach"], "khách"],
    lacks: [["Khách nước ngoài chiếm bao nhiêu phần trăm?", "quốc tịch khách"], ["Công suất phòng tháng này là bao nhiêu?", "tổng số phòng hiện có"], ["Khách phàn nàn điều gì nhiều nhất?", "phản hồi của khách"], ["Tiền ăn sáng thu được bao nhiêu?", "tiền ăn sáng"]],
  },
  "anh-ngu": {
    sales: ["dang_ky", "ghi_danh"], key: [["ma_dk", "so_bien_lai"], "lượt đăng ký"], item: [["khoa_hoc", "lop"], "khóa học", "suất"], list: ["khoa_hoc", "chuong_trinh"], group: [["trinh_do", "cap_do"], "trình độ"], money: "học phí",
    cats: [[["co_so"], "cơ sở", ["Cầu Diễn", "Mỹ Đình", "Tân Bình", "Gò Vấp"]], [["biet_qua", "nguon"], "nguồn", ["Bạn giới thiệu", "Mạng xã hội", "Tờ rơi", "Hội thảo"]]],
    goods: [["Phonics thiếu nhi", "Cơ bản", 2400000, 50], ["Giao tiếp 1", "Cơ bản", 3200000, 52], ["Giao tiếp 2", "Trung cấp", 3600000, 53], ["Luyện TOEIC 650", "Trung cấp", 4200000, 48], ["Luyện IELTS 6.5", "Nâng cao", 7800000, 55], ["Viết học thuật", "Nâng cao", 5400000, 54]],
    status: [["tinh_trang"], "Đã đóng phí", [["Bảo lưu", "bảo lưu"], ["Rút học", "rút học"]]], customer: [["ma_hoc_vien", "hoc_vien"], "học viên"],
    lacks: [["Giáo viên nào có nhiều lớp nhất?", "giáo viên của từng lớp"], ["Bao nhiêu học viên đạt điểm mục tiêu?", "điểm thi"], ["Học viên nghỉ bao nhiêu buổi?", "điểm danh"], ["Lương giáo viên chiếm bao nhiêu phần trăm học phí?", "lương giáo viên"]],
  },
  "phong-gym": {
    sales: ["ban_goi", "hop_dong"], key: [["so_hop_dong", "ma_hd"], "hợp đồng"], item: [["goi_tap", "goi"], "gói tập", "gói"], list: ["goi_tap", "bang_gia_goi"], group: [["loai_goi", "nhom_goi"], "loại gói"],
    cats: [[["phong_tap", "co_so"], "phòng tập", ["Lê Văn Lương", "Trần Duy Hưng", "Quang Trung", "Kha Vạn Cân"]], [["tu_van", "nhan_vien"], "nhân viên tư vấn", ["Hà", "Tuấn", "Vy", "Long"]]],
    goods: [["Gói 1 tháng", "Tập tự do", 500000, 30], ["Gói 6 tháng", "Tập tự do", 2500000, 32], ["Gói năm", "Tập tự do", 4200000, 34], ["Yoga nhóm", "Lớp nhóm", 900000, 45], ["Zumba", "Lớp nhóm", 700000, 44], ["PT 12 buổi", "Huấn luyện riêng", 4800000, 60], ["PT 24 buổi", "Huấn luyện riêng", 8600000, 62]],
    status: [["trang_thai"], "Hiệu lực", [["Tạm dừng", "tạm dừng"], ["Chấm dứt", "bị chấm dứt"]]], customer: [["ma_hoi_vien", "hoi_vien"], "hội viên"],
    lacks: [["Hội viên giảm được bao nhiêu cân?", "cân nặng hội viên"], ["Giờ nào phòng tập đông nhất?", "lượt ra vào theo giờ"], ["Máy chạy bộ nào hay hỏng nhất?", "tình trạng máy tập"], ["Hội viên nam hay nữ nhiều hơn?", "giới tính hội viên"]],
  },
  "giao-hang": {
    sales: ["van_don", "don_giao"], key: [["ma_van_don", "ma_vd"], "vận đơn"], item: [["dich_vu", "goi_cuoc"], "dịch vụ", "kiện"], list: ["bang_cuoc", "dich_vu"], group: [["pham_vi", "tuyen"], "phạm vi"], money: "tiền cước", qty: ["so_kien", "kien"],
    cats: [[["buu_cuc"], "bưu cục", ["Đống Đa", "Bình Thạnh", "Liên Chiểu", "Thủ Đức", "Ngã Bảy"]], [["phuong_tien"], "phương tiện", ["Xe máy", "Xe tải", "Máy bay"]]],
    goods: [["Hỏa tốc 2 giờ", "Nội thành", 65000, 70], ["Trong ngày", "Nội thành", 35000, 62], ["Tiết kiệm", "Liên tỉnh", 28000, 66], ["Nhanh", "Liên tỉnh", 48000, 68], ["Hàng nặng", "Liên tỉnh", 220000, 74], ["Quốc tế", "Nước ngoài", 780000, 78]],
    status: [["trang_thai", "ket_qua"], "Giao thành công", [["Hoàn về", "bị hoàn về"], ["Thất lạc", "bị thất lạc"]]], customer: [["ma_nguoi_gui", "nguoi_gui"], "người gửi"],
    lacks: [["Shipper nào giao nhanh nhất?", "shipper và giờ giao"], ["Tiền xăng tháng này hết bao nhiêu?", "tiền xăng"], ["Kiện nào nặng nhất?", "cân nặng từng kiện"], ["Khách chấm mấy sao cho dịch vụ hỏa tốc?", "đánh giá của khách"]],
  },
  "nong-san": {
    sales: ["thu_mua", "ban_si"], key: [["ma_lo", "so_lo"], "lô"], item: [["nong_san", "mat_hang"], "nông sản", "kg"], list: ["nong_san", "gia_nong_san"], group: [["nhom_hang"], "nhóm hàng"], qty: ["khoi_luong_kg", "so_kg"], many: 60,
    cats: [[["vung", "tinh"], "vùng", ["Lâm Đồng", "Bến Tre", "Sơn La", "Bắc Giang", "Tiền Giang"]], [["dau_moi", "cho"], "chợ đầu mối", ["Long Biên", "Bình Điền", "Hòa Cường"]]],
    goods: [["Sầu riêng", "Trái cây", 98000, 75], ["Vải thiều", "Trái cây", 42000, 70], ["Bưởi da xanh", "Trái cây", 55000, 72], ["Khoai lang", "Củ", 18000, 65], ["Cà rốt", "Củ", 15000, 64], ["Xà lách", "Rau", 24000, 60], ["Cải thảo", "Rau", 12000, 58], ["Hạt điều", "Hạt", 210000, 80]],
    status: [["tinh_trang"], "Đã giao", [["Trả về", "bị trả về"], ["Hỏng", "bị hỏng"]]], customer: [["ma_dai_ly", "dai_ly"], "đại lý"],
    lacks: [["Lô nào đạt chuẩn VietGAP?", "chứng nhận của từng lô"], ["Nông dân nào bán nhiều nhất?", "nông dân cung cấp"], ["Độ ẩm trung bình của hạt điều là bao nhiêu?", "độ ẩm"], ["Tiền thuê xe lạnh hết bao nhiêu?", "tiền thuê xe"]],
  },
  "rap-phim": {
    sales: ["ban_ve", "ve"], key: [["ma_giao_dich", "ma_gd"], "giao dịch"], item: [["phim", "ten_phim"], "phim", "vé"], list: ["phim", "lich_phim"], group: [["the_loai"], "thể loại"], qty: ["so_ve"],
    cats: [[["rap"], "rạp", ["Rạp Kim Đồng", "Rạp Ngọc Khánh", "Rạp Thống Nhất", "Rạp Sao Mai"]], [["loai_ghe", "ghe"], "loại ghế", ["Thường", "VIP", "Đôi"]]],
    goods: [["Đêm trên sông", "Tâm lý", 85000, 50], ["Người giữ rừng", "Tâm lý", 90000, 50], ["Biệt đội mèo", "Hoạt hình", 75000, 48], ["Rồng con", "Hoạt hình", 75000, 48], ["Ngôi nhà số 9", "Kinh dị", 95000, 52], ["Truy đuổi", "Hành động", 105000, 55], ["Vệt sáng cuối", "Hành động", 110000, 55]],
    status: [["trang_thai"], "Đã dùng", [["Đổi vé", "đổi vé"], ["Hoàn vé", "bị hoàn vé"]]], customer: [["ma_thanh_vien"], "khách"],
    lacks: [["Bắp nước bán được bao nhiêu tiền?", "doanh số bắp nước"], ["Suất chiếu nào kín ghế nhất?", "số ghế của từng suất"], ["Diễn viên nào kéo khách nhất?", "diễn viên của từng phim"], ["Khán giả bao nhiêu tuổi?", "tuổi khán giả"]],
  },
  "sua-xe": {
    sales: ["sua_chua", "phieu_sua"], key: [["so_phieu", "ma_phieu"], "phiếu sửa"], item: [["hang_muc", "cong_viec"], "hạng mục", "lần"], list: ["hang_muc", "bang_gia"], group: [["nhom_viec", "nhom"], "nhóm việc"],
    cats: [[["xuong", "gara"], "xưởng", ["Xưởng Mai Dịch", "Xưởng An Phú", "Xưởng Hòa Khánh"]], [["hang_xe"], "hãng xe", ["Honda", "Yamaha", "Suzuki", "Piaggio"]]],
    goods: [["Thay nhớt", "Bảo dưỡng", 150000, 65], ["Vệ sinh kim phun", "Bảo dưỡng", 280000, 40], ["Thay lốp trước", "Lốp", 420000, 75], ["Thay lốp sau", "Lốp", 480000, 75], ["Thay má phanh", "Phanh", 190000, 60], ["Thay bình điện", "Điện", 390000, 72], ["Sửa đèn", "Điện", 120000, 45]],
    status: [["tinh_trang"], "Đã trả xe", [["Đang sửa", "đang sửa"], ["Khách hủy", "bị khách hủy"]]], customer: [["bien_so", "ma_xe"], "xe"],
    lacks: [["Thợ nào tay nghề cao nhất?", "thợ và tay nghề"], ["Xe đã chạy trung bình bao nhiêu km?", "số km của xe"], ["Bao nhiêu xe còn bảo hành?", "thời hạn bảo hành"], ["Phụ tùng nào sắp hết?", "tồn kho phụ tùng"]],
  },
  // The two below are never trained on; they show during training whether the skill carries over.
  "salon-toc": {
    held: true, sales: ["lich_lam", "phieu_dv"], key: [["ma_phieu"], "phiếu"], item: [["dich_vu"], "dịch vụ", "lượt"], list: ["bang_gia"], group: [["nhom_dv"], "nhóm dịch vụ"],
    cats: [[["tho"], "thợ", ["Nam", "Oanh", "Khôi", "Diễm"]], [["chi_nhanh"], "chi nhánh", ["Kim Mã", "Lạc Long Quân", "Võ Thị Sáu"]]],
    goods: [["Cắt nam", "Cắt", 90000, 35], ["Cắt nữ", "Cắt", 150000, 36], ["Uốn lạnh", "Uốn", 550000, 42], ["Uốn setting", "Uốn", 850000, 44], ["Nhuộm phủ bạc", "Nhuộm", 480000, 48], ["Nhuộm thời trang", "Nhuộm", 950000, 50], ["Gội dưỡng", "Chăm sóc", 80000, 30]],
    status: [["trang_thai"], "Xong", [["Khách không đến", "khách không đến"], ["Đã hủy", "bị hủy"]]], customer: [["ma_khach"], "khách"],
    lacks: [["Khách hài lòng bao nhiêu phần trăm?", "đánh giá của khách"], ["Thuốc nhuộm tốn bao nhiêu tuýp?", "lượng thuốc nhuộm đã dùng"], ["Khách chờ trung bình bao lâu?", "thời gian chờ"], ["Lương của thợ Nam là bao nhiêu?", "lương của thợ"]],
  },
  "dien-may": {
    held: true, sales: ["don_dien_may"], key: [["ma_don"], "đơn"], item: [["san_pham"], "sản phẩm", "chiếc"], list: ["catalog"], group: [["dong_may"], "dòng máy"],
    cats: [[["sieu_thi"], "siêu thị", ["Phạm Hùng", "Cộng Hòa", "Hùng Vương"]], [["tra_gop"], "cách mua", ["Trả thẳng", "Trả góp 6 tháng", "Trả góp 12 tháng"]]],
    goods: [["Tivi 55 inch", "Tivi", 11900000, 82], ["Tivi 43 inch", "Tivi", 7400000, 81], ["Tủ lạnh 300 lít", "Tủ lạnh", 9200000, 80], ["Máy giặt 9kg", "Máy giặt", 6800000, 79], ["Máy sấy 8kg", "Máy giặt", 10500000, 83], ["Điều hòa 1 chiều", "Điều hòa", 7900000, 84], ["Điều hòa 2 chiều", "Điều hòa", 10900000, 85]],
    status: [["trang_thai"], "Đã lắp đặt", [["Đổi máy", "phải đổi máy"], ["Đã hủy", "bị hủy"]]], customer: [["ma_khach"], "khách"],
    lacks: [["Máy nào bị bảo hành nhiều nhất?", "lượt bảo hành"], ["Kho còn bao nhiêu tủ lạnh?", "tồn kho"], ["Kỹ thuật viên nào lắp nhiều nhất?", "kỹ thuật viên lắp đặt"], ["Khách ở quận nào mua nhiều nhất?", "địa chỉ khách"]],
  },
  // The two below belong to the third grading set and to nothing else: never trained on, never watched during training.
  "tiem-giat": {
    held: true, third: true, sales: ["phieu_giat", "nhan_do"], key: [["ma_phieu"], "phiếu"], item: [["loai_giat", "goi_giat"], "loại giặt", "suất"], list: ["bang_gia_giat"], group: [["nhom_do"], "nhóm đồ"],
    cats: [[["diem_nhan"], "điểm nhận", ["Ngọc Lâm", "Trần Phú", "Bàu Cát"]], [["cach_giao", "nhan_do_o"], "cách giao nhận", ["Tại tiệm", "Lấy tận nơi", "Tủ tự gửi"]]],
    goods: [["Giặt sấy theo ký", "Quần áo", 25000, 45], ["Giặt ủi sơ mi", "Quần áo", 20000, 48], ["Giặt hấp vest", "Đồ cao cấp", 120000, 40], ["Giặt khô áo dài", "Đồ cao cấp", 90000, 42], ["Giặt chăn bông", "Chăn ga", 80000, 50], ["Giặt rèm cửa", "Chăn ga", 150000, 52], ["Vệ sinh giày", "Giày túi", 60000, 35], ["Vệ sinh túi da", "Giày túi", 180000, 38]],
    status: [["trang_thai"], "Đã trả đồ", [["Giặt lại", "phải giặt lại"], ["Đã hủy", "bị hủy"]]], customer: [["ma_khach"], "khách"],
    lacks: [["Máy giặt nào hay hỏng nhất?", "tình trạng máy giặt"], ["Tiền điện nước hết bao nhiêu?", "tiền điện nước"], ["Đồ nào bị làm hỏng nhiều nhất?", "biên bản đồ hỏng"], ["Khách nhận đồ trễ hẹn bao nhiêu lần?", "ngày hẹn trả"]],
  },
  "thue-xe": {
    held: true, third: true, sales: ["hop_dong_thue", "phieu_thue"], key: [["so_phieu", "ma_thue"], "hợp đồng"], item: [["dong_xe", "xe"], "dòng xe", "ngày"], list: ["bang_gia_xe"], group: [["phan_khuc"], "phân khúc"], money: "tiền thuê", qty: ["so_ngay", "ngay_thue_so"],
    cats: [[["bai_xe", "tram"], "bãi xe", ["Nội Bài", "Đà Nẵng ga", "Liên Khương", "Cam Ranh"]], [["dat_qua"], "cách đặt", ["Ứng dụng riêng", "Điện thoại", "Công ty lữ hành"]]],
    goods: [["Wave Alpha", "Xe máy", 130000, 40], ["Air Blade", "Xe máy", 180000, 42], ["Vios số tự động", "Ô tô 5 chỗ", 850000, 55], ["City số sàn", "Ô tô 5 chỗ", 750000, 54], ["Innova", "Ô tô 7 chỗ", 1100000, 58], ["Xpander", "Ô tô 7 chỗ", 1000000, 57], ["Ford Ranger", "Bán tải", 1300000, 60]],
    status: [["trang_thai"], "Đã trả xe", [["Trả trễ", "bị trả trễ"], ["Đã hủy", "bị hủy"]]], customer: [["ma_khach"], "khách"],
    lacks: [["Xe nào đi được nhiều cây số nhất?", "số cây số của từng lượt"], ["Phạt nguội tháng này bao nhiêu tiền?", "tiền phạt"], ["Khách thuê chủ yếu bao nhiêu tuổi?", "tuổi khách"], ["Chi phí bảo dưỡng từng xe là bao nhiêu?", "chi phí bảo dưỡng"]],
  },
};
