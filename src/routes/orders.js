const express = require("express");
const db = require("../database");
const { checkAuth } = require("../middleware/auth");
const router = express.Router();

// Hàm sinh mã đơn ngẫu nhiên
function generateOrderCode(length = 10) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let code = "";
  for (let i = 0; i < length; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

// ================= USER ĐẶT ĐƠN =================
router.post("/", checkAuth(["user"]), async (req, res) => {
  try {
    const {
      items,
      dia_chi_giao_hang,
      so_dien_thoai_nhan,
      ten_nguoi_nhan,
      phuong_thuc_thanh_toan = "Tiền mặt",
      ghi_chu = "",
      phan_tram_giam = 0,
      tong_tien = null,
    } = req.body;
    const user_id = req.user.id;

    if (
      !items ||
      !Array.isArray(items) ||
      items.length === 0 ||
      !dia_chi_giao_hang ||
      !so_dien_thoai_nhan ||
      !ten_nguoi_nhan
    ) {
      return res.status(400).json({
        status: 400,
        message: "Thiếu thông tin cần thiết để đặt hàng",
      });
    }
    // tổng tiền hàng gốc chưa mã giảm
    let total_price = 0;
    for (const item of items) {
      const [results] = await db.query(
        "SELECT gia FROM giay WHERE ma_giay = ?",
        [item.shoe_id]
      );
      const result = results[0];

      if (!result) {
        return res.status(404).json({
          status: 404,
          message: `Giày mã ${item.shoe_id} không tồn tại`,
        });
      }

      item.price = result.gia;
      total_price += item.price * item.quantity;
    }
    // == tính giá giảm, ship, VAT
    const giamGia = total_price * (phan_tram_giam / 100);
    const shipping = 20000;
    const VAT = total_price * 0.001;

    // == tổng tiền thực tế
    const tongTienThuc = Math.round(total_price - giamGia + shipping + VAT);

    // == sau khi có đơn đặt hàng
    const orderCode = generateOrderCode(10);

    const trang_thai_don_hang = "Chờ xử lý";

    let trang_thai_thanh_toan = "Chưa thanh toán";
    if (
      ["Chuyển khoản", "Ví điện tử", "Thẻ tín dụng"].includes(
        phuong_thuc_thanh_toan
      )
    ) {
      trang_thai_thanh_toan = "Đã thanh toán";
    }

    // Insert vào don_hang
    const sqlOrder = `
      INSERT INTO don_hang 
      (ma_don_hang, ma_user, ngay_dat, tong_tien, phan_tram_giam, trang_thai_don_hang, trang_thai_thanh_toan, 
       dia_chi_giao_hang, so_dien_thoai_nhan, ten_nguoi_nhan, phuong_thuc_thanh_toan, ghi_chu, created_at, updated_at) 
      VALUES (?, ?, NOW(), ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
    `;
    await db.query(sqlOrder, [
      orderCode,
      user_id,
      tongTienThuc,
      phan_tram_giam,
      trang_thai_don_hang,
      trang_thai_thanh_toan,
      dia_chi_giao_hang,
      so_dien_thoai_nhan,
      ten_nguoi_nhan,
      phuong_thuc_thanh_toan,
      ghi_chu,
    ]);

    // Insert chi tiết đơn hàng
    for (const item of items) {
      await db.query(
        "INSERT INTO chi_tiet_don_hang (ma_don_hang, ma_giay, so_luong, gia) VALUES (?, ?, ?, ?)",
        [orderCode, item.shoe_id, item.quantity, item.price]
      );
    }

    res.status(201).json({
      status: 201,
      message: "Đặt hàng thành công",
      ma_don_hang: orderCode,
      tong_tien: tongTienThuc,
      phan_tram_giam,
      chi_tiet: items.map((i) => ({
        ma_giay: i.shoe_id,
        so_luong: i.quantity,
        gia: i.price,
      })),
    });
  } catch (err) {
    console.error(err);
    res
      .status(500)
      .json({ status: 500, message: "Lỗi server khi xử lý đơn hàng" });
  }
});

// ================= USER GET ĐƠN HÀNG =================
router.get("/my-orders", checkAuth(["user"]), async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(400).json({
        status: 400,
        message: "Thiếu thông tin người dùng. Vui lòng đăng nhập lại.",
      });
    }

    const [orders] = await db.query(
      `SELECT 
        ma_don_hang,
        ngay_dat,
        ngay_giao_hang,
        tong_tien,
        trang_thai_don_hang,
        trang_thai_thanh_toan,
        dia_chi_giao_hang,
        so_dien_thoai_nhan,
        ten_nguoi_nhan,
        phuong_thuc_thanh_toan,
        ghi_chu,
        phan_tram_giam,
        CASE 
          WHEN trang_thai_don_hang IN ('Hoàn thành', 'Đã hủy') THEN ngay_giao_hang
          ELSE DATE_ADD(ngay_dat, INTERVAL 3 DAY)
        END AS ngay_nhan_du_kien
      FROM don_hang
      WHERE ma_user = ?
      ORDER BY ngay_dat DESC`,
      [userId]
    );

    if (orders.length === 0) {
      return res.status(404).json({
        status: 404,
        message: "Bạn chưa có đơn hàng nào.",
        data: [],
      });
    }

    const orderIds = orders.map((o) => o.ma_don_hang);
    const [details] = await db.query(
      `SELECT 
        ctdh.ma_don_hang,
        ctdh.ma_giay,
        g.ten_giay,
        g.hinh_anh,
        ctdh.so_luong,
        ctdh.gia
      FROM chi_tiet_don_hang ctdh
      JOIN giay g ON ctdh.ma_giay = g.ma_giay
      WHERE ctdh.ma_don_hang IN (?)
      ORDER BY ctdh.ma_don_hang`,
      [orderIds]
    );

    const [notifications] = await db.query(
      `SELECT 
        ma_don_hang, 
        ma_thong_bao, 
        tieu_de, 
        noi_dung, 
        loai_thong_bao, 
        created_at AS ngay_thong_bao
      FROM thong_bao
      WHERE ma_user = ?
      ORDER BY created_at DESC`,
      [userId]
    );

    const ordersMap = new Map();
    orders.forEach((order) => {
      ordersMap.set(order.ma_don_hang, {
        ...order,
        chi_tiet: [],
        thong_bao: [],
      });
    });

    details.forEach((d) => {
      const order = ordersMap.get(d.ma_don_hang);
      if (order) order.chi_tiet.push(d);
    });

    notifications.forEach((tb) => {
      const order = ordersMap.get(tb.ma_don_hang);
      if (order) order.thong_bao.push(tb);
    });

    // tính toán giá
    const VAT = 0.001;
    const shipping = 20000;

    const result = Array.from(ordersMap.values()).map((order) => {
      let subtotal = 0;
      order.chi_tiet.forEach((i) => {
        subtotal += Number(i.gia) * Number(i.so_luong);
      });

      const discountPercent = order.phan_tram_giam || 0;
      const discount = subtotal * (discountPercent / 100);
      const vat = subtotal * VAT;
      const total_final = subtotal - discount + vat + shipping;

      return {
        ...order,
        subtotal,
        discount_percent: discountPercent,
        discount,
        vat,
        shipping_fee: shipping,
        total_final,
      };
    });

    return res.status(200).json({
      status: 200,
      message: "Lấy danh sách đơn hàng thành công.",
      data: result,
    });
  } catch (error) {
    console.error("Lỗi khi lấy đơn hàng:", error);
    return res.status(500).json({
      status: 500,
      message: "Lỗi máy chủ. Không thể lấy danh sách đơn hàng.",
      error: error.message,
    });
  }
});

// ================= ADMIN GET ALL =================
router.get("/", checkAuth(["admin"]), async (req, res) => {
  const sql = `
    SELECT 
      dh.ma_don_hang,
      dh.ngay_dat,
      dh.ngay_giao_hang,
      CASE 
        WHEN dh.trang_thai_don_hang IN ('Hoàn thành','Đã hủy') 
        THEN dh.ngay_giao_hang 
        ELSE DATE_ADD(dh.ngay_dat, INTERVAL 3 DAY) 
      END AS ngay_nhan_du_kien,
      dh.tong_tien,
      dh.trang_thai_don_hang,
      dh.trang_thai_thanh_toan,
      dh.dia_chi_giao_hang,
      dh.so_dien_thoai_nhan,
      dh.ten_nguoi_nhan,
      dh.phuong_thuc_thanh_toan,
      dh.ghi_chu,
      u.ho_ten AS ho_ten,
      ctdh.ma_giay,
      g.ten_giay,
      ctdh.so_luong,
      ctdh.gia
    FROM don_hang dh
    JOIN user u ON dh.ma_user = u.ma_user
    JOIN chi_tiet_don_hang ctdh ON dh.ma_don_hang = ctdh.ma_don_hang
    JOIN giay g ON ctdh.ma_giay = g.ma_giay
    ORDER BY dh.ngay_dat DESC
  `;

  try {
    const [results] = await db.query(sql);

    if (results.length === 0) {
      return res.status(200).json({ message: "Chưa có đơn hàng nào" });
    }

    const orders = {};
    results.forEach((row) => {
      if (!orders[row.ma_don_hang]) {
        orders[row.ma_don_hang] = {
          ma_don_hang: row.ma_don_hang,
          ngay_dat: row.ngay_dat,
          ngay_giao_hang: row.ngay_giao_hang,
          ngay_nhan_du_kien: row.ngay_nhan_du_kien,
          tong_tien: row.tong_tien,
          trang_thai_don_hang: row.trang_thai_don_hang,
          trang_thai_thanh_toan: row.trang_thai_thanh_toan,
          dia_chi_giao_hang: row.dia_chi_giao_hang,
          so_dien_thoai_nhan: row.so_dien_thoai_nhan,
          ten_nguoi_nhan: row.ten_nguoi_nhan,
          phuong_thuc_thanh_toan: row.phuong_thuc_thanh_toan,
          ghi_chu: row.ghi_chu,
          ho_ten: row.ho_ten,
          chi_tiet: [],
        };
      }
      orders[row.ma_don_hang].chi_tiet.push({
        ma_giay: row.ma_giay,
        ten_giay: row.ten_giay,
        so_luong: row.so_luong,
        gia: row.gia,
      });
    });

    res.status(200).json(Object.values(orders));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ================= ADMIN UPDATE STATUS =================
router.put("/:id", checkAuth(["admin"]), async (req, res) => {
  const { trang_thai_don_hang } = req.body;

  const allowed = [
    "Chờ xử lý",
    "Đang xử lý",
    "Đang giao",
    "Hoàn thành",
    "Đã hủy",
    "Giao hàng thất bại",
  ];

  if (!allowed.includes(trang_thai_don_hang)) {
    return res
      .status(400)
      .json({ message: "Không được phép thay đổi trạng thái này" });
  }

  const statusToNotif = {
    "Chờ xử lý": "Đơn hàng đã xác nhận",
    "Đang xử lý": "Đơn hàng đã xác nhận",
    "Đang giao": "Đơn hàng đang giao tới",
    "Hoàn thành": "Đã nhận hàng thành công",
    "Đã hủy": "Đơn hàng bị hủy",
    "Giao hàng thất bại": "Giao hàng thất bại",
  };

  const loaiThongBao = statusToNotif[trang_thai_don_hang] || "Hệ thống";

  const sql = `
    UPDATE don_hang 
    SET 
      trang_thai_don_hang = ?, 
      trang_thai_thanh_toan = CASE 
        WHEN ? = 'Hoàn thành' THEN 'Đã thanh toán'
        ELSE trang_thai_thanh_toan
      END,
      ngay_giao_hang = CASE 
        WHEN ? IN ('Hoàn thành', 'Đã hủy') THEN NOW()
        ELSE ngay_giao_hang
      END
    WHERE ma_don_hang = ?
  `;

  try {
    const [result] = await db.query(sql, [
      trang_thai_don_hang,
      trang_thai_don_hang,
      trang_thai_don_hang,
      req.params.id,
    ]);

    if (result.affectedRows === 0) {
      return res
        .status(400)
        .json({ status: 400, message: "Không tìm thấy đơn hàng" });
    }

    const [rows] = await db.query(
      "SELECT ma_user, ngay_giao_hang FROM don_hang WHERE ma_don_hang = ?",
      [req.params.id]
    );
    if (rows.length === 0) {
      return res
        .status(404)
        .json({ status: 404, message: "Không tìm thấy user cho đơn hàng" });
    }

    const userId = rows[0].ma_user;
    const ngayGiaoHang = rows[0].ngay_giao_hang;

    const sqlNotif = `
      INSERT INTO thong_bao (ma_user, ma_don_hang, tieu_de, noi_dung, loai_thong_bao)
      VALUES (?, ?, 'Cập nhật đơn hàng', ?, ?)
    `;
    const noiDung = `Đơn hàng ${req.params.id} của bạn hiện tại: ${trang_thai_don_hang}`;

    await db.query(sqlNotif, [userId, req.params.id, noiDung, loaiThongBao]);

    res.json({
      status: 200,
      message:
        "Cập nhật trạng thái đơn hàng thành công và gửi thông báo cho user",
      trang_thai_don_hang,
      ngay_giao_hang: ngayGiaoHang,
    });
  } catch (err) {
    return res.status(500).json({ status: 500, message: err.message });
  }
});

module.exports = router;
