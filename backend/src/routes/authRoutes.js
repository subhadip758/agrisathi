const express = require('express');
const router = express.Router();

const {
  register,
  verifyRegistrationOtp,
  resendOtp,
  login,
  logout,
  getMe,
  updateDetails,
  updatePassword,
  forgotPassword,
  resetPassword,
  resetPasswordWithOtp,
  verifyEmail,
  deleteAccount,
  updateUserRole 
} = require('../controllers/authController');

const { protect } = require('../middleware/authMiddleware');
const { otpLimiter } = require('../middleware/rateLimiter');

// Public routes
router.post('/register', otpLimiter, register);
router.post('/verify-registration-otp', verifyRegistrationOtp);
router.post('/resend-otp', otpLimiter, resendOtp);
router.post('/login', login);
router.post('/forgotpassword', otpLimiter, forgotPassword);
router.post('/reset-password-otp', resetPasswordWithOtp);
router.put('/resetpassword/:resetToken', resetPassword);

// Protected routes
router.use(protect);
router.patch('/update-role', protect, updateUserRole);
router.post('/logout', logout);
router.get('/me', protect, getMe);
router.put('/profile', protect, updateDetails);
router.put('/updatedetails', protect, updateDetails);
router.put('/updatepassword', protect, updatePassword);
router.post('/change-password', protect, updatePassword);
router.post('/verifyemail', verifyEmail);
router.delete('/deleteaccount', deleteAccount);

module.exports = router;