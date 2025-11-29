const express = require("express");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const nodemailer = require("nodemailer");
const { checkAuth, isAdmin } = require("../middleware/auth");
const db = require("../database");
const dotenv = require("dotenv");
dotenv.config();

const router = express.Router();

// Đăng ký
router.post("/dangki", async (req, res) => {
  const { ho_ten, email, mat_khau, role, so_dien_thoai, ngay_sinh, dia_chi } =
    req.body;

  if (!ho_ten || !email || !mat_khau) {
    return res
      .status(400)
      .json({ status: 400, message: "Vui lòng nhập đầy đủ thông tin" });
  }

  try {
    const hashedPassword = bcrypt.hashSync(mat_khau, 10);
    const refreshToken = jwt.sign({ email }, process.env.JWT_SECRET, {
      expiresIn: "7d",
    });

    const sql = `
      INSERT INTO user 
      (ho_ten, email, mat_khau, role, so_dien_thoai, ngay_sinh, dia_chi, refreshToken) 
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const [result] = await db.query(sql, [
      ho_ten,
      email,
      hashedPassword,
      role || "user",
      so_dien_thoai || null,
      ngay_sinh || null,
      dia_chi || null,
      refreshToken,
    ]);

    res.status(201).json({
      status: 201,
      message: "Đăng ký thành công",
      userId: result.insertId,
      role: role || "user",
      refreshToken,
    });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") {
      return res.status(400).json({ status: 400, message: "Email đã tồn tại" });
    }
    return res.status(500).json({ status: 500, message: err.message });
  }
});

// Đăng nhập
router.post("/dangnhap", async (req, res) => {
  const { email, mat_khau } = req.body;
  try {
    const [results] = await db.query("SELECT * FROM user WHERE email = ?", [email]);

    if (results.length === 0) {
      return res.status(400).json({
        status: 400,
        message: "Thông tin xác thực không hợp lệ",
      });
    }
    const user = results[0];
    const isMatch = bcrypt.compareSync(mat_khau, user.mat_khau);
    if (!isMatch) {
      return res.status(400).json({
        status: 400,
        message: "Thông tin xác thực không hợp lệ",
      });
    }
    // Tạo token JWT
    const token = jwt.sign(
      { id: user.ma_user, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: "30d" }
    );
    res.status(200).json({
      status: 200,
      message: "Đăng nhập thành công",
      token,
      user: {
        id: user.ma_user,
        ho_ten: user.ho_ten,
        email: user.email,
        so_dien_thoai: user.so_dien_thoai,
        ngay_sinh: user.ngay_sinh,
        dia_chi: user.dia_chi,
        role: user.role,
      },
    });
  } catch (err) {
    console.error("Lỗi đăng nhập:", err);
    return res.status(500).json({
      status: 500,
      message: "Lỗi server: " + err.message,
    });
  }
});

// Lấy tất cả user - chỉ admin mới được phép
router.get("/", checkAuth(["admin"]), async (req, res) => {
  try {
    const [users] = await db.query(`
      SELECT 
        ma_user AS id,
        ho_ten,
        email,
        so_dien_thoai,
        ngay_sinh,
        dia_chi,
        role
      FROM user
      ORDER BY ma_user DESC
    `);

    res.status(200).json({
      status: 200,
      message: "Lấy danh sách user thành công",
      data: users,
    });
  } catch (err) {
    console.error("Lỗi khi lấy danh sách user:", err);
    res.status(500).json({
      status: 500,
      message: "Lỗi server: " + err.message,
    });
  }
});

// DELETE user by ID - only admin
router.delete("/:id", checkAuth(["admin"]), async (req, res) => {
  const userId = req.params.id;

  try {
    const [results] = await db.query("SELECT * FROM user WHERE ma_user = ?", [
      userId,
    ]);
    if (results.length === 0) {
      return res
        .status(404)
        .json({ status: 404, message: "Không tìm thấy user" });
    }

    await db.query("DELETE FROM user WHERE ma_user = ?", [userId]);
    res
      .status(200)
      .json({ status: 200, message: "Đã xóa user thành công", userId });
  } catch (err) {
    return res.status(500).json({ status: 500, message: err.message });
  }
});

// Refresh token
router.post("/refresh", async (req, res) => {
  const { refreshToken } = req.body;
  if (!refreshToken) {
    return res
      .status(401)
      .json({ status: 401, message: "Thiếu refresh token" });
  }

  try {
    const [results] = await db.query(
      "SELECT * FROM user WHERE refreshToken = ?",
      [refreshToken]
    );
    if (results.length === 0) {
      return res
        .status(403)
        .json({ status: 403, message: "Refresh token không hợp lệ" });
    }

    jwt.verify(refreshToken, process.env.JWT_SECRET, async (err, user) => {
      if (err)
        return res
          .status(403)
          .json({ status: 403, message: "Refresh token hết hạn" });

      const newAccessToken = jwt.sign(
        { email: user.email, role: results[0].role },
        process.env.JWT_SECRET,
        { expiresIn: "15m" }
      );

      const newRefreshToken = jwt.sign(
        { email: user.email },
        process.env.JWT_SECRET,
        {
          expiresIn: "30d",
        }
      );

      await db.query("UPDATE user SET refreshToken = ? WHERE ma_user = ?", [
        newRefreshToken,
        results[0].ma_user,
      ]);

      res.json({ accessToken: newAccessToken, refreshToken: newRefreshToken });
    });
  } catch (err) {
    return res.status(500).json({ status: 500, message: err.message });
  }
});

// Gửi OTP qua Gmail
async function sendOTP(email, otp) {
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
  });

  await transporter.sendMail({
    from: `"Support Shoes App" <${process.env.EMAIL_USER}>`,
    to: email,
    subject: "🔐 Mã OTP xác thực - Shoes App",
    text: `Mã OTP của bạn là: ${otp}. Có hiệu lực trong 2 phút.`,
    html: `<h2>🔑 Xác thực tài khoản</h2><p>Mã OTP: <b>${otp}</b></p><p>Có hiệu lực trong 2 phút.</p>`,
  });
}

// Quên mật khẩu: tạo OTP
router.post("/forgot-password", async (req, res) => {
  const { email } = req.body;
  if (!email)
    return res
      .status(400)
      .json({ status: 400, message: "Bạn chưa nhập email." });

  try {
    const [results] = await db.query("SELECT * FROM user WHERE email = ?", [
      email,
    ]);
    if (results.length === 0) {
      return res
        .status(404)
        .json({ status: 404, message: "Email không tồn tại" });
    }

    const otp = Math.floor(1000 + Math.random() * 9000);
    const expired = new Date(Date.now() + 2 * 60000);

    await db.query("UPDATE user SET otp = ?, otp_expired = ? WHERE email = ?", [
      otp,
      expired,
      email,
    ]);

    await sendOTP(email, otp);
    res
      .status(200)
      .json({
        status: 200,
        message: "OTP đã được gửi, vui lòng kiểm tra hộp thư.",
      });
  } catch (err) {
    res.status(500).json({ status: 500, message: err.message });
  }
});

// Xác minh OTP
router.post("/verify-otp", async (req, res) => {
  const { email, otp } = req.body;
  if (!email || !otp) {
    return res
      .status(400)
      .json({ status: 400, message: "Thiếu email hoặc OTP" });
  }

  try {
    const [results] = await db.query(
      "SELECT otp, otp_expired FROM user WHERE email = ?",
      [email]
    );
    if (results.length === 0) {
      return res
        .status(404)
        .json({ status: 404, message: "Email không tồn tại" });
    }

    const user = results[0];
    if (!user.otp || user.otp != otp) {
      return res.status(400).json({ status: 400, message: "OTP không hợp lệ" });
    }
    if (new Date() > user.otp_expired) {
      return res.status(400).json({ status: 400, message: "OTP đã hết hạn" });
    }

    const resetToken = jwt.sign(
      { email, purpose: "reset" },
      process.env.JWT_SECRET,
      {
        expiresIn: "5m",
      }
    );

    res.status(200).json({ status: 200, message: "OTP hợp lệ", resetToken });
  } catch (err) {
    return res.status(500).json({ status: 500, message: err.message });
  }
});

// Đặt lại mật khẩu
router.post("/reset-password", async (req, res) => {
  const { resetToken, newPassword } = req.body;
  if (!resetToken || !newPassword) {
    return res
      .status(400)
      .json({ status: 400, message: "Thiếu token hoặc mật khẩu mới" });
  }

  try {
    const decoded = jwt.verify(resetToken, process.env.JWT_SECRET);
    if (decoded.purpose !== "reset") {
      return res
        .status(401)
        .json({ status: 401, message: "Token không hợp lệ" });
    }

    const email = decoded.email;
    const hashedPassword = bcrypt.hashSync(newPassword, 10);

    await db.query(
      "UPDATE user SET mat_khau = ?, otp = NULL, otp_expired = NULL WHERE email = ?",
      [hashedPassword, email]
    );

    await db.query("UPDATE user SET refreshToken = NULL WHERE email = ?", [
      email,
    ]);

    res
      .status(200)
      .json({ status: 200, message: "Đặt lại mật khẩu thành công" });
  } catch (e) {
    return res
      .status(401)
      .json({ status: 401, message: "Token không hợp lệ hoặc đã hết hạn" });
  }
});

// ==================== ĐỔI MẬT KHẨU (user đã đăng nhập) ====================
router.put("/change-password", checkAuth(["user", "admin"]), async (req, res) => {
  const { oldPassword, newPassword } = req.body;
  const userId = req.user.id;

  if (!oldPassword || !newPassword) {
    return res.status(400).json({
      status: 400,
      message: "Thiếu mật khẩu cũ hoặc mật khẩu mới",
    });
  }

  try {
    const [rows] = await db.query("SELECT mat_khau FROM user WHERE ma_user = ?", [userId]);
    if (rows.length === 0) {
      return res.status(404).json({ status: 404, message: "Không tìm thấy người dùng" });
    }

    const bcrypt = require("bcrypt");
    const isMatch = await bcrypt.compare(oldPassword, rows[0].mat_khau);
    if (!isMatch) {
      return res.status(400).json({ status: 400, message: "Mật khẩu cũ không chính xác" });
    }

    const hashed = await bcrypt.hash(newPassword, 10);
    await db.query("UPDATE user SET mat_khau = ? WHERE ma_user = ?", [hashed, userId]);

    res.status(200).json({ status: 200, message: "Đổi mật khẩu thành công" });
  } catch (err) {
    console.error("Lỗi đổi mật khẩu:", err);
    res.status(500).json({ status: 500, message: "Lỗi server: " + err.message });
  }
});


// ==================== CẬP NHẬT THÔNG TIN USER ====================
// user tự cập nhật thông tin của mình hoặc admin cập nhật cho user khác
router.put("/:id", checkAuth(["admin", "user"]), async (req, res) => {
  const { id } = req.params;
  const { ho_ten, so_dien_thoai, ngay_sinh, dia_chi } = req.body;

  try {
    const userRole = req.user.role;
    const userIdFromToken = req.user.id;
    // Nếu không phải admin thì chỉ được cập nhật thông tin của chính mình
    if (userRole !== "admin" && userIdFromToken !== parseInt(id)) {
      return res.status(403).json({
        status: 403,
        message: "Bạn không có quyền cập nhật thông tin người khác",
      });
    }
    // Kiểm tra user có tồn tại không
    const [existingUser] = await db.query(
      "SELECT * FROM user WHERE ma_user = ?",
      [id]
    );
    if (existingUser.length === 0) {
      return res.status(404).json({
        status: 404,
        message: "Không tìm thấy người dùng",
      });
    }
    // Cập nhật thông tin (không cho phép đổi email)
    const sql = `
      UPDATE user SET 
        ho_ten = COALESCE(?, ho_ten),
        so_dien_thoai = COALESCE(?, so_dien_thoai),
        ngay_sinh = COALESCE(?, ngay_sinh),
        dia_chi = COALESCE(?, dia_chi)
      WHERE ma_user = ?
    `;
    await db.query(sql, [ho_ten, so_dien_thoai, ngay_sinh, dia_chi, id]);
    const [updatedUser] = await db.query(
      `SELECT ma_user AS id, ho_ten, email, so_dien_thoai, ngay_sinh, dia_chi, role 
       FROM user WHERE ma_user = ?`,
      [id]
    );
    res.status(200).json({
      status: 200,
      message: "Cập nhật thông tin thành công",
      data: updatedUser[0],
    });
  } catch (err) {
    console.error("Lỗi cập nhật user:", err);
    res.status(500).json({
      status: 500,
      message: "Lỗi server: " + err.message,
    });
  }
});

module.exports = router;
