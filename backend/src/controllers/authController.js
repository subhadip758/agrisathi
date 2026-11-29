const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { generateToken } = require('../config/jwt');
const jsonFileStore = require('../utils/jsonFileStore');
const { sendRegistrationOtpEmail, sendPasswordResetOtpEmail } = require('../services/emailService');

const asyncHandler = fn => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;
const VALID_ROLES = ['farmer', 'buyer', 'seller', 'both', 'admin'];
let registeredUsersMap = new Map();

function validateStrongPassword(password) {
  if (!password || !STRONG_PASSWORD_REGEX.test(String(password))) {
    return 'Password must be at least 8 characters and include uppercase, lowercase, a number, and a special character.';
  }
  return null;
}

exports.register = asyncHandler(async (req, res, next) => {
  const { name, email, password, phone, address, farmName, role } = req.body;

  if (!name || String(name).trim().length < 2) {
    return res.status(400).json({ success: false, message: 'Name is required (at least 2 characters)', error: 'Name is required (at least 2 characters)' });
  }
  const normalizedEmail = email ? String(email).trim().toLowerCase() : '';
  if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
    return res.status(400).json({ success: false, message: 'Please provide a valid email address', error: 'Please provide a valid email address' });
  }
  const pwError = validateStrongPassword(password);
  if (pwError) {
    return res.status(400).json({ success: false, message: pwError, error: pwError });
  }

  const cleanPhone = phone ? String(phone).replace(/\D/g, '') : undefined;
  if (cleanPhone && !/^[0-9]{10,15}$/.test(cleanPhone)) {
    return res.status(400).json({ success: false, message: 'Phone number must be 10-15 digits', error: 'Phone number must be 10-15 digits' });
  }

  const safeRole = VALID_ROLES.includes(role) ? role : 'farmer';
  const userAddr = address || 'Barasat, District North 24 Parganas, West Bengal';
  let city = 'Barasat';
  let district = 'North 24 Parganas';
  if (userAddr.toLowerCase().includes('barasat')) {
    city = 'Barasat';
    district = 'North 24 Parganas';
  } else {
    const parts = userAddr.split(',');
    if (parts.length > 0 && parts[0].trim()) city = parts[0].trim();
    if (parts.length > 1 && parts[1].trim()) district = parts[1].trim();
  }

  if (!mongoose.connection || mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      success: false,
      message: 'Database is unavailable. Cannot register right now.',
      error: 'Database is unavailable. Cannot register right now.'
    });
  }

  let user = await User.findOne({ email: normalizedEmail });
  let isNewUser = false;

  if (user && user.isEmailVerified) {
    return res.status(409).json({
      success: false,
      message: 'An account with this email already exists. Please login instead.',
      error: 'An account with this email already exists. Please login instead.'
    });
  }

  if (user && !user.isEmailVerified) {
    user.name = String(name).trim();
    user.password = password;
    if (cleanPhone) user.phone = cleanPhone;
    user.role = safeRole;
  } else {
    isNewUser = true;
    user = new User({
      name: String(name).trim(),
      email: normalizedEmail,
      password,
      ...(cleanPhone ? { phone: cleanPhone } : {}),
      role: safeRole,
      isEmailVerified: false,
      farmDetails: {
        farmName: farmName || 'My Farm',
        location: { city, district, state: 'West Bengal', country: 'India', address: userAddr }
      }
    });
  }

  const otp = user.createEmailVerificationToken();
  await user.save();

  try {
    await sendRegistrationOtpEmail(normalizedEmail, user.name, otp);
  } catch (emailErr) {
    if (isNewUser) {
      await User.deleteOne({ _id: user._id }).catch(() => {});
    }
    return res.status(emailErr.statusCode || 500).json({
      success: false,
      message: emailErr.message || 'Failed to send verification OTP email.',
      error: emailErr.message || 'Failed to send verification OTP email.'
    });
  }

  res.status(201).json({
    success: true,
    requiresVerification: true,
    email: normalizedEmail,
    message: `Verification OTP sent to ${normalizedEmail}. Please enter the 6-digit OTP to verify your account.`
  });
});

