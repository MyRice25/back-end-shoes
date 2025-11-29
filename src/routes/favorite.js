const express = require("express");
const router = express.Router();
const db = require("../database");
const { checkAuth } = require("../middleware/auth");

// Lấy danh sách yêu thích theo user
router.get("/:ma_user", async (req, res) => {
  const { ma_user } = req.params;
  try {
    // Kiểm tra user có tồn tại không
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

    // Nếu user có tồn tại, thì lấy danh sách favorite
    const [rows] = await db.execute(
      `SELECT f.id, g.ten_giay,g.so_luong_danh_gia, g.gia, g.hinh_anh
       FROM favorite f 
       JOIN giay g ON f.ma_giay = g.ma_giay
       WHERE f.ma_user = ?`,
      [ma_user]
    );

    if (rows.length === 0) {
      return res.status(400).json({
        status: 400,
        message: "Hiện tại không có yêu thích nào",
      });
    }

    return res.status(200).json({
      status: 200,
      message: "Lấy danh sách yêu thích thành công",
      data: rows,
    });
  } catch (err) {
    console.error("Lỗi chi tiết SQL:", err); // log chi tiết
    res.status(500).json({
      status: 500,
      message: "Lỗi server",
      error: err.message,
    });
  }
});

// Thêm yêu thích
router.post("/", async (req, res) => {
  const { ma_user, ma_giay } = req.body;
  try {
    const [rows] = await db.execute(
      "INSERT INTO favorite (ma_user, ma_giay) VALUES (?, ?)",
      [ma_user, ma_giay]
    );
    res
      .status(201)
      .json({
        status: 201,
        message: "Đã thêm vào yêu thích",
        id: rows.insertId,
      });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") {
      return res
        .status(400)
        .json({ status: 400, message: "Đã tồn tại trong yêu thích" });
    }
    if (err.code === "ER_NO_REFERENCED_ROW_2") {
      return res
        .status(404)
        .json({ status: 404, message: "User hoặc giày không tồn tại" });
    }
    console.error(err);
    res.status(500).json({ status: 500, message: "Lỗi server", error: err });
  }
});

// Xóa yêu thích
router.delete("/:id", async (req, res) => {
  const { id } = req.params;
  try {
    const [rows] = await db.execute("DELETE FROM favorite WHERE id = ?", [id]);

    if (rows.affectedRows === 0) {
      return res.status(404).json({ status: 404, message: "Không tìm thấy id trong yêu thích" });
    }

    res.json({ status: 200, message: "Đã xóa khỏi yêu thích" });
  } catch (err) {
    res.status(500).json({ status: 500, message: "Lỗi server", error: err });
  }
});

module.exports = router;
