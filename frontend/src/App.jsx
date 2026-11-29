import React, { useState, useEffect, useCallback, Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

// Context Providers
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { LanguageProvider } from './context/LanguageContext';

// Components
import Navbar from './components/common/Navbar';
import Footer from './components/common/Footer';
import PrivateRoute from './components/auth/PrivateRoute';
import ErrorBoundaryWrapper from './components/common/ErrorBoundaryWrapper';
import FloatingChatButton from './components/chatbot/Floatingchatbutton';
import { getApiBaseUrl, getHealthUrl, isCapacitorNative, probeAndSelectReachableHost } from './utils/serverConfig';
import { flushOfflineQueue } from './utils/offlineSyncQueue';

// Pages
import Login from './pages/Login';
import Signup from './pages/Signup';
import ForgotPassword from './pages/ForgotPassword';
import Dashboard from './pages/Dashboard';
import SoilAnalysis from './pages/SoilAnalysis';
import WeatherAdvisory from './pages/WeatherAdvisory';
import IrrigationPlanner from './pages/IrrigationPlanner';
import WaterAnalytics from './pages/WaterAnalytics';
import YieldPrediction from './pages/YieldPrediction';
import Helpdesk from './pages/Helpdesk';
import Profile from './pages/Profile';
import Settings from './pages/Settings';
import Notifications from './pages/Notifications';
import Privacypolicy from './pages/Privacypolicy';
import Termsandconditions from './pages/Termsandconditions';
import Marketplace from './pages/Marketplace';
import GovernmentSchemes from './pages/GovernmentSchemes';
import Community from './pages/Community';
import PlantDiseaseDetection from './pages/PlantDiseaseDetection';

// ── Offline system — lazy loaded so a missing/broken file never crashes the main app
const Offline = lazy(() =>
  import('./pages/Offline').catch(() => ({
    default: () => <OfflineFallback />
  }))
);

function OfflineFallback() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center',
      justifyContent: 'center', background: '#f0fdf4', flexDirection: 'column',
      fontFamily: 'sans-serif', padding: '2rem', textAlign: 'center' }}>
      <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>🌾</div>
      <h2 style={{ color: '#166534', marginBottom: '0.5rem' }}>You are offline</h2>
      <p style={{ color: '#15803d', fontSize: '0.9rem', marginBottom: '1.5rem' }}>
        Server is not reachable. Please check your connection and try again.
      </p>
      <button
        onClick={() => window.location.reload()}
        style={{ marginTop: '1.5rem', padding: '0.75rem 2rem', background: '#16a34a',
          color: 'white', border: 'none', borderRadius: '0.75rem', fontSize: '0.9rem',
          cursor: 'pointer', fontWeight: '600' }}>
        ↻ Retry
      </button>
    </div>
  );
}

class OfflineErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { crashed: false }; }
  static getDerivedStateFromError() { return { crashed: true }; }
  render() {
    if (this.state.crashed) return <OfflineFallback />;
    return this.props.children;
  }
}

const HEALTH_CHECK_INTERVAL = 3000;
const HEALTH_TIMEOUT = 4000;

async function pingBackend() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), HEALTH_TIMEOUT);
    const res = await fetch(getHealthUrl(), {
      method: 'GET',
      headers: {
        'Bypass-Tunnel-Reminder': 'true',
        'localtunnel-bypass-https': 'true',
        'ngrok-skip-browser-warning': 'true'
      },
      signal: controller.signal,
      cache: 'no-store'
    });
    clearTimeout(timer);
    if (res.ok) return true;
  } catch {
    if (isCapacitorNative()) {
      const host = await probeAndSelectReachableHost();
      if (host) return true;
    }
    // Fallthrough to browser online state when backend health check times out
  }
  return typeof navigator !== 'undefined' ? navigator.onLine : true;
}