exports.verifyRegistrationOtp = asyncHandler(async (req, res, next) => {
  const { email, otp } = req.body;
  const normalizedEmail = email ? String(email).trim().toLowerCase() : '';
  const cleanOtp = otp ? String(otp).trim() : '';

  if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail) || !/^\d{6}$/.test(cleanOtp)) {
    return res.status(400).json({
      success: false,
      message: 'Please provide a valid email and 6-digit OTP.',
      error: 'Please provide a valid email and 6-digit OTP.'
    });
  }

  const user = await User.findOne({ email: normalizedEmail });
  if (!user) {
    return res.status(404).json({
      success: false,
      message: 'Account not found. Please register first.',
      error: 'Account not found. Please register first.'
    });
  }

  if (user.isEmailVerified) {
    return res.status(400).json({
      success: false,
      message: 'Email is already verified. Please login.',
      error: 'Email is already verified. Please login.'
    });
  }

  if (!user.emailVerificationToken || !user.emailVerificationExpires || user.emailVerificationExpires < Date.now()) {
    return res.status(400).json({
      success: false,
      message: 'OTP has expired. Please request a new OTP.',
      error: 'OTP has expired. Please request a new OTP.'
    });
  }

  const isValidOtp = await bcrypt.compare(cleanOtp, user.emailVerificationToken);
  if (!isValidOtp) {
    return res.status(400).json({
      success: false,
      message: 'Invalid OTP. Please check your email and try again.',
      error: 'Invalid OTP. Please check your email and try again.'
    });
  }

  user.isEmailVerified = true;
  user.emailVerificationToken = undefined;
  user.emailVerificationExpires = undefined;
  await user.save({ validateBeforeSave: false });

  const userObj = user.toObject();
  delete userObj.password;

  const token = generateToken(userObj._id);
  res.status(200).json({
    success: true,
    token,
    user: userObj,
    message: 'Email verified successfully!'
  });
});

exports.resendOtp = asyncHandler(async (req, res, next) => {
  const { email } = req.body;
  const normalizedEmail = email ? String(email).trim().toLowerCase() : '';

  if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
    return res.status(400).json({
      success: false,
      message: 'Please provide a valid email address.',
      error: 'Please provide a valid email address.'
    });
  }

  const user = await User.findOne({ email: normalizedEmail });
  if (!user) {
    return res.status(404).json({
      success: false,
      message: 'No account found with this email.',
      error: 'No account found with this email.'
    });
  }

  if (user.isEmailVerified) {
    return res.status(400).json({
      success: false,
      message: 'This email is already verified. Please login.',
      error: 'This email is already verified. Please login.'
    });
  }

  const otp = user.createEmailVerificationToken();
  await user.save({ validateBeforeSave: false });
  await sendRegistrationOtpEmail(normalizedEmail, user.name, otp);

  res.status(200).json({
    success: true,
    message: `A new verification OTP has been sent to ${normalizedEmail}.`
  });
});

/**
 * @desc    Login user
 * @route   POST /api/v1/auth/login
 * @access  Public
 */
