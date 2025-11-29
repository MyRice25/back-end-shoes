const express = require("express");
const router = express.Router();
const db = require("../database");
const { checkAuth, isAdmin } = require("../middleware/auth");

// ================= GET ALL PROMOTIONS =================
router.get("/", async (req, res) => {
  const sql = `
    SELECT 
      ma_khuyen_mai,
      ten_km,
      ma_code,
      phan_tram_giam,
      ngay_bat_dau,
      ngay_ket_thuc,
      hinh_anh
    FROM khuyen_mai
    ORDER BY ngay_bat_dau DESC
  `;

  try {
    const [results] = await db.query(sql);

    if (!results || results.length === 0) {
      return res.status(404).json({
        status: 404,
        message: "Hiện tại không có khuyến mãi nào",
      });
    }

    return res.status(200).json({
      status: 200,
      message: "Lấy danh sách khuyến mãi thành công",
      data: results,
    });
  } catch (err) {
    return res.status(500).json({
      status: 500,
      message: "Lỗi server khi lấy danh sách khuyến mãi",
      error: err.message,
    });
  }
});

// ================= GET PROMOTION BY CODE =================
router.get("/:code", async (req, res) => {
  const { code } = req.params;
  if (!code) {
    return res
      .status(400)
      .json({ status: 400, message: "Thiếu mã khuyến mãi" });
  }

  const sql = `
    SELECT 
      ma_khuyen_mai,
      ten_km,
      ma_code,
      phan_tram_giam,
      DATE_FORMAT(ngay_bat_dau, '%Y-%m-%d') AS ngay_bat_dau,
      DATE_FORMAT(ngay_ket_thuc, '%Y-%m-%d') AS ngay_ket_thuc,
      hinh_anh
    FROM khuyen_mai
    WHERE ma_code = ?
      AND ngay_bat_dau <= CURDATE()
      AND ngay_ket_thuc >= CURDATE()
    LIMIT 1
  `;
  try {
    const [results] = await db.query(sql, [code]);

    if (!results || results.length === 0) {
      return res.status(404).json({
        status: 404,
        message: "Mã khuyến mãi không hợp lệ hoặc đã hết hạn",
      });
    }

    return res.status(200).json({
      status: 200,
      message: "Mã khuyến mãi hợp lệ",
      discount: results[0].phan_tram_giam,
      data: results[0],
    });
  } catch (err) {
    return res.status(500).json({
      status: 500,
      message: "Lỗi server khi kiểm tra mã khuyến mãi",
      error: err.message,
    });
  }
});

// ================= CREATE PROMOTION (ADMIN) =================
router.post("/", checkAuth(["admin"]), isAdmin, async (req, res) => {
  const {
    ten_km,
    ma_code,
    phan_tram_giam,
    ngay_bat_dau,
    ngay_ket_thuc,
    hinh_anh,
  } = req.body;

  // validate input
  if (
    !ten_km ||
    !ma_code ||
    phan_tram_giam == null ||
    !ngay_bat_dau ||
    !ngay_ket_thuc ||
    !hinh_anh
  ) {
    return res.status(400).json({
      status: 400,
      message:
        "Thiếu thông tin: ten_km, ma_code, phan_tram_giam, ngay_bat_dau, ngay_ket_thuc, hinh_anh là bắt buộc",
    });
  }
  if (
    !Number.isInteger(phan_tram_giam) ||
    phan_tram_giam < 0 ||
    phan_tram_giam > 100
  ) {
    return res.status(400).json({
      status: 400,
      message: "phan_tram_giam phải là số nguyên trong khoảng 0-100",
    });
  }

  try {
    // check duplicate ma_code
    const [rows] = await db.query(
      "SELECT ma_khuyen_mai FROM khuyen_mai WHERE ma_code = ? LIMIT 1",
      [ma_code]
    );
    if (rows.length > 0) {
      return res
        .status(400)
        .json({ status: 400, message: "Mã khuyến mãi đã tồn tại" });
    }

    const insertSql = `
      INSERT INTO khuyen_mai (ten_km, ma_code, phan_tram_giam, ngay_bat_dau, ngay_ket_thuc, hinh_anh)
      VALUES (?, ?, ?, ?, ?, ?)
    `;
    const [result] = await db.query(insertSql, [
      ten_km,
      ma_code,
      phan_tram_giam,
      ngay_bat_dau,
      ngay_ket_thuc,
      hinh_anh,
    ]);

    return res.status(201).json({
      status: 201,
      message: "Tạo khuyến mãi thành công",
      id: result.insertId,
    });
  } catch (err) {
    return res
      .status(500)
      .json({
        status: 500,
        message: "Lỗi server khi tạo khuyến mãi",
        error: err.message,
      });
  }
});

