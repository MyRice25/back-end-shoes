const express = require("express");
const db = require("../database");

const router = express.Router();

// Lấy danh sách thông báo của user
router.get("/:ma_user", async (req, res) => {
  const { ma_user } = req.params;

  try {
    const [userRows] = await db.execute(
      "SELECT ma_user FROM `user` WHERE ma_user = ?",
      [ma_user]
    );

    if (userRows.length === 0) {
      return res.status(404).json({
        status: 404,
        message: "Người dùng không tồn tại hoặc chưa đăng ký",
      });
    }

    const [rows] = await db.execute(
      `SELECT 
        ma_thong_bao,
        ma_user,
        ma_don_hang,
        tieu_de,
        noi_dung,
        loai_thong_bao,
        created_at,
        updated_at
      FROM thong_bao
      WHERE ma_user = ?
      ORDER BY created_at DESC`,
      [ma_user]
    );


    if (rows.length === 0) {
      return res.status(404).json({
        status: 404,
        message: "Không có thông báo nào",
        data: [],
      });
    }

    return res.status(200).json({
      status: 200,
      message: "Lấy danh sách thông báo thành công",
      data: rows,
    });
  } catch (err) {
    console.error("Lỗi chi tiết SQL:", err);
    res.status(500).json({
      status: 500,
      message: "Lỗi server",
      error: err.message,
    });
  }
});

module.exports = router;