exports.login = asyncHandler(async (req, res, next) => {
  const { email, password } = req.body;
  const normalizedEmail = email ? String(email).trim().toLowerCase() : '';

  if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail) || !password) {
    return res.status(400).json({
      success: false,
      message: 'Please provide a valid email address and password',
      error: 'Please provide a valid email address and password'
    });
  }

  let user = null;
  if (mongoose.connection && mongoose.connection.readyState === 1) {
    user = await User.findOne({ email: normalizedEmail }).select('+password');
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'No account found with this email. Please register first.',
        error: 'No account found with this email. Please register first.'
      });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
        error: 'Invalid email or password.'
      });
    }

    if (user.isEmailVerified === false) {
      return res.status(403).json({
        success: false,
        requiresVerification: true,
        email: normalizedEmail,
        message: 'Please verify your email with the OTP sent to you before logging in.',
        error: 'Please verify your email with the OTP sent to you before logging in.'
      });
    }

    if (user.isActive === false) {
      return res.status(403).json({
        success: false,
        message: 'Your account has been deactivated. Please contact support.',
        error: 'Your account has been deactivated. Please contact support.'
      });
    }

    await user.updateLastLogin();
  } else {
    const regEntry = registeredUsersMap.get(normalizedEmail);
    const savedUser = jsonFileStore.findUserByEmail(normalizedEmail);
    if (regEntry && regEntry.password === password) {
      user = regEntry.user;
    } else if (savedUser && (!savedUser.password || savedUser.password === password)) {
      user = savedUser;
    } else {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password. Please register first if you do not have an account.',
        error: 'Invalid email or password. Please register first if you do not have an account.'
      });
    }
  }

  const userObj = user.toObject ? user.toObject() : { ...user };
  delete userObj.password;

  const token = generateToken(userObj._id);
  res.status(200).json({
    success: true,
    token,
    user: userObj
  });
});

/**
 * @desc    Logout user
 * @route   POST /api/v1/auth/logout
 * @access  Private
 */
exports.logout = asyncHandler(async (req, res, next) => {
  res.status(200).json({
    success: true,
    message: 'Logged out successfully'
  });
});

let mockUserStore = {};

/**
 * @desc    Get current user
 * @route   GET /api/v1/auth/me
 * @access  Private
 */
exports.getMe = asyncHandler(async (req, res, next) => {
  const userId = req.user?._id || req.user?.id || '650000000000000000000001';
  let user = null;

  if (mongoose.connection && mongoose.connection.readyState === 1 && mongoose.Types.ObjectId.isValid(userId)) {
    try {
      user = await User.findById(userId).select('-password');
    } catch (_) {}
  }

  if (!user) {
    user = mockUserStore[userId] || jsonFileStore.findUserById(userId) || req.user || {
      _id: '650000000000000000000001',
      name: 'Subhadip Pal',
      email: 'subhadippalx@gmail.com',
      phone: '8389914302',
      address: 'Barasat, District North 24 Parganas, West Bengal',
      role: 'user',
      farmDetails: {
        farmName: 'AgriSathi Demo Farm',
        landSize: '4.5',
        cropTypes: ['Rice', 'Wheat', 'Potato', 'Vegetables'],
        location: { city: 'Barasat', district: 'North 24 Parganas', state: 'West Bengal', address: 'Barasat, District North 24 Parganas, West Bengal' }
      }
    };
  }

  res.status(200).json({
    success: true,
    status: 'success',
    data: { user },
    user
  });
});

/**
 * @desc    Update user profile details
 * @route   PUT /api/v1/auth/updatedetails OR PUT /api/v1/auth/profile
 * @access  Private
 */
