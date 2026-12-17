const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");

const BCRYPT_MAX_BYTES = 72;
const MIN_PASSWORD_LENGTH = 6;
const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const isPlainObject = (val) => {
  if (val === null || typeof val !== "object" || Array.isArray(val)) return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
};

const safeAuthLog = (label, error) => {
  const errType = error?.name || "Error";
  const errCode = error?.code ? ` code=${error.code}` : "";
  console.error(`${label}: ${errType}${errCode}`);
};

const generateToken = (userId) => {
  return jwt.sign(
    { userId },
    process.env.JWT_SECRET,
    {
      expiresIn: "7d",
    }
  );
};

// ======================================================
// REGISTER
// ======================================================
const register = async (req, res) => {
  try {
    if (!isPlainObject(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Request body must be a JSON object.",
      });
    }

    const { name, email, password } = req.body;

    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide valid name, email and password strings.",
      });
    }

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanName || !cleanEmail || !password) {
      return res.status(400).json({
        success: false,
        message: "Please provide name, email and password",
      });
    }

    if (!BASIC_EMAIL_REGEX.test(cleanEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid email address.",
      });
    }

    // Do NOT trim or silently modify passwords; enforce min length and bcrypt's 72-byte ceiling
    if (password.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({
        success: false,
        message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
      });
    }

    if (Buffer.byteLength(password, "utf8") > BCRYPT_MAX_BYTES) {
      return res.status(400).json({
        success: false,
        message: `Password must not exceed ${BCRYPT_MAX_BYTES} bytes`,
      });
    }

    const existingUser = await User.findOne({ email: cleanEmail });
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const user = await User.create({
      name: cleanName,
      email: cleanEmail,
      password: hashedPassword,
    });

    const token = generateToken(user._id);

    return res.status(201).json({
      success: true,
      message: "Account created successfully",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        profile: user.profile,
      },
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists",
      });
    }
    if (error?.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: "Invalid registration data.",
      });
    }
    safeAuthLog("Register error", error);

    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

// ======================================================
// LOGIN
// ======================================================
const login = async (req, res) => {
  try {
    if (!isPlainObject(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Request body must be a JSON object.",
      });
    }

    const { email, password } = req.body;

    if (typeof email !== "string" || typeof password !== "string") {
      return res.status(400).json({
        success: false,
        message: "Please provide valid email and password strings.",
      });
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      return res.status(400).json({
        success: false,
        message: "Please provide email and password",
      });
    }

    const user = await User.findOne({ email: cleanEmail });
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    // Do NOT trim password so exact characters/spaces match existing stored hashes
    const passwordMatch = await bcrypt.compare(password, user.password);
    if (!passwordMatch) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    const token = generateToken(user._id);

    return res.json({
      success: true,
      message: "Login successful",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        profile: user.profile,
      },
    });
  } catch (error) {
    safeAuthLog("Login error", error);

    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

// ======================================================
// GET PROFILE
// ======================================================
const getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select("-password");

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    return res.json({
      success: true,
      user,
    });
  } catch (error) {
    safeAuthLog("Get profile error", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load profile",
    });
  }
};

// ======================================================
// UPDATE PROFILE
// ======================================================
const updateProfile = async (req, res) => {
  try {
    if (!isPlainObject(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Request body must be a JSON object.",
      });
    }

    const { name, headline, location, skills, github, linkedin } = req.body;

    for (const [key, val] of Object.entries({ name, headline, location, github, linkedin })) {
      if (val !== undefined && typeof val !== "string") {
        return res.status(400).json({
          success: false,
          message: `Profile field '${key}' must be a string.`,
        });
      }
    }

    if (
      skills !== undefined &&
      typeof skills !== "string" &&
      !(Array.isArray(skills) && skills.every((s) => typeof s === "string"))
    ) {
      return res.status(400).json({
        success: false,
        message: "Profile field 'skills' must be a string or array of strings.",
      });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    if (name !== undefined) {
      const cleanName = name.trim();
      if (!cleanName) {
        return res.status(400).json({
          success: false,
          message: "Name cannot be empty.",
        });
      }
      user.name = cleanName;
    }

    if (headline !== undefined) user.profile.headline = headline.trim();
    if (location !== undefined) user.profile.location = location.trim();
    if (github !== undefined) user.profile.github = github.trim();
    if (linkedin !== undefined) user.profile.linkedin = linkedin.trim();

    if (skills !== undefined) {
      user.profile.skills = Array.isArray(skills)
        ? skills.map((skill) => skill.trim()).filter(Boolean)
        : skills
            .split(",")
            .map((skill) => skill.trim())
            .filter(Boolean);
    }

    await user.save();

    return res.json({
      success: true,
      message: "Profile updated successfully",
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        profile: user.profile,
      },
    });
  } catch (error) {
    if (error?.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: "Invalid profile values.",
      });
    }
    safeAuthLog("Update profile error", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update profile",
    });
  }
};

// ======================================================
// CHANGE PASSWORD
// ======================================================
const changePassword = async (req, res) => {
  try {
    if (!isPlainObject(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Request body must be a JSON object.",
      });
    }

    const { currentPassword, newPassword } = req.body;

    if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
      return res.status(400).json({
        success: false,
        message: "Current password and new password must be strings",
      });
    }

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: "Current password and new password are required",
      });
    }

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({
        success: false,
        message: `New password must be at least ${MIN_PASSWORD_LENGTH} characters`,
      });
    }

    if (Buffer.byteLength(newPassword, "utf8") > BCRYPT_MAX_BYTES) {
      return res.status(400).json({
        success: false,
        message: `New password must not exceed ${BCRYPT_MAX_BYTES} bytes`,
      });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const passwordMatch = await bcrypt.compare(currentPassword, user.password);
    if (!passwordMatch) {
      return res.status(401).json({
        success: false,
        message: "Current password is incorrect",
      });
    }

    user.password = await bcrypt.hash(newPassword, 12);
    await user.save();

    return res.json({
      success: true,
      message: "Password changed successfully",
    });
  } catch (error) {
    safeAuthLog("Change password error", error);

    return res.status(500).json({
      success: false,
      message: "Failed to change password",
    });
  }
};

module.exports = {
  BCRYPT_MAX_BYTES,
  MIN_PASSWORD_LENGTH,
  register,
  login,
  getProfile,
  updateProfile,
  changePassword,
};
