import User from "../models/userModel.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import {
  generateAccessToken,
  generateRefreshToken,
} from "../utils/generateToken.js";

// Utility to hash refresh tokens
const hashToken = (token) => {
  return crypto.createHash("sha256").update(token).digest("hex");
};

// ✅ Register
export const register = async (req, res) => {
  const { name, email, password } = req.body;
  const userExists = await User.findOne({ email });
  if (userExists) return res.status(400).json({ msg: "User exists" });
  const hashedPassword = await bcrypt.hash(password, 10);
  await User.create({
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

  const cookies = req.cookies;
  let currentTokens = user.refreshTokens || [];

  // optional: cleanup old cookie token from login device
  if (cookies?.refreshToken) {
    const hashedCookieToken = hashToken(cookies.refreshToken);
    currentTokens = currentTokens.filter((rt) => rt.tokenHash !== hashedCookieToken);
  }

  const familyId = crypto.randomUUID();
  const accessToken = generateAccessToken(user._id);
  const refreshToken = generateRefreshToken(user._id, familyId);
  const hashedRefreshToken = hashToken(refreshToken);

  currentTokens.push({
    tokenHash: hashedRefreshToken,
    familyId,
    usedAt: null,
  });

  user.refreshTokens = currentTokens;
  user.refreshToken = undefined; // Force remove legacy field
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
  const cookies = req.cookies;
  if (!cookies?.refreshToken)
    return res.status(401).json({ msg: "No refresh token in cookies" });

  const refreshToken = cookies.refreshToken;
  const hashedRefreshToken = hashToken(refreshToken);

  console.log(
    "Refresh called - Token from cookie:",
    refreshToken ? "exists" : "MISSING"
  );

  res.clearCookie("refreshToken", {
    httpOnly: true,
    secure: false, // true in production
    sameSite: "lax",
    path: "/",
  });

  const user = await User.findOne({ "refreshTokens.tokenHash": hashedRefreshToken });

  // Token missing from DB - possible reuse or completely invalid token
  if (!user) {
    try {
      const decoded = jwt.verify(refreshToken, process.env.REFRESH_TOKEN_SECRET);
      if (decoded.familyId) {
        const hackedUser = await User.findById(decoded.userId);
        if (hackedUser) {
          console.log("⚠️ Unknown token received! Invalidating matching token family.");
          hackedUser.refreshTokens = hackedUser.refreshTokens.filter(
            (rt) => rt.familyId !== decoded.familyId
          );
          await hackedUser.save();
        }
      }
    } catch (err) {
      // Token is expired/forged, completely safe to ignore
    }
    return res.status(403).json({ msg: "Invalid refresh token" });
  }

  // Token exists in database
  const tokenRecord = user.refreshTokens.find((rt) => rt.tokenHash === hashedRefreshToken);

  if (tokenRecord.usedAt !== null) {
    // 🚨 REPLAY ATTACK DETECTED!
    console.log(`🚨 Replay attack detected on family ${tokenRecord.familyId}! Revoking all tokens for this device.`);
    user.refreshTokens = user.refreshTokens.filter(
      (rt) => rt.familyId !== tokenRecord.familyId
    );
    await user.save();
    return res.status(403).json({ msg: "Token inherently revoked! Replay detected." });
  }

  // Valid, unused token
  try {
    const decoded = jwt.verify(refreshToken, process.env.REFRESH_TOKEN_SECRET);

    // 1. Mark current db token as explicitly USED instead of deleting it
    tokenRecord.usedAt = new Date();

    // 2. Generate a new token belonging to the exact same family ID
    const newAccessToken = generateAccessToken(user._id);
    const newRefreshToken = generateRefreshToken(user._id, decoded.familyId);
    const newHashedRefreshToken = hashToken(newRefreshToken);

    // 3. Append the new token mapping
    user.refreshTokens.push({
      tokenHash: newHashedRefreshToken,
      familyId: decoded.familyId,
      usedAt: null,
    });

    await user.save();

    res.cookie("refreshToken", newRefreshToken, {
      httpOnly: true,
      secure: false, // true in production
      sameSite: "lax",
      path: "/",
    });

    console.log("✅ Token refreshed successfully");
    res.json({ accessToken: newAccessToken });
  } catch (err) {
    // Standard expiration handling - delete the expired token
    user.refreshTokens = user.refreshTokens.filter(
      (rt) => rt.tokenHash !== hashedRefreshToken
    );
    await user.save();
    return res.status(403).json({
      msg: "Token expired or invalid",
      error: err.message,
    });
  }
};

// ✅ Logout
export const logout = async (req, res) => {
  const cookies = req.cookies;
  if (!cookies?.refreshToken) return res.status(204).json({ msg: "No content" });

  const refreshToken = cookies.refreshToken;

  res.clearCookie("refreshToken", {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    path: "/",
  });

  try {
    // We log out the entire device family to be secure
    const decoded = jwt.decode(refreshToken);
    if (decoded && decoded.familyId) {
      const user = await User.findById(decoded.userId);
      if (user) {
        user.refreshTokens = user.refreshTokens.filter(
          (rt) => rt.familyId !== decoded.familyId
        );
        await user.save();
      }
    }
  } catch (err) {
    console.error("Logout exception:", err.message);
  }

  res.json({ msg: "Logged out" });
};