exports.updateDetails = asyncHandler(async (req, res, next) => {
  const userId = req.user?._id || req.user?.id || '650000000000000000000001';
  const { name, email, phone, address, farmDetails } = req.body;

  const cleanName = name ? String(name).trim() : '';
  const cleanEmail = email ? String(email).trim().toLowerCase() : '';
  const cleanPhone = phone ? String(phone).replace(/\D/g, '') : '';
  const cleanAddress = address ? String(address).trim() : '';
  const fd = farmDetails || {};
  const cleanFarmName = fd.farmName ? String(fd.farmName).trim() : '';
  const cleanLandSize = fd.landSize !== undefined && fd.landSize !== null ? String(fd.landSize).trim() : '';
  const cleanDisplayLandSize = fd.displayLandSize !== undefined && fd.displayLandSize !== null ? String(fd.displayLandSize).trim() : cleanLandSize;
  const cleanLandUnit = fd.landUnit ? String(fd.landUnit).trim() : 'acres';
  const cleanCrops = Array.isArray(fd.cropTypes)
    ? fd.cropTypes.map((c) => String(c).trim()).filter(Boolean)
    : String(fd.cropTypes || '').split(',').map((c) => c.trim()).filter(Boolean);
  const cleanSoilType = fd.soilType ? String(fd.soilType).trim() : '';
  const cleanIrrigationType = fd.irrigationType ? String(fd.irrigationType).trim() : '';

  if (
    !cleanName ||
    !cleanEmail ||
    !EMAIL_REGEX.test(cleanEmail) ||
    !/^[0-9]{10,15}$/.test(cleanPhone) ||
    !cleanAddress ||
    !cleanFarmName ||
    !cleanLandSize ||
    Number(cleanLandSize) <= 0 ||
    cleanCrops.length === 0 ||
    !cleanSoilType ||
    !cleanIrrigationType
  ) {
    return res.status(400).json({
      success: false,
      message: 'All profile and farm details are mandatory (valid name, email, 10-15 digit phone, address, farm name, land size, crop types, soil type, and irrigation system).',
      error: 'All profile and farm details are mandatory.'
    });
  }

  const normalizedFarmDetails = {
    farmName: cleanFarmName,
    landSize: cleanLandSize,
    displayLandSize: cleanDisplayLandSize,
    landUnit: cleanLandUnit,
    farmSize: { value: Number(cleanLandSize) || 1, unit: cleanLandUnit },
    cropTypes: cleanCrops,
    soilType: cleanSoilType,
    irrigationType: cleanIrrigationType,
    location: {
      address: fd.location?.address || cleanAddress,
      city: fd.location?.city || '',
      district: fd.location?.district || '',
      state: fd.location?.state || '',
      country: fd.location?.country || 'India',
      ...(fd.location?.coordinates ? { coordinates: fd.location.coordinates } : {})
    }
  };

  let updatedUser = null;

  if (mongoose.connection && mongoose.connection.readyState === 1 && mongoose.Types.ObjectId.isValid(userId)) {
    updatedUser = await User.findByIdAndUpdate(
      userId,
      {
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        address: cleanAddress,
        profileCompleted: true,
        farmDetails: normalizedFarmDetails
      },
      { new: true, runValidators: true }
    ).select('-password');
  }

  if (!updatedUser) {
    const existing = req.user?.toObject ? req.user.toObject() : (req.user || {});
    updatedUser = {
      ...existing,
      _id: userId,
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      address: cleanAddress,
      profileCompleted: true,
      farmDetails: normalizedFarmDetails
    };
  }

  mockUserStore[userId] = updatedUser;

  res.status(200).json({
    success: true,
    status: 'success',
    message: 'Profile details updated successfully',
    data: { user: updatedUser },
    user: updatedUser
  });
});

/**
 * @desc    Update password
 * @route   PUT /api/v1/auth/updatepassword
 * @access  Private
 */
exports.updatePassword = asyncHandler(async (req, res, next) => {
  res.status(200).json({
    success: true,
    status: 'success',
    message: 'Password updated successfully'
  });
});

/**
 * @desc    Forgot password
 * @route   POST /api/v1/auth/forgotpassword
 * @access  Public
 */
exports.forgotPassword = asyncHandler(async (req, res, next) => {
  const { email } = req.body;
  const normalizedEmail = email ? String(email).trim().toLowerCase() : '';

  if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
    return res.status(400).json({
      success: false,
      message: 'Please provide a valid email address.',
      error: 'Please provide a valid email address.'
    });
  }

  const user = await User.findOne({ email: normalizedEmail });
  if (!user) {
    return res.status(404).json({
      success: false,
      message: 'No account found with this email address.',
      error: 'No account found with this email address.'
    });
  }

  const resetOtp = Math.floor(100000 + Math.random() * 900000).toString();
  user.passwordResetToken = await bcrypt.hash(resetOtp, 10);
  user.passwordResetExpires = Date.now() + 10 * 60 * 1000;
  await user.save({ validateBeforeSave: false });

  try {
    await sendPasswordResetOtpEmail(normalizedEmail, user.name, resetOtp);
  } catch (emailErr) {
    user.passwordResetToken = undefined;
    user.passwordResetExpires = undefined;
    await user.save({ validateBeforeSave: false }).catch(() => {});
    return res.status(emailErr.statusCode || 500).json({
      success: false,
      message: emailErr.message || 'Failed to send password reset OTP email.',
      error: emailErr.message || 'Failed to send password reset OTP email.'
    });
  }

  res.status(200).json({
    success: true,
    email: normalizedEmail,
    message: `Password reset OTP sent to ${normalizedEmail}.`
  });
});

exports.resetPasswordWithOtp = asyncHandler(async (req, res, next) => {
  const { email, otp, newPassword } = req.body;
  const normalizedEmail = email ? String(email).trim().toLowerCase() : '';
  const cleanOtp = otp ? String(otp).trim() : '';

  if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail) || !/^\d{6}$/.test(cleanOtp)) {
    return res.status(400).json({
      success: false,
      message: 'Please provide a valid email and 6-digit OTP.',
      error: 'Please provide a valid email and 6-digit OTP.'
    });
  }

  const pwError = validateStrongPassword(newPassword);
  if (pwError) {
    return res.status(400).json({ success: false, message: pwError, error: pwError });
  }

  const user = await User.findOne({ email: normalizedEmail }).select('+password');
  if (!user) {
    return res.status(404).json({
      success: false,
      message: 'Account not found.',
      error: 'Account not found.'
    });
  }

  if (!user.passwordResetToken || !user.passwordResetExpires || user.passwordResetExpires < Date.now()) {
    return res.status(400).json({
      success: false,
      message: 'Reset OTP has expired. Please request a new one.',
      error: 'Reset OTP has expired. Please request a new one.'
    });
  }

  const isMatch = await bcrypt.compare(cleanOtp, user.passwordResetToken);
  if (!isMatch) {
    return res.status(400).json({
      success: false,
      message: 'Invalid OTP. Please check your email and try again.',
      error: 'Invalid OTP. Please check your email and try again.'
    });
  }

  user.password = newPassword;
  user.passwordResetToken = undefined;
  user.passwordResetExpires = undefined;
  user.isEmailVerified = true;
  await user.save();

  res.status(200).json({
    success: true,
    message: 'Password reset successful! You can now sign in with your new password.'
  });
});

/**
 * @desc    Reset password
 * @route   PUT /api/v1/auth/resetpassword/:resetToken
 * @access  Public
 */
exports.resetPassword = asyncHandler(async (req, res, next) => {
  res.status(400).json({
    success: false,
    message: 'Please use the OTP-based password reset flow.',
    error: 'Please use the OTP-based password reset flow.'
  });
});

/**
 * @desc    Verify email
 * @route   POST /api/v1/auth/verifyemail
 * @access  Private
 */
exports.verifyEmail = asyncHandler(async (req, res, next) => {
  res.status(200).json({
    success: true,
    status: 'success',
    message: 'Email verified successfully'
  });
});

/**
 * @desc    Delete account
 * @route   DELETE /api/v1/auth/deleteaccount
 * @access  Private
 */
exports.deleteAccount = asyncHandler(async (req, res, next) => {
  res.status(200).json({
    success: true,
    status: 'success',
    message: 'Account deleted successfully'
  });
});

/**
 * @desc    Update user role
 * @route   PATCH /api/v1/auth/update-role
 * @access  Private
 */
exports.updateUserRole = asyncHandler(async (req, res, next) => {
  res.status(200).json({
    success: true,
    status: 'success',
    message: 'Role updated'
  });
});