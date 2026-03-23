import User from "../models/userModel.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import {
  generateAccessToken,
  generateRefreshToken,
} from "../utils/generateToken.js";

// ✅ Register
export const register = async (req, res) => {
  const { name, email, password } = req.body;
  const userExists = await User.findOne({ email });
  if (userExists) return res.status(400).json({ msg: "User exists" });
  const hashedPassword = await bcrypt.hash(password, 10);
  const user = await User.create({
    name,
    email,
    password: hashedPassword,
  });
  res.json({ msg: "User registered" });
};

// ✅ Login
export const login = async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email });
  if (!user) return res.status(400).json({ msg: "Invalid credentials" });
  const isMatch = await bcrypt.compare(password, user.password);
  if (!isMatch) return res.status(400).json({ msg: "Invalid credentials" });
  const accessToken = generateAccessToken(user._id);
  const refreshToken = generateRefreshToken(user._id);
  user.refreshToken = refreshToken;
  await user.save();
  res.cookie("refreshToken", refreshToken, {
    httpOnly: true,
    secure: false, // true in production (HTTPS)
    sameSite: "lax",
    path: "/",
  });

  res.json({ accessToken });
};

// ✅ Refresh Token
export const refresh = async (req, res) => {
  const token = req.cookies.refreshToken;
  console.log("Refresh called - Token from cookie:", token ? "exists" : "MISSING");
  if (!token) return res.status(401).json({ msg: "No refresh token in cookies" });
  try {
    const decoded = jwt.verify(token, process.env.REFRESH_TOKEN_SECRET);
    const user = await User.findById(decoded.userId);
    
    if (!user) {
      return res.status(403).json({ msg: "User not found" });
    }
    
    if (user.refreshToken !== token) {
      console.log("Token mismatch - stored:", user.refreshToken?.substring(0, 20), "sent:", token.substring(0, 20));
      return res.status(403).json({ msg: "Invalid refresh token" });
    }
    
    const newAccessToken = generateAccessToken(user._id);
    // Optional: Refresh the refresh token as well
    const newRefreshToken = generateRefreshToken(user._id);
    user.refreshToken = newRefreshToken;
    await user.save();
    
    res.cookie("refreshToken", newRefreshToken, {
      httpOnly: true,
      secure: false, // true in production (HTTPS)
      sameSite: "lax",
    });
    
    console.log("✅ Token refreshed successfully");
    res.json({ accessToken: newAccessToken });
  } catch (err) {
    console.error("Refresh error:", err.message);
    res.status(403).json({ msg: "Token expired or invalid", error: err.message });
  }
};

// ✅ Logout
export const logout = async (req, res) => {
  const token = req.cookies.refreshToken;

  console.log("🔍 Logout token:", token);

  if (token) {
    const user = await User.findOne({ refreshToken: token });
    if (user) {
      user.refreshToken = null;
      await user.save();
    }
  }

  res.clearCookie("refreshToken", {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    path: "/",
  });

  res.json({ msg: "Logged out" });
};