function App() {
  const [isOnline, setIsOnline]     = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [isRetrying, setIsRetrying] = useState(false);
  const [backOnline, setBackOnline] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function checkStatus() {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (!cancelled) setIsOnline(false);
        return;
      }
      const online = await pingBackend();
      if (!cancelled) setIsOnline(online);
    }

    checkStatus();

    const handleOffline = () => {
      if (!cancelled) setIsOnline(false);
    };

    const handleOnline = async () => {
      const online = await pingBackend();
      if (!cancelled) {
        setIsOnline(online);
        if (online) {
          flushOfflineQueue().catch(() => {});
          setBackOnline(true);
          setTimeout(() => window.location.reload(), 1500);
        }
      }
    };
    flushOfflineQueue().catch(() => {});

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    const interval = setInterval(async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (!cancelled) setIsOnline(false);
        return;
      }
      const online = await pingBackend();
      if (cancelled) return;

      setIsOnline(prev => {
        if (!prev && online) {
          setBackOnline(true);
          setTimeout(() => window.location.reload(), 2000);
        }
        return online;
      });
    }, HEALTH_CHECK_INTERVAL);

    return () => {
      cancelled = true;
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      clearInterval(interval);
    };
  }, []);

  const handleRetry = useCallback(async () => {
    setIsRetrying(true);
    const online = await pingBackend();
    setIsRetrying(false);
    setIsOnline(online);
    if (online) {
      setBackOnline(true);
      setTimeout(() => window.location.reload(), 1500);
    }
  }, []);

  if (isOnline === null) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center',
        justifyContent: 'center', background: '#f0fdf4', flexDirection: 'column',
        fontFamily: 'sans-serif', textAlign: 'center' }}>
        <style dangerouslySetInnerHTML={{ __html: "@keyframes _kspin { to { transform: rotate(360deg); } } ._kspin { animation: _kspin 0.8s linear infinite; }" }} />
        <div className="_kspin" style={{ width: 52, height: 52, borderRadius: '50%',
          border: '4px solid #bbf7d0', borderTopColor: '#16a34a', marginBottom: 16 }} />
        <p style={{ color: '#15803d', fontWeight: 600, fontSize: '0.9rem', margin: 0 }}>
          Connecting to server…
        </p>
      </div>
    );
  }

  if (!isOnline) {
    return (
      <OfflineErrorBoundary>
        <Suspense fallback={<OfflineFallback />}>
          <Offline
            onRetry={handleRetry}
            isRetrying={isRetrying}
            isBackOnline={backOnline}
          />
        </Suspense>
      </OfflineErrorBoundary>
    );
  }

  return (
    <LanguageProvider>
      <ErrorBoundaryWrapper>
        <AuthProvider>
          <ThemeProvider>
            <Router>
              <div className="min-h-screen bg-gray-50 flex flex-col relative">
                <AppContent />
                <ToastContainer
                  position="top-right"
                  autoClose={3000}
                  hideProgressBar={false}
                  newestOnTop={true}
                  closeOnClick
                  rtl={false}
                  pauseOnFocusLoss
                  draggable
                  pauseOnHover
                  theme="light"
                />
              </div>
            </Router>
          </ThemeProvider>
        </AuthProvider>
      </ErrorBoundaryWrapper>
    </LanguageProvider>
  );
}

function AppContent() {
  return (
    <Routes>
      <Route path="/login"  element={<Login />}  />
      <Route path="/signup" element={<Signup />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />

      <Route
        path="/*"
        element={
          <PrivateRoute>
            <MainLayout />
          </PrivateRoute>
        }
      />
    </Routes>
  );
}

function FeatureDisabledNotice({ name }) {
  return (
    <div className="max-w-lg mx-auto mt-16 bg-white border border-amber-200 rounded-2xl p-8 text-center shadow-sm">
      <div className="text-4xl mb-3">🛠️</div>
      <h2 className="text-xl font-bold text-gray-800 mb-2">{name} is temporarily unavailable</h2>
      <p className="text-sm text-gray-600">
        This feature has been temporarily paused by the AgriSathi administrator. Please check back later.
      </p>
    </div>
  );
}

function MainLayout() {
  const [platformConfig, setPlatformConfig] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const loadConfig = async () => {
      try {
        const res = await fetch(`${getApiBaseUrl()}/admin/public-config`, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (!cancelled && data?.config) setPlatformConfig(data.config);
        }
      } catch (_) {}
    };
    loadConfig();
    const timer = setInterval(loadConfig, 30000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  if (platformConfig?.maintenanceMode?.enabled) {
    return (
      <div className="min-h-screen bg-emerald-50 flex items-center justify-center p-6">
        <div className="max-w-md bg-white border border-emerald-200 rounded-2xl p-8 text-center shadow-lg">
          <div className="text-5xl mb-4">🌾</div>
          <h1 className="text-2xl font-bold text-emerald-900 mb-2">AgriSathi Maintenance</h1>
          <p className="text-sm text-gray-600">
            {platformConfig.maintenanceMode.message || 'AgriSathi is currently undergoing scheduled maintenance. Please check back shortly.'}
          </p>
        </div>
      </div>
    );
  }

  const features = platformConfig?.features || {};
  const announcement = platformConfig?.announcement;
  const isFeatureOn = (key) => features[key] !== false;

  const announcementStyle =
    announcement?.severity === 'urgent'
      ? 'bg-red-600 text-white'
      : announcement?.severity === 'warning'
      ? 'bg-amber-500 text-slate-900'
      : 'bg-emerald-700 text-white';

  return (
    <div className="flex flex-col h-screen overflow-hidden relative">
      {announcement?.enabled && announcement?.message && (
        <div className={`${announcementStyle} px-4 py-2 text-xs md:text-sm font-semibold text-center shadow-sm z-40`}>
          {announcement.title ? <span className="font-bold mr-2">📢 {announcement.title}:</span> : '📢 '}
          <span>{announcement.message}</span>
        </div>
      )}
      <Navbar />
      <main className="flex-1 overflow-x-hidden overflow-y-auto bg-gray-50 p-6">
        <Routes>
          <Route path="/"                    element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard"           element={<Dashboard />} />
          <Route path="/plant-doctor"        element={isFeatureOn('plantDoctor') ? <PlantDiseaseDetection /> : <FeatureDisabledNotice name="Plant Doctor" />} />
          <Route path="/soil-analysis"       element={isFeatureOn('soilAnalysis') ? <SoilAnalysis /> : <FeatureDisabledNotice name="Soil Analysis" />} />
          <Route path="/weather"             element={isFeatureOn('weather') ? <WeatherAdvisory /> : <FeatureDisabledNotice name="Weather Advisory" />} />
          <Route path="/irrigation"          element={isFeatureOn('irrigation') ? <IrrigationPlanner /> : <FeatureDisabledNotice name="Irrigation Planner" />} />
          <Route path="/market"              element={isFeatureOn('marketplace') ? <Marketplace /> : <FeatureDisabledNotice name="Marketplace" />} />
          <Route path="/schemes"             element={isFeatureOn('schemes') ? <GovernmentSchemes /> : <FeatureDisabledNotice name="Government Schemes" />} />
          <Route path="/water-analytics"     element={isFeatureOn('waterAnalytics') ? <WaterAnalytics /> : <FeatureDisabledNotice name="Water Analytics" />} />
          <Route path="/yield-prediction"    element={isFeatureOn('yieldPrediction') ? <YieldPrediction /> : <FeatureDisabledNotice name="Yield Prediction" />} />
          <Route path="/helpdesk"            element={<Helpdesk />} />
          <Route path="/profile"             element={<Profile />} />
          <Route path="/settings"            element={<Settings />} />
          <Route path="/crop-recommendation" element={<Navigate to="/soil-analysis" replace />} />
          <Route path="/register"            element={<Signup />} />
          <Route path="/community"           element={isFeatureOn('community') ? <Community /> : <FeatureDisabledNotice name="Community" />} />
          <Route path="/notifications"       element={<Notifications />} />
          <Route path="/privacy"             element={<Privacypolicy />} />
          <Route path="/terms"              element={<Termsandconditions />} />
          <Route path="/offline"            element={
            <Suspense fallback={<OfflineFallback />}>
              <Offline onRetry={() => window.location.reload()} isRetrying={false} isBackOnline={false} />
            </Suspense>
          } />
          <Route path="*"                    element={<NotFound />} />
        </Routes>
      </main>
      <Footer />
      {/* Global Floating Chatbot Icon rendered across ALL pages */}
      {isFeatureOn('chatbot') && <FloatingChatButton />}
    </div>
  );
}

function NotFound() {
  return (
    <div className="flex items-center justify-center h-full">
      <div className="text-center">
        <h1 className="text-6xl font-bold text-gray-800 mb-4">404</h1>
        <p className="text-xl text-gray-600 mb-8">Page not found</p>
        <a
          href="/dashboard"
          className="inline-block px-6 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
        >
          Go to Dashboard
        </a>
      </div>
    </div>
  );
}

export default App;