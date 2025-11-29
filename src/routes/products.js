const express = require("express");
const db = require("../database");
const { checkAuth } = require("../middleware/auth");
const router = express.Router();

// ================= GET ALL SHOES =================
router.get("/", async (req, res) => {
  try {
    let { page, limit } = req.query;
    page = parseInt(page) || 1;
    limit = parseInt(limit) || 50;
    const offset = (page - 1) * limit;

    if (page < 1 || limit < 1) {
      return res
        .status(400)
        .json({ status: 400, message: "Lỗi page và limit phải >= 1" });
    }

    const sql = `
      SELECT SQL_CALC_FOUND_ROWS *
      FROM giay
      ORDER BY ma_giay DESC
      LIMIT ? OFFSET ?
    `;
    const [results] = await db.query(sql, [limit, offset]);

    if (!results || results.length === 0) {
      return res
        .status(404)
        .json({ status: 404, message: "Không tìm thấy sản phẩm giày nào" });
    }

    const [totalRes] = await db.query("SELECT FOUND_ROWS() AS total");

    return res.status(200).json({
      status: 200,
      message: "Lấy dữ liệu giày thành công",
      data: results,
      total: totalRes[0].total,
    });
  } catch (err) {
    return res
      .status(500)
      .json({ status: 500, message: "Lỗi server", error: err.message });
  }
});

// ================= SEARCH SHOES =================
router.get("/search", async (req, res) => {
  try {
    let { q, brand_id, page, limit } = req.query;
    page = parseInt(page) || 1;
    limit = parseInt(limit) || 50;
    if (page < 1 || limit < 1) {
      return res
        .status(400)
        .json({ status: 400, message: "Page và limit phải >= 1" });
    }
    if (brand_id && isNaN(parseInt(brand_id))) {
      return res
        .status(400)
        .json({ status: 400, message: "brand_id phải là số" });
    }
    if (q) {
      q = q.toString().trim();
      if (q.replace(/%/g, "").trim() === "") {
        return res
          .status(400)
          .json({ status: 400, message: "Từ khóa tìm kiếm không hợp lệ" });
      }
    }

    const offset = (page - 1) * limit;
    const params = [];
    const whereParts = [];

    if (q) {
      const like = `%${q}%`;
      whereParts.push(
        "(g.ten_giay LIKE ? COLLATE utf8mb4_unicode_ci OR h.ten_hang_giay LIKE ? COLLATE utf8mb4_unicode_ci)"
      );
      params.push(like, like);
    }

    if (brand_id) {
      whereParts.push("g.ma_hang_giay = ?");
      params.push(parseInt(brand_id));
    }

    const whereClause =
      whereParts.length > 0 ? "WHERE " + whereParts.join(" AND ") : "";
    const orderClause = q
      ? "ORDER BY (g.ten_giay LIKE ?) DESC, g.ten_giay ASC"
      : "ORDER BY g.ten_giay ASC";

    const sql = `
      SELECT SQL_CALC_FOUND_ROWS g.*, h.ten_hang_giay AS brand_name
      FROM giay g
      LEFT JOIN hang_giay h ON g.ma_hang_giay = h.ma_hang_giay
      ${whereClause}
      ${orderClause}
      LIMIT ? OFFSET ?
    `;

    if (q) {
      params.push(`${q}%`);
    }
    params.push(limit, offset);

    const [results] = await db.query(sql, params);

    if (!q) {
      return res
        .status(400)
        .json({ status: 400, message: "Vui lòng nhập từ khóa tìm kiếm" });
    }
    if (!results || results.length === 0) {
      return res
        .status(404)
        .json({ status: 404, message: "Không tìm thấy sản phẩm giày nào" });
    }

    const [totalRes] = await db.query("SELECT FOUND_ROWS() AS total");

    return res.status(200).json({
      status: 200,
      message: "Tìm kiếm giày thành công",
      total: totalRes[0].total,
      data: results,
    });
  } catch (err) {
    return res
      .status(500)
      .json({ status: 500, message: "Lỗi server", error: err.message });
  }
});

// ================= GET SHOE BY ID =================
router.get("/:id", async (req, res) => {
  try {
    const sql = `
      SELECT g.*, h.ten_hang_giay AS brand_name, g.ma_hang_giay
      FROM giay g
      JOIN hang_giay h ON g.ma_hang_giay = h.ma_hang_giay
      WHERE g.ma_giay = ?;
    `;
    const [results] = await db.query(sql, [req.params.id]);

    if (results.length === 0) {
      return res
        .status(404)
        .json({ status: 404, message: "Không tìm thấy giày với ID này" });
    }

    return res
      .status(200)
      .json({ status: 200, message: "Thành công", data: results });
  } catch (err) {
    return res
      .status(500)
      .json({ status: 500, message: "Lỗi server", error: err.message });
  }
});

// ================= ADMIN ADD SHOE =================
router.post("/", checkAuth(["admin"]), async (req, res) => {
  try {
    const {
      ten_giay,
      gia,
      so_luong,
      ma_hang_giay,
      size_giay,
      chi_tiet_giay,
      mau_sac_giay,
      hinh_anh,
    } = req.body;

    if (!ten_giay || !gia || !ma_hang_giay || !hinh_anh) {
      return res.status(400).json({
        status: 400,
        message:
          "Bạn chưa điền đầy đủ thông tin cần thiết (tên, giá, mã hãng giày, hình ảnh)",
      });
    }

    const sql = `
      INSERT INTO giay 
      (ten_giay, gia, so_luong, ma_hang_giay, size_giay, so_luong_danh_gia, chi_tiet_giay, mau_sac_giay, hinh_anh)
      VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)
    `;
    const [result] = await db.query(sql, [
      ten_giay,
      gia,
      so_luong || 0,
      ma_hang_giay,
      JSON.stringify(size_giay || []),
      chi_tiet_giay || null,
      JSON.stringify(mau_sac_giay || []),
      JSON.stringify([hinh_anh]),
    ]);

    res
      .status(200)
      .json({
        status: 200,
        message: "Thêm giày thành công",
        id: result.insertId,
      });
  } catch (err) {
    return res
      .status(500)
      .json({ status: 500, message: "Lỗi server", error: err.message });
  }
});

// ================= ADMIN UPDATE SHOE =================
router.put("/:id", checkAuth(["admin"]), async (req, res) => {
  try {
    const {
      ten_giay,
      gia,
      so_luong,
      ma_hang_giay,
      size_giay,
      chi_tiet_giay,
      mau_sac_giay,
      hinh_anh,
    } = req.body;
    const { id } = req.params;

    if (!ten_giay || !gia || !ma_hang_giay || !hinh_anh) {
      return res.status(400).json({
        status: 400,
        message:
          "Bạn chưa điền đầy đủ thông tin cần thiết (tên, giá, mã hãng giày, hình ảnh)",
      });
    }

    const sql = `
      UPDATE giay 
      SET ten_giay=?, gia=?, so_luong=?, ma_hang_giay=?, size_giay=?, chi_tiet_giay=?, mau_sac_giay=?, hinh_anh=?
      WHERE ma_giay=?
    `;
    const [result] = await db.query(sql, [
      ten_giay,
      gia,
      so_luong || 0,
      ma_hang_giay,
      JSON.stringify(size_giay || []),
      chi_tiet_giay || null,
      JSON.stringify(mau_sac_giay || []),
      JSON.stringify([hinh_anh]),
      id,
    ]);

    if (result.affectedRows === 0) {
      return res
        .status(400)
        .json({ status: 400, message: "Không tìm thấy giày để cập nhật" });
    }

    res.status(200).json({ status: 200, message: "Cập nhật giày thành công" });
  } catch (err) {
    return res
      .status(500)
      .json({ status: 500, message: "Lỗi server", error: err.message });
  }
});

// ================= ADMIN DELETE SHOE =================
router.delete("/:id", checkAuth(["admin"]), async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || isNaN(id)) {
      return res
        .status(400)
        .json({ status: 400, message: "ID giày không hợp lệ hoặc không có" });
    }
    const sql = "DELETE FROM giay WHERE ma_giay = ?";
    const [result] = await db.query(sql, [id]);

    if (result.affectedRows === 0) {
      return res
        .status(400)
        .json({ status: 400, message: "Không tìm thấy giày với ID này" });
    }

    res.status(200).json({ status: 200, message: "Xóa giày thành công" });
  } catch (err) {
    return res
      .status(500)
      .json({ status: 500, message: "Lỗi server", error: err.message });
  }
});

module.exports = router;
