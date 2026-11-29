import React, { createContext, useState, useContext, useEffect } from 'react';
import { authService } from '../services/authService';
import { toast } from 'react-toastify';
import { saveFarmerSectionInput, clearFarmerActiveContext } from '../utils/farmerContextStore';

const AuthContext = createContext(null);

export { AuthContext };

export function syncUserProfileToLocal(u) {
  if (!u) return;
  try {
    const fd = u.farmDetails || {};
    const loc = fd.location || {};
    const rawAddr = u.address || loc.address || '';
    const locJoined = [loc.city, loc.district, loc.state].filter(Boolean).join(', ');
    const cropsJoined = Array.isArray(fd.cropTypes)
      ? fd.cropTypes.join(', ')
      : (fd.cropTypes || '');
    const landSizeVal = fd.landSize || fd.farmSize?.value || '';
    const displaySizeVal = fd.displayLandSize || landSizeVal || '';
    const profileObj = {
      userId: u._id || u.id || '',
      name: u.name || '',
      email: u.email || '',
      phone: u.phone || u.phoneNumber || '',
      address: rawAddr || locJoined,
      farmName: fd.farmName || '',
      landSize: landSizeVal ? String(landSizeVal) : '',
      displayLandSize: displaySizeVal ? String(displaySizeVal) : '',
      landUnit: fd.landUnit || fd.farmSize?.unit || 'acres',
      cropTypes: cropsJoined,
      farmLocation: locJoined || rawAddr,
      soilType: fd.soilType || '',
      irrigationType: fd.irrigationType || '',
      profileCompleted: Boolean(u.profileCompleted),
    };
    localStorage.setItem('agrisathi_profile', JSON.stringify(profileObj));
    saveFarmerSectionInput('profile', profileObj, { emitEvent: true });
    window.dispatchEvent(new Event('profileUpdated'));
    window.dispatchEvent(new Event('storage'));
  } catch (_) {}
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(localStorage.getItem('token'));
  const [loading, setLoading] = useState(true);

  // Check if user is authenticated on mount
  useEffect(() => {
    const initAuth = async () => {
      const storedToken = localStorage.getItem('token');
      if (storedToken) {
        try {
          const userData = await authService.getMe();
          setUser(userData);
          setToken(storedToken);
          syncUserProfileToLocal(userData);
        } catch (error) {
          console.error('Auth initialization error:', error);
          localStorage.removeItem('token');
          setToken(null);
          setUser(null);
        }
      }
      setLoading(false);
    };
    initAuth();
  }, []);

  const login = async (email, password) => {
    try {
      const response = await authService.login(email, password);
      if (response.token) {
        localStorage.setItem('token', response.token);
        setToken(response.token);
        setUser(response.user);
        syncUserProfileToLocal(response.user);
        toast.success('Login successful!');
        return { success: true, user: response.user };
      }
    } catch (error) {
      const message = error.response?.data?.message || error.response?.data?.error || 'Login failed. Please try again.';
      toast.error(message);
      return { success: false, error: message };
    }
  };

  const register = async (userData) => {
    try {
      const response = await authService.register(userData);
      if (response.requiresVerification) {
        toast.success(response.message || 'Verification OTP sent to your email!');
        return {
          success: true,
          requiresVerification: true,
          email: response.email,
          message: response.message,
        };
      }
      if (response.token) {
        localStorage.setItem('token', response.token);
        setToken(response.token);
        setUser(response.user);
        toast.success('Registration successful!');
        return { success: true };
      }
    } catch (error) {
      const message = error.response?.data?.message || error.response?.data?.error || 'Registration failed. Please try again.';
      toast.error(message);
      return { success: false, error: message };
    }
  };

  const verifyRegistrationOtp = async (email, otp) => {
    try {
      const response = await authService.verifyRegistrationOtp(email, otp);
      if (response.token) {
        localStorage.setItem('token', response.token);
        setToken(response.token);
        setUser(response.user);
        syncUserProfileToLocal(response.user);
        toast.success(response.message || 'Email verified! Welcome to AgriSathi.');
        return { success: true, user: response.user };
      }
      return { success: false, error: 'Verification failed.' };
    } catch (error) {
      const message = error.response?.data?.message || error.response?.data?.error || 'Invalid or expired OTP.';
      toast.error(message);
      return { success: false, error: message };
    }
  };

  const resendOtp = async (email) => {
    try {
      const response = await authService.resendOtp(email);
      toast.success(response.message || 'New OTP sent to your email.');
      return { success: true };
    } catch (error) {
      const message = error.response?.data?.message || error.response?.data?.error || 'Failed to resend OTP.';
      toast.error(message);
      return { success: false, error: message };
    }
  };

  const logout = async () => {
    try {
      await authService.logout();
    } catch (error) {
      console.error('Logout error:', error);
    } finally {
      localStorage.removeItem('token');
      localStorage.removeItem('agrisathi_profile');
      clearFarmerActiveContext();
      setToken(null);
      setUser(null);
      toast.info('Logged out successfully');
      return { success: true };
    }
  };

  const setUserData = (userObj) => {
    if (!userObj) return;
    setUser(userObj);
    syncUserProfileToLocal(userObj);
  };

  const updateUser = async (userData) => {
    try {
      const response = await authService.updateDetails(userData);
      setUser(response.user);
      syncUserProfileToLocal(response.user);
      toast.success('Profile updated successfully');
      return { success: true };
    } catch (error) {
      const message = error.response?.data?.message || 'Update failed';
      toast.error(message);
      return { success: false, error: message };
    }
  };

  const updatePassword = async (currentPassword, newPassword) => {
    try {
      await authService.updatePassword(currentPassword, newPassword);
      toast.success('Password updated successfully');
      return { success: true };
    } catch (error) {
      const message = error.response?.data?.message || 'Password update failed';
      toast.error(message);
      return { success: false, error: message };
    }
  };

  // NEW: Update user role for marketplace feature
  const updateUserRole = async (role) => {
    try {
      const response = await authService.updateRole(role);
      setUser(response.user);
      toast.success(`Role updated to ${role} successfully`);
      return { success: true, user: response.user };
    } catch (error) {
      const message = error.response?.data?.message || 'Role update failed';
      toast.error(message);
      return { success: false, error: message };
    }
  };

  const isAuthenticated = !!token && !!user;

  const value = {
    user,
    token,
    loading,
    isAuthenticated,
    login,
    register,
    verifyRegistrationOtp,
    resendOtp,
    logout,
    setUserData,
    updateUser,
    updatePassword,
    updateUserRole, // Added for marketplace integration
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="spinner"></div>
      </div>
    );
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};