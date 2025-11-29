const express = require("express");
const db = require("../database");
const { checkAuth, isAdmin } = require("../middleware/auth");

const router = express.Router();

// lấy tất cả các hãng giày (cho admin và user)
router.get("/", async (req, res) => {
  try {
    const [results] = await db.query("SELECT * FROM hang_giay");
    if (results.length === 0) {
      return res.status(400).json({
        status: 400,
        message: "Không có thương hiệu nào",
      });
    }
    return res.status(200).json({
      status: 200,
      message: "Lấy danh sách thương hiệu thành công",
      data: results,
    });
  } catch (err) {
    return res.status(500).json({
      status: 500,
      message: "Lỗi server",
      error: err.message,
    });
  }
});

router.get("/:id", async (req, res) => {
  const brandId = req.params.id;
  const limit = parseInt(req.query.limit) || 10; // số lượng giày mỗi trang (default 10)
  const page = parseInt(req.query.page) || 1; // số trang (default 1)
  const offset = (page - 1) * limit;

  try {
    // Lấy thông tin hãng giày
    const [brand] = await db.query(
      "SELECT * FROM hang_giay WHERE ma_hang_giay = ?",
      [brandId]
    );

    if (brand.length === 0) {
      return res.status(404).json({
        status: 404,
        message: "Không tìm thấy hãng giày",
      });
    }

    // Lấy tổng số giày của hãng để tính tổng trang
    const [countResult] = await db.query(
      "SELECT COUNT(*) AS total FROM giay WHERE ma_hang_giay = ?",
      [brandId]
    );
    const total = countResult[0].total;
    const totalPages = Math.ceil(total / limit);

    // Lấy danh sách giày phân trang
    const [shoes] = await db.query(
      "SELECT * FROM giay WHERE ma_hang_giay = ? LIMIT ? OFFSET ?",
      [brandId, limit, offset]
    );

    return res.status(200).json({
      status: 200,
      message: "Lấy hãng giày và danh sách giày thành công",
      data: {
        hang_giay: brand[0],
        danh_sach_giay: shoes,
        pagination: {
          total,
          page,
          limit,
          totalPages,
        },
      },
    });
  } catch (err) {
    return res.status(500).json({
      status: 500,
      message: "Lỗi server",
      error: err.message,
    });
  }
});

// Admin: Thêm hãng giày
router.post("/", checkAuth(["admin"]), isAdmin, async (req, res) => {
  const { ten_hang_giay, hinh_anh } = req.body;

  if (!ten_hang_giay) {
    return res.status(400).json({
      status: 400,
      message: "Thiếu tên hãng giày",
    });
  }

  try {
    const [result] = await db.query(
      "INSERT INTO hang_giay (ten_hang_giay, hinh_anh) VALUES (?, ?)",
      [ten_hang_giay, hinh_anh || null]
    );

    return res.status(201).json({
      status: 201,
      message: "Thêm hãng giày thành công",
      data: {
        ma_hang_giay: result.insertId,
        ten_hang_giay,
        hinh_anh: hinh_anh || null,
      },
    });
  } catch (err) {
    return res.status(500).json({
      status: 500,
      message: "Lỗi server khi thêm hãng giày",
      error: err.message,
    });
  }
});

// Admin: Sửa hãng giày theo id
router.put("/:id", checkAuth(["admin"]), isAdmin, async (req, res) => {
  const { ten_hang_giay, hinh_anh } = req.body;

  if (!ten_hang_giay || !hinh_anh) {
    return res.status(400).json({
      status: 400,
      message: "Vui lòng nhập đầy đủ thông tin hãng giày",
    });
  }

  try {
    const [result] = await db.query(
      "UPDATE hang_giay SET ten_hang_giay=?, hinh_anh=? WHERE ma_hang_giay=?",
      [ten_hang_giay, hinh_anh, req.params.id]
    );

    if (result.affectedRows === 0) {
      return res.status(400).json({
        status: 400,
        message: "Không tìm thấy hãng giày để cập nhật",
      });
    }

    return res.status(200).json({
      status: 200,
      message: `Đã cập nhật lại hãng giày ${ten_hang_giay} thành công`,
    });
  } catch (err) {
    return res.status(500).json({
      status: 500,
      message: "Lỗi server khi cập nhật hãng giày",
      error: err.message,
    });
  }
});

// Admin: Xóa brand
router.delete("/:id", checkAuth(["admin"]), isAdmin, async (req, res) => {
  const brandId = req.params.id;

  if (!brandId) {
    return res.status(400).json({
      status: 400,
      message: "Không tìm thấy hãng giày của bạn",
    });
  }

  try {
    const [result] = await db.query(
      "DELETE FROM hang_giay WHERE ma_hang_giay=?",
      [brandId]
    );

    if (result.affectedRows === 0) {
      return res.status(400).json({
        status: 400,
        message: "Không tìm thấy hãng giày với ID này",
      });
    }

    return res.status(200).json({
      status: 200,
      message: "Đã xóa hãng giày thành công",
    });
  } catch (err) {
    return res.status(500).json({
      status: 500,
      message: "Lỗi server",
      error: err.message,
    });
  }
});

module.exports = router;