// ================= UPDATE PROMOTION (ADMIN) =================
router.put("/:id", checkAuth(["admin"]), isAdmin, async (req, res) => {
  const { id } = req.params;
  const {
    ten_km,
    ma_code,
    phan_tram_giam,
    ngay_bat_dau,
    ngay_ket_thuc,
    hinh_anh,
  } = req.body;

  if (!id) {
    return res.status(400).json({ status: 400, message: "Thiếu id" });
  }

  const fields = [];
  const params = [];

  if (ten_km != null) {
    fields.push("ten_km = ?");
    params.push(ten_km);
  }
  if (ma_code != null) {
    fields.push("ma_code = ?");
    params.push(ma_code);
  }
  if (hinh_anh != null) {
    fields.push("hinh_anh = ?");
    params.push(hinh_anh);
  }
  if (phan_tram_giam != null) {
    if (
      !Number.isInteger(phan_tram_giam) ||
      phan_tram_giam < 0 ||
      phan_tram_giam > 100
    ) {
      return res
        .status(400)
        .json({
          status: 400,
          message: "phan_tram_giam phải là số nguyên trong khoảng 0-100",
        });
    }
    fields.push("phan_tram_giam = ?");
    params.push(phan_tram_giam);
  }
  if (ngay_bat_dau != null) {
    fields.push("ngay_bat_dau = ?");
    params.push(ngay_bat_dau);
  }
  if (ngay_ket_thuc != null) {
    fields.push("ngay_ket_thuc = ?");
    params.push(ngay_ket_thuc);
  }

  if (fields.length === 0) {
    return res
      .status(400)
      .json({ status: 400, message: "Không có trường nào để cập nhật" });
  }

  try {
    if (ma_code != null) {
      const [rows] = await db.query(
        "SELECT ma_khuyen_mai FROM khuyen_mai WHERE ma_code = ? AND ma_khuyen_mai <> ? LIMIT 1",
        [ma_code, id]
      );
      if (rows.length > 0) {
        return res
          .status(400)
          .json({ status: 400, message: "Mã khuyến mãi đã tồn tại" });
      }
    }

    const sql = `UPDATE khuyen_mai SET ${fields.join(
      ", "
    )} WHERE ma_khuyen_mai = ?`;
    params.push(id);

    const [result] = await db.query(sql, params);

    if (result.affectedRows === 0) {
      return res
        .status(404)
        .json({ status: 404, message: "Không tìm thấy khuyến mãi" });
    }
    return res
      .status(200)
      .json({ status: 200, message: "Cập nhật khuyến mãi thành công" });
  } catch (err) {
    return res
      .status(500)
      .json({
        status: 500,
        message: "Lỗi server khi cập nhật khuyến mãi",
        error: err.message,
      });
  }
});

// ================= DELETE PROMOTION (ADMIN) =================
router.delete("/:id", checkAuth(["admin"]), isAdmin, async (req, res) => {
  const { id } = req.params;

  if (!id) {
    return res
      .status(400)
      .json({ status: 400, message: "Thiếu id khuyến mãi" });
  }

  try {
    const [result] = await db.query(
      "DELETE FROM khuyen_mai WHERE ma_khuyen_mai = ?",
      [id]
    );

    if (result.affectedRows === 0) {
      return res
        .status(404)
        .json({ status: 404, message: "Không tìm thấy khuyến mãi" });
    }
    return res
      .status(200)
      .json({ status: 200, message: "Xóa khuyến mãi thành công" });
  } catch (err) {
    return res
      .status(500)
      .json({
        status: 500,
        message: "Lỗi server khi xóa khuyến mãi",
        error: err.message,
      });
  }
});

module.exports = router;
