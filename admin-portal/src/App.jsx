import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  Users,
  ShoppingBag,
  MessageSquare,
  ThumbsUp,
  ThumbsDown,
  Download,
  CheckCircle,
  XCircle,
  Brain,
  Megaphone,
  Power,
  LogOut,
  RefreshCw,
  Lock,
  Sliders,
  Star,
  AlertTriangle,
} from 'lucide-react';
import {
  CropsCatalogModule,
  AdvisoriesModule,
  KnowledgeBaseModule,
  StaffDirectoryModule,
  ReportsModule,
} from './components/ExtendedModules';

const TOKEN_KEY = 'agrisathi_admin_token';
const API_BASE = (import.meta.env.VITE_API_URL || 'https://agrisathi-backend-juhg.onrender.com/api/v1').replace(/\/$/, '');

async function adminFetch(path, options = {}) {
  const token = localStorage.getItem(TOKEN_KEY);
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };
  const res = await fetch(`${API_BASE}/admin${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || data.message || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

const FEATURE_LABELS = [
  { key: 'chatbot', label: 'AI Chatbot Assistant' },
  { key: 'plantDoctor', label: 'Plant Doctor (Disease Detection)' },
  { key: 'soilAnalysis', label: 'Soil Analysis' },
  { key: 'weather', label: 'Weather Advisory' },
  { key: 'irrigation', label: 'Irrigation Planner' },
  { key: 'waterAnalytics', label: 'Water Analytics' },
  { key: 'yieldPrediction', label: 'Yield Prediction' },
  { key: 'marketplace', label: 'Farmer Marketplace' },
  { key: 'schemes', label: 'Government Schemes' },
  { key: 'community', label: 'Farmer Community' },
];

export default function App() {
  const [adminUser, setAdminUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const [activeTab, setActiveTab] = useState('overview');
  const [toastMsg, setToastMsg] = useState(null);

  const [stats, setStats] = useState({
    totalUsers: 0,
    activeUsers: 0,
    verifiedUsers: 0,
    activeListings: 0,
    totalSchemes: 0,
    totalChats: 0,
    totalFeedback: 0,
    pendingFeedback: 0,
    totalPlatformFeedback: 0,
    openComplaints: 0,
  });
  const [users, setUsers] = useState([]);
  const [feedbackSummary, setFeedbackSummary] = useState({
    total: 0,
    likes: 0,
    dislikes: 0,
    approvalRate: 0,
    pendingReview: 0,
    verifiedCorrections: 0,
  });
  const [feedbackQueue, setFeedbackQueue] = useState([]);
  const [feedbackFilter, setFeedbackFilter] = useState('all');
  const [correctionEdits, setCorrectionEdits] = useState({});

  const [platformData, setPlatformData] = useState({
    dashboardFeedbacks: [],
    complaints: [],
    officerInquiries: [],
    marketFeedbacks: [],
    marketReports: [],
    communityReports: [],
  });
  const [listings, setListings] = useState([]);
  const [schemes, setSchemes] = useState([]);
  const [trends, setTrends] = useState({ dailyRegistrations: [], diseaseByCrop: [], feedbackRatio: { likes: 0, dislikes: 0 }, topMisclassified: [] });
  const [targetedAlerts, setTargetedAlerts] = useState([]);
  const [alertForm, setAlertForm] = useState({ targetType: 'all', targetUser: '', targetDistrict: '', title: '', message: '', severity: 'medium' });
  const [adminsList, setAdminsList] = useState([]);
  const [newAdminForm, setNewAdminForm] = useState({ name: '', email: '', password: '' });
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '' });
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState('all');
  const [selectedUserModal, setSelectedUserModal] = useState(null);
  const [schemeForm, setSchemeForm] = useState({ schemeName: '', department: '', governmentLevel: 'central', state: 'All', description: '', benefit: '', officialPortalUrl: '' });
  const [datasetInfo, setDatasetInfo] = useState({ total: 0, trainCount: 0, valCount: 0, classCount: 0, classes: [], samples: [] });
  const [recentScans, setRecentScans] = useState([]);
  const [selectedScanModal, setSelectedScanModal] = useState(null);
  const [cropsCatalog, setCropsCatalog] = useState([]);
  const [advisoriesList, setAdvisoriesList] = useState([]);
  const [knowledgeDocs, setKnowledgeDocs] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);

  const [config, setConfig] = useState({
    announcement: { enabled: false, title: '', message: '', severity: 'info' },
    maintenanceMode: { enabled: false, message: 'Scheduled maintenance in progress.' },
    features: {
      chatbot: true,
      plantDoctor: true,
      soilAnalysis: true,
      weather: true,
      irrigation: true,
      waterAnalytics: true,
      yieldPrediction: true,
      marketplace: true,
      schemes: true,
      community: true,
    },
  });
  const [savingConfig, setSavingConfig] = useState(false);
  const [rules, setRules] = useState([]);
  const [ruleForm, setRuleForm] = useState({
    cropName: 'potato',
    storageType: 'fresh',
    newly_arrived_days: 5,
    fresh_days: 30,
    aging_days: 60,
    old_after_days: 90,
    source: 'ICAR Guidelines',
  });

  const showToast = (text, type = 'success') => {
    setToastMsg({ text, type });
    setTimeout(() => setToastMsg(null), 4000);
  };

  const loadAllAdminData = useCallback(async (fbFilter = 'all') => {
    const results = await Promise.allSettled([
      adminFetch('/stats'),
      adminFetch('/users'),
      adminFetch('/feedback/summary'),
      adminFetch(`/feedback/queue?status=${encodeURIComponent(fbFilter)}`),
      adminFetch('/platform-feedbacks'),
      adminFetch('/config'),
      adminFetch('/freshness-rules'),
      adminFetch('/market-listings'),
      adminFetch('/schemes'),
      adminFetch('/analytics-trends'),
      adminFetch('/targeted-alerts'),
      adminFetch('/admins'),
      adminFetch('/dataset'),
      adminFetch('/scans'),
      adminFetch('/crops-catalog'),
      adminFetch('/advisories'),
      adminFetch('/knowledge'),
      adminFetch('/staff'),
      adminFetch('/audit-logs'),
    ]);

    const authErr = results.find(
      (r) => r.status === 'rejected' && (r.reason?.status === 401 || r.reason?.status === 403)
    );
    if (authErr) {
      localStorage.removeItem(TOKEN_KEY);
      setAdminUser(null);
      return;
    }

    const [statsR, usersR, fbSumR, fbQR, pfR, cfgR, rulesR, listR, schR, trendsR, alertsR, adminsR, datasetR, scansR, cropsR, advR, knowR, staffR, auditR] = results;
    if (statsR.status === 'fulfilled' && statsR.value?.stats) setStats(statsR.value.stats);
    if (usersR.status === 'fulfilled' && Array.isArray(usersR.value?.users)) setUsers(usersR.value.users);
    if (fbSumR.status === 'fulfilled' && fbSumR.value?.summary) setFeedbackSummary(fbSumR.value.summary);
    if (fbQR.status === 'fulfilled' && Array.isArray(fbQR.value?.items)) setFeedbackQueue(fbQR.value.items);
    if (pfR.status === 'fulfilled' && pfR.value?.data) setPlatformData(pfR.value.data);
    if (cfgR.status === 'fulfilled' && cfgR.value?.config) setConfig(cfgR.value.config);
    if (rulesR.status === 'fulfilled' && Array.isArray(rulesR.value?.data)) setRules(rulesR.value.data);
    if (listR.status === 'fulfilled' && Array.isArray(listR.value?.listings)) setListings(listR.value.listings);
    if (schR.status === 'fulfilled' && Array.isArray(schR.value?.schemes)) setSchemes(schR.value.schemes);
    if (trendsR.status === 'fulfilled' && trendsR.value?.trends) setTrends(trendsR.value.trends);
    if (alertsR.status === 'fulfilled' && Array.isArray(alertsR.value?.alerts)) setTargetedAlerts(alertsR.value.alerts);
    if (adminsR.status === 'fulfilled' && Array.isArray(adminsR.value?.admins)) setAdminsList(adminsR.value.admins);
    if (datasetR?.status === 'fulfilled' && datasetR.value?.status === 'success') setDatasetInfo(datasetR.value);
    if (scansR?.status === 'fulfilled' && Array.isArray(scansR.value?.scans)) setRecentScans(scansR.value.scans);
    if (cropsR?.status === 'fulfilled' && Array.isArray(cropsR.value?.crops)) setCropsCatalog(cropsR.value.crops);
    if (advR?.status === 'fulfilled' && Array.isArray(advR.value?.advisories)) setAdvisoriesList(advR.value.advisories);
    if (knowR?.status === 'fulfilled' && Array.isArray(knowR.value?.documents)) setKnowledgeDocs(knowR.value.documents);
    if (staffR?.status === 'fulfilled' && Array.isArray(staffR.value?.staff)) setStaffList(staffR.value.staff);
    if (auditR?.status === 'fulfilled' && Array.isArray(auditR.value?.logs)) setAuditLogs(auditR.value.logs);

    const firstErr = results.find((r) => r.status === 'rejected');
    if (firstErr) {
      showToast(firstErr.reason?.message || 'Some admin data failed to load', 'error');
    }
  }, []);

  useEffect(() => {
    const verify = async () => {
      const token = localStorage.getItem(TOKEN_KEY);
      if (!token) {
        setCheckingAuth(false);
        return;
      }
      try {
        const res = await adminFetch('/me');
        setAdminUser(res.user);
        await loadAllAdminData('all');
      } catch (_) {
        localStorage.removeItem(TOKEN_KEY);
        setAdminUser(null);
      } finally {
        setCheckingAuth(false);
      }
    };
    verify();
  }, [loadAllAdminData]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError('');
    setLoggingIn(true);
    try {
      const res = await fetch(`${API_BASE}/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail.trim(), password: loginPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token) {
        setLoginError(data.error || 'Authentication failed');
        return;
      }
      localStorage.setItem(TOKEN_KEY, data.token);
      setAdminUser(data.user);
      setLoginPassword('');
      await loadAllAdminData('all');
    } catch (err) {
      setLoginError(err.message || 'Network error');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem(TOKEN_KEY);
    setAdminUser(null);
  };

  const handleSaveConfig = async (e) => {
    if (e) e.preventDefault();
    setSavingConfig(true);
    try {
      const res = await adminFetch('/config', {
        method: 'PUT',
        body: JSON.stringify(config),
      });
      if (res.config) setConfig(res.config);
      showToast('Published! All AgriSathi users will see these changes.');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleToggleUser = async (userId) => {
    try {
      await adminFetch(`/users/${userId}/toggle-active`, { method: 'PATCH' });
      showToast('User account status updated');
      await loadAllAdminData(feedbackFilter);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleReviewFeedback = async (feedbackId, reviewStatus, item) => {
    const edited = correctionEdits[feedbackId] || {};
    const cropSlug = edited.cropSlug ?? item.suggestedCrop ?? item.predictedCrop ?? '';
    const diseaseSlug = edited.diseaseSlug ?? item.suggestedDisease ?? item.predictedDisease ?? '';
    try {
      const resp = await adminFetch(`/feedback/${feedbackId}/review`, {
        method: 'PATCH',
        body: JSON.stringify({
          reviewStatus,
          cropSlug,
          diseaseSlug,
          reviewerNotes:
            reviewStatus === 'rejected'
              ? 'Rejected by Administrator'
              : `Verified & Auto-Learned (${cropSlug || 'plant'} / ${diseaseSlug || 'verified'})`,
        }),
      });
      showToast(
        reviewStatus === 'rejected'
          ? 'Feedback rejected'
          : `Verified! Model learned & saved to dataset (${resp.datasetSample?.relativePath || 'approved_dataset'})`
      );
      await loadAllAdminData(feedbackFilter);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleUpdateTicket = async (ticketId, status) => {
    try {
      await adminFetch(`/platform-feedbacks/${ticketId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      showToast(`Ticket marked as ${status}`);
      await loadAllAdminData(feedbackFilter);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleModerateListing = async (listingId, status) => {
    try {
      await adminFetch(`/market-listings/${listingId}/moderate`, {
        method: 'PUT',
        body: JSON.stringify({ status, moderationNotes: `Set to ${status} by Admin` }),
      });
      showToast(`Listing updated to ${status}`);
      await loadAllAdminData(feedbackFilter);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleVerifyScheme = async (schemeId) => {
    try {
      await adminFetch(`/schemes/${schemeId}/verify`, { method: 'PUT' });
      showToast('Scheme verified & published');
      await loadAllAdminData(feedbackFilter);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleExportTraining = async () => {
    try {
      const data = await adminFetch('/feedback/export-training');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `agrisathi-verified-training-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Exported ${data.count || 0} verified records`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleSaveRule = async (e) => {
    e.preventDefault();
    try {
      await adminFetch('/freshness-rules', {
        method: 'POST',
        body: JSON.stringify(ruleForm),
      });
      showToast('Freshness rule saved');
      await loadAllAdminData(feedbackFilter);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleSendTargetedAlert = async (e) => {
    e.preventDefault();
    try {
      await adminFetch('/targeted-alerts', {
        method: 'POST',
        body: JSON.stringify(alertForm),
      });
      showToast('Targeted notification sent!');
      setAlertForm({ targetType: 'all', targetUser: '', targetDistrict: '', title: '', message: '', severity: 'medium' });
      await loadAllAdminData(feedbackFilter);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleCreateScheme = async (e) => {
    e.preventDefault();
    try {
      await adminFetch('/schemes', {
        method: 'POST',
        body: JSON.stringify(schemeForm),
      });
      showToast('Government scheme created & published');
      setSchemeForm({ schemeName: '', department: '', governmentLevel: 'central', state: 'All', description: '', benefit: '', officialPortalUrl: '' });
      await loadAllAdminData(feedbackFilter);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDeleteScheme = async (id) => {
    try {
      await adminFetch(`/schemes/${id}`, { method: 'DELETE' });
      showToast('Scheme deleted');
      await loadAllAdminData(feedbackFilter);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleChangeAdminPassword = async (e) => {
    e.preventDefault();
    try {
      await adminFetch('/change-password', {
        method: 'POST',
        body: JSON.stringify(passwordForm),
      });
      showToast('Admin password updated successfully');
      setPasswordForm({ currentPassword: '', newPassword: '' });
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleCreateAdmin = async (e) => {
    e.preventDefault();
    try {
      await adminFetch('/admins', {
        method: 'POST',
        body: JSON.stringify(newAdminForm),
      });
      showToast('New admin account created');
      setNewAdminForm({ name: '', email: '', password: '' });
      await loadAllAdminData(feedbackFilter);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-300">
        Verifying admin session...
      </div>
    );
  }

  if (!adminUser) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 p-4">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-8 shadow-2xl">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-12 h-12 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center">
              <Lock className="w-6 h-6 text-emerald-400" />
            </div>
            <div>
              <h1 className="text-xl font-black text-white">AgriSathi Admin Portal</h1>
              <p className="text-xs text-slate-400">Authorized Administrators Only</p>
            </div>
          </div>

          {loginError && (
            <div className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-semibold">
              {loginError}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">Admin Email</label>
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="admin@agrisathi.com"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">Password</label>
              <input
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <button
              type="submit"
              disabled={loggingIn}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm transition disabled:opacity-60"
            >
              {loggingIn ? 'Signing in...' : 'Sign In to Admin Portal'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {toastMsg && (
        <div
          className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-xl text-xs font-bold shadow-xl border ${
            toastMsg.type === 'error'
              ? 'bg-rose-900/95 border-rose-500 text-rose-100'
              : 'bg-emerald-900/95 border-emerald-500 text-emerald-100'
          }`}
        >
          {toastMsg.text}
        </div>
      )}

      {/* Top Header */}
      <header className="bg-slate-900 border-b border-slate-800 px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <ShieldCheck className="w-7 h-7 text-emerald-400" />
          <div>
            <h1 className="text-lg font-black text-white">AgriSathi Admin Control Center</h1>
            <p className="text-xs text-slate-400">Signed in as {adminUser.email}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => loadAllAdminData(feedbackFilter)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          <button
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/40 text-rose-300 border border-rose-500/30 text-xs font-semibold"
          >
            <LogOut className="w-3.5 h-3.5" /> Logout
          </button>
        </div>
      </header>

      <div className="max-w-7xl mx-auto p-6 space-y-6">
        {/* Separated Admin Tabs */}
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'overview', label: '📊 Overview' },
            { id: 'controls', label: '🎛️ App Controls & Broadcast' },
            { id: 'ai_feedback', label: `🧠 Chatbot AI Feedback (${feedbackSummary.total || 0})` },
            { id: 'dashboard_feedback', label: `⭐ Dashboard & Market Feedback (${platformData.dashboardFeedbacks.length + platformData.marketFeedbacks.length})` },
            { id: 'complaints', label: `🚨 Complaints & Reports (${platformData.complaints.length + platformData.officerInquiries.length + platformData.marketReports.length + platformData.communityReports.length})` },
            { id: 'users', label: `👥 Users (${users.length})` },
            { id: 'moderation', label: `🛒 Listings & Schemes (${listings.length})` },
            { id: 'crops_catalog', label: `🌱 Crops & Diseases (${cropsCatalog.length})` },
            { id: 'advisories', label: `📢 Advisories (${advisoriesList.length})` },
            { id: 'knowledge', label: `📚 Knowledge Base (${knowledgeDocs.length})` },
            { id: 'reports', label: `📑 Reports & Logs` },
            { id: 'staff', label: `🧑‍💼 Team Directory (${staffList.length})` },
            { id: 'rules', label: '⚙️ Freshness Rules' },
            { id: 'security', label: '🔐 Security & Admins' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                activeTab === tab.id
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Overview Tab + Real-Time Charts */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl">
                <Users className="w-6 h-6 text-emerald-400 mb-2" />
                <div className="text-xs text-slate-400">Total Active Users</div>
                <div className="text-3xl font-black text-white mt-1">{stats.activeUsers}</div>
                <div className="text-[11px] text-slate-500 mt-1">of {stats.totalUsers} registered ({stats.verifiedUsers} verified)</div>
              </div>
              <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl">
                <MessageSquare className="w-6 h-6 text-sky-400 mb-2" />
                <div className="text-xs text-slate-400">Chatbot Sessions</div>
                <div className="text-3xl font-black text-white mt-1">{stats.totalChats}</div>
              </div>
              <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl">
                <Brain className="w-6 h-6 text-purple-400 mb-2" />
                <div className="text-xs text-slate-400">AI Disease Feedback</div>
                <div className="text-3xl font-black text-white mt-1">{stats.totalFeedback}</div>
                <div className="text-[11px] text-amber-400 mt-1">{stats.pendingFeedback} pending review</div>
              </div>
              <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl">
                <Star className="w-6 h-6 text-amber-400 mb-2" />
                <div className="text-xs text-slate-400">Dashboard Feedback</div>
                <div className="text-3xl font-black text-white mt-1">{stats.totalPlatformFeedback || 0}</div>
              </div>
              <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl">
                <AlertTriangle className="w-6 h-6 text-rose-400 mb-2" />
                <div className="text-xs text-slate-400">Open Complaints</div>
                <div className="text-3xl font-black text-rose-300 mt-1">{stats.openComplaints || 0}</div>
              </div>
            </div>

            {/* Real-Time Charts */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl space-y-3">
                <h3 className="text-xs font-bold text-slate-300 uppercase">📈 Daily Registrations (Last 7 Days)</h3>
                <div className="flex items-end gap-2 h-32 pt-4">
                  {(trends.dailyRegistrations || []).map((d) => {
                    const maxC = Math.max(1, ...(trends.dailyRegistrations || []).map((x) => x.count));
                    const pct = Math.max(8, Math.round((d.count / maxC) * 100));
                    return (
                      <div key={d.date} className="flex-1 flex flex-col items-center gap-1">
                        <span className="text-[10px] font-bold text-emerald-300">{d.count}</span>
                        <div className="w-full bg-emerald-500/80 rounded-t-md" style={{ height: `${pct}%` }} />
                        <span className="text-[10px] text-slate-500">{d.date}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl space-y-3">
                <h3 className="text-xs font-bold text-slate-300 uppercase">🌿 Disease Detections by Crop</h3>
                {(trends.diseaseByCrop || []).length === 0 ? (
                  <p className="text-xs text-slate-500">No crop feedback data yet.</p>
                ) : (
                  <div className="space-y-2">
                    {trends.diseaseByCrop.map((c) => {
                      const maxC = Math.max(1, ...trends.diseaseByCrop.map((x) => x.count));
                      return (
                        <div key={c.crop} className="text-xs space-y-1">
                          <div className="flex justify-between">
                            <span className="capitalize text-slate-200">{c.crop}</span>
                            <span className="font-bold text-sky-300">{c.count}</span>
                          </div>
                          <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                            <div className="bg-sky-500 h-full rounded-full" style={{ width: `${Math.round((c.count / maxC) * 100)}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl space-y-3">
                <h3 className="text-xs font-bold text-slate-300 uppercase">👍 Like vs 👎 Dislike & Top Issues</h3>
                <div className="flex items-center gap-3 text-xs">
                  <span className="text-emerald-300 font-bold">Likes: {trends.feedbackRatio?.likes || 0}</span>
                  <span className="text-rose-300 font-bold">Dislikes: {trends.feedbackRatio?.dislikes || 0}</span>
                </div>
                <div className="w-full h-3 bg-slate-800 rounded-full overflow-hidden flex">
                  {(() => {
                    const l = trends.feedbackRatio?.likes || 0;
                    const dl = trends.feedbackRatio?.dislikes || 0;
                    const tot = Math.max(1, l + dl);
                    return (
                      <>
                        <div className="bg-emerald-500 h-full" style={{ width: `${Math.round((l / tot) * 100)}%` }} />
                        <div className="bg-rose-500 h-full" style={{ width: `${Math.round((dl / tot) * 100)}%` }} />
                      </>
                    );
                  })()}
                </div>
                <div className="pt-2 space-y-1">
                  <div className="text-[11px] font-bold text-amber-300">Top Disliked Predictions:</div>
                  {(trends.topMisclassified || []).length === 0 ? (
                    <div className="text-xs text-slate-500">None reported.</div>
                  ) : (
                    trends.topMisclassified.map((m, idx) => (
                      <div key={idx} className="text-xs text-slate-300 flex justify-between">
                        <span>{m.crop} — {m.disease}</span>
                        <span className="text-rose-300 font-bold">{m.count}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Live Platform Controls + Targeted Alerts Tab */}
        {activeTab === 'controls' && (
          <div className="space-y-6">
            <form onSubmit={handleSaveConfig} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-base flex items-center gap-2 text-white">
                  <Megaphone className="w-5 h-5 text-amber-400" />
                  Global Announcement (Visible to All Users)
                </h2>
                <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(config.announcement?.enabled)}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        announcement: { ...config.announcement, enabled: e.target.checked },
                      })
                    }
                  />
                  Show Banner
                </label>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-400 mb-1">Banner Title</label>
                <input
                  type="text"
                  value={config.announcement?.title || ''}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      announcement: { ...config.announcement, title: e.target.value },
                    })
                  }
                  placeholder="e.g., Weather Alert / New Feature"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-400 mb-1">Announcement Message</label>
                <textarea
                  rows={3}
                  value={config.announcement?.message || ''}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      announcement: { ...config.announcement, message: e.target.value },
                    })
                  }
                  placeholder="This message will appear at the top of AgriSathi for every user..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-400 mb-1">Severity</label>
                <select
                  value={config.announcement?.severity || 'info'}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      announcement: { ...config.announcement, severity: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                >
                  <option value="info">Info (Green)</option>
                  <option value="warning">Warning (Amber)</option>
                  <option value="urgent">Urgent (Red)</option>
                </select>
              </div>

              <div className="pt-4 border-t border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold flex items-center gap-2 text-rose-300">
                    <Power className="w-4 h-4" /> Maintenance Mode
                  </span>
                  <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(config.maintenanceMode?.enabled)}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          maintenanceMode: { ...config.maintenanceMode, enabled: e.target.checked },
                        })
                      }
                    />
                    Pause Main Site
                  </label>
                </div>
                <input
                  type="text"
                  value={config.maintenanceMode?.message || ''}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      maintenanceMode: { ...config.maintenanceMode, message: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-4">
              <h2 className="font-bold text-base flex items-center gap-2 text-white">
                <Sliders className="w-5 h-5 text-emerald-400" />
                AgriSathi Module Controls
              </h2>
              <p className="text-xs text-slate-400">
                Enable or pause any module across the live AgriSathi platform for all users.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {FEATURE_LABELS.map((f) => {
                  const enabled = config.features?.[f.key] !== false;
                  return (
                    <label
                      key={f.key}
                      className={`flex items-center justify-between p-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                        enabled
                          ? 'bg-emerald-950/40 border-emerald-700/50 text-emerald-200'
                          : 'bg-slate-950 border-slate-800 text-slate-500'
                      }`}
                    >
                      <span>{f.label}</span>
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            features: { ...(config.features || {}), [f.key]: e.target.checked },
                          })
                        }
                      />
                    </label>
                  );
                })}
              </div>
              <button
                type="submit"
                disabled={savingConfig}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-lg"
              >
                {savingConfig ? 'Publishing...' : 'Publish Changes to All AgriSathi Users'}
              </button>
            </div>
          </form>

          {/* Targeted Notifications to Specific Farmers / Districts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={handleSendTargetedAlert} className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-3 text-xs">
              <h2 className="font-bold text-base text-white">🎯 Send Targeted Notification to Farmers</h2>
              <select value={alertForm.targetType} onChange={(e) => setAlertForm({ ...alertForm, targetType: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
                <option value="all">All Farmers</option>
                <option value="district">Specific District / City</option>
                <option value="user">Specific Farmer</option>
              </select>
              {alertForm.targetType === 'district' && (
                <input type="text" required placeholder="e.g., North 24 Parganas, Barasat" value={alertForm.targetDistrict} onChange={(e) => setAlertForm({ ...alertForm, targetDistrict: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
              )}
              {alertForm.targetType === 'user' && (
                <select required value={alertForm.targetUser} onChange={(e) => setAlertForm({ ...alertForm, targetUser: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
                  <option value="">Select Farmer...</option>
                  {users.map((u) => (
                    <option key={u._id} value={u._id}>{u.name} ({u.email})</option>
                  ))}
                </select>
              )}
              <input type="text" required placeholder="Alert Title" value={alertForm.title} onChange={(e) => setAlertForm({ ...alertForm, title: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
              <textarea rows={2} required placeholder="Alert Message" value={alertForm.message} onChange={(e) => setAlertForm({ ...alertForm, message: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
              <select value={alertForm.severity} onChange={(e) => setAlertForm({ ...alertForm, severity: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High (Urgent)</option>
              </select>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold">Send Targeted Alert</button>
            </form>

            <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-3 text-xs">
              <h3 className="font-bold text-sm text-white">Recent Targeted Alerts ({targetedAlerts.length})</h3>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {targetedAlerts.map((a) => (
                  <div key={a._id} className="bg-slate-950 border border-slate-800 p-3 rounded-xl">
                    <div className="flex justify-between font-bold text-white">
                      <span>{a.title}</span>
                      <span className="text-amber-300 uppercase text-[10px]">{a.targetType}{a.targetDistrict ? `: ${a.targetDistrict}` : ''}</span>
                    </div>
                    <p className="text-slate-400 mt-1">{a.message}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
        )}

        {/* Chatbot AI Feedback & Auto-Learning Tab */}
        {activeTab === 'ai_feedback' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl">
                <div className="text-xs text-slate-400">Total</div>
                <div className="text-2xl font-black">{feedbackSummary.total}</div>
              </div>
              <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl">
                <div className="text-xs text-emerald-400 flex items-center gap-1"><ThumbsUp className="w-3.5 h-3.5" /> Likes</div>
                <div className="text-2xl font-black text-emerald-300">{feedbackSummary.likes}</div>
              </div>
              <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl">
                <div className="text-xs text-rose-400 flex items-center gap-1"><ThumbsDown className="w-3.5 h-3.5" /> Dislikes</div>
                <div className="text-2xl font-black text-rose-300">{feedbackSummary.dislikes}</div>
              </div>
              <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl">
                <div className="text-xs text-amber-400">Pending Review</div>
                <div className="text-2xl font-black text-amber-300">{feedbackSummary.pendingReview}</div>
              </div>
              <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl">
                <div className="text-xs text-purple-300">Approval Rate</div>
                <div className="text-2xl font-black text-purple-200">{feedbackSummary.approvalRate || 0}%</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 border border-slate-800 p-4 rounded-2xl">
              <div className="flex flex-wrap gap-2">
                {['all', 'pending_review', 'verified_correct', 'verified_correction', 'rejected'].map((st) => (
                  <button
                    key={st}
                    onClick={() => {
                      setFeedbackFilter(st);
                      loadAllAdminData(st);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize ${
                      feedbackFilter === st ? 'bg-emerald-600 text-white' : 'bg-slate-950 text-slate-400'
                    }`}
                  >
                    {st.replace('_', ' ')}
                  </button>
                ))}
              </div>
              <button
                onClick={handleExportTraining}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
              >
                <Download className="w-4 h-4" /> Export Verified Training Data
              </button>
            </div>

            {feedbackQueue.length === 0 ? (
              <div className="bg-slate-900 border border-slate-800 p-8 rounded-2xl text-center text-slate-400 text-sm">
                No feedback records found for this filter yet.
              </div>
            ) : (
              feedbackQueue.map((item) => {
                const isPending = item.reviewStatus === 'pending_review';
                const editVals = correctionEdits[item._id] || {};
                return (
                  <div key={item._id} className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className={`px-2.5 py-0.5 rounded-full font-bold ${item.rating === 'like' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'}`}>
                          {item.rating === 'like' ? '👍 Like' : '👎 Dislike'}
                        </span>
                        <span className="font-semibold text-white">{item.user?.name || 'Farmer'} ({item.user?.email || 'N/A'})</span>
                        <span className="text-slate-500">{new Date(item.createdAt).toLocaleString()}</span>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full border font-bold ${
                          item.reviewStatus === 'pending_review'
                            ? 'bg-amber-950 text-amber-300 border-amber-700'
                            : item.reviewStatus === 'rejected'
                            ? 'bg-rose-950 text-rose-300 border-rose-700'
                            : 'bg-emerald-950 text-emerald-300 border-emerald-700'
                        }`}
                      >
                        {item.reviewStatus === 'pending_review'
                          ? 'Pending Review'
                          : item.reviewStatus === 'rejected'
                          ? '❌ Rejected'
                          : '✅ Auto-Learned & Verified'}
                      </span>
                    </div>

                    {(item.predictedCrop || item.predictedDisease) && (
                      <div className="text-xs text-slate-300">
                        <strong className="text-purple-300">Model Prediction:</strong> {item.predictedCrop || 'N/A'} — {item.predictedDisease || item.predictedOutcome || 'N/A'}
                        {item.predictedConfidence != null ? ` (${(Number(item.predictedConfidence) * 100).toFixed(1)}%)` : ''}
                      </div>
                    )}

                    {item.imageSha256 && (
                      <div className="flex items-center gap-3">
                        <img
                          src={`${API_BASE}/plant-disease/image/${item.imageSha256}`}
                          alt="Uploaded plant"
                          onError={(e) => { e.currentTarget.style.display = 'none'; }}
                          className="w-20 h-20 object-cover rounded-xl border border-slate-700 bg-slate-950 shrink-0"
                        />
                        <div className="text-[11px] text-slate-400">
                          Uploaded plant photo for expert verification
                        </div>
                      </div>
                    )}

                    {item.feedbackText && (
                      <div className="text-xs bg-slate-950 border border-slate-800 rounded-xl p-3 text-slate-200">
                        <strong className="text-amber-300">Farmer Note:</strong> {item.feedbackText}
                        {item.suggestedDisease && <div className="mt-1 text-emerald-300"><strong>Farmer Suggested Label:</strong> {item.suggestedDisease}</div>}
                      </div>
                    )}

                    {!isPending && item.verifiedLabel?.diseaseSlug && (
                      <div className="text-xs text-emerald-300 bg-emerald-950/30 border border-emerald-800/40 rounded-xl px-3 py-2">
                        <strong>Verified Learned Answer:</strong> {item.verifiedLabel.cropSlug || item.predictedCrop} — {item.verifiedLabel.diseaseSlug}
                      </div>
                    )}

                    {/* Only show Verify / Reject controls while pending_review */}
                    {isPending && (
                      <div className="pt-2 space-y-2 border-t border-slate-800">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          <input
                            type="text"
                            placeholder="Verified Crop / Plant (e.g., tomato)"
                            value={editVals.cropSlug ?? item.suggestedCrop ?? item.predictedCrop ?? ''}
                            onChange={(e) =>
                              setCorrectionEdits({
                                ...correctionEdits,
                                [item._id]: { ...editVals, cropSlug: e.target.value },
                              })
                            }
                            className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                          />
                          <input
                            type="text"
                            placeholder="Verified Disease / Healthy (e.g., Early Blight)"
                            value={editVals.diseaseSlug ?? item.suggestedDisease ?? item.predictedDisease ?? ''}
                            onChange={(e) =>
                              setCorrectionEdits({
                                ...correctionEdits,
                                [item._id]: { ...editVals, diseaseSlug: e.target.value },
                              })
                            }
                            className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                          />
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button onClick={() => handleReviewFeedback(item._id, 'verified_correct', item)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/40 text-emerald-300 text-xs font-bold border border-emerald-500/30">
                            <CheckCircle className="w-3.5 h-3.5" /> Verify Correct
                          </button>
                          <button onClick={() => handleReviewFeedback(item._id, 'verified_correction', item)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600/20 hover:bg-amber-600/40 text-amber-300 text-xs font-bold border border-amber-500/30">
                            <Brain className="w-3.5 h-3.5" /> Verify Correction & Auto-Learn
                          </button>
                          <button onClick={() => handleReviewFeedback(item._id, 'rejected', item)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/40 text-rose-300 text-xs font-bold border border-rose-500/30">
                            <XCircle className="w-3.5 h-3.5" /> Reject
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {/* Expanded Approved Training Dataset */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-black text-emerald-300 uppercase tracking-wider">
                    Expanded Training Dataset ({datasetInfo.total || 0} samples)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Format: <code className="text-slate-200">{datasetInfo.format || 'plantguard-imagefolder-v1'}</code> • Train: {datasetInfo.trainCount || 0} • Val: {datasetInfo.valCount || 0} • Classes: {datasetInfo.classCount || 0}
                  </p>
                </div>
              </div>
              {(datasetInfo.samples || []).length === 0 ? (
                <div className="text-xs text-slate-400">No approved dataset samples yet. Verify feedback above to expand the dataset.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="py-2 pr-3">Sample ID</th>
                        <th className="py-2 pr-3">Split</th>
                        <th className="py-2 pr-3">Approved Label</th>
                        <th className="py-2 pr-3">Dataset Path</th>
                        <th className="py-2 pr-3">Photo</th>
                        <th className="py-2">ML Sync</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {datasetInfo.samples.map((s) => (
                        <tr key={s._id || s.sampleId}>
                          <td className="py-2 pr-3 font-mono text-slate-200">{s.sampleId}</td>
                          <td className="py-2 pr-3 uppercase font-bold text-cyan-300">{s.split}</td>
                          <td className="py-2 pr-3 text-emerald-300 font-semibold">{s.cropLabel} / {s.diseaseLabel}</td>
                          <td className="py-2 pr-3 font-mono text-slate-400">{s.relativePath}</td>
                          <td className="py-2 pr-3">{s.hasImage ? <span className="text-emerald-400 font-bold">Stored</span> : <span className="text-amber-400">Label only</span>}</td>
                          <td className="py-2">{s.syncedToMl ? <span className="text-emerald-400 font-bold">Active</span> : <span className="text-slate-400">DB</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Recent Disease Scans from Plant Doctor & Chatbot */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-black text-cyan-300 uppercase tracking-wider">
                    Recent Disease Scans ({recentScans.length})
                  </h3>
                  <p className="text-xs text-slate-400">
                    All crop &amp; disease detections performed by farmers across Plant Doctor and Chatbot.
                  </p>
                </div>
              </div>
              {recentScans.length === 0 ? (
                <div className="text-xs text-slate-400">No disease scans recorded yet.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="py-2 pr-3">Farmer</th>
                        <th className="py-2 pr-3">Crop</th>
                        <th className="py-2 pr-3">Detected Disease / Outcome</th>
                        <th className="py-2 pr-3">Confidence</th>
                        <th className="py-2 pr-3">Source</th>
                        <th className="py-2">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {recentScans.slice(0, 50).map((sc) => (
                        <tr key={sc._id || sc.requestId}>
                          <td className="py-2 pr-3 text-slate-200">{sc.user?.name || sc.user?.email || 'Farmer'}</td>
                          <td className="py-2 pr-3 font-semibold text-emerald-300 capitalize">{sc.cropName || sc.cropSlug || '-'}</td>
                          <td className="py-2 pr-3 text-amber-200">{sc.diseaseName || sc.diseaseSlug || sc.pipelineOutcome}</td>
                          <td className="py-2 pr-3">{sc.confidence != null ? `${(Number(sc.confidence) * 100).toFixed(1)}%` : '-'}</td>
                          <td className="py-2 pr-3 text-cyan-300">{sc.learnedFromFeedback ? 'Learned Model' : sc.source}</td>
                          <td className="py-2 pr-3 text-slate-400">{sc.createdAt ? new Date(sc.createdAt).toLocaleString() : '-'}</td>
                          <td className="py-2">
                            <button
                              type="button"
                              onClick={() => setSelectedScanModal(sc)}
                              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 font-semibold"
                            >
                              Full Info
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Dashboard & Market Feedback Section */}
        {activeTab === 'dashboard_feedback' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-3">
              <h2 className="text-sm font-black text-amber-300 uppercase tracking-wider">⭐ Dashboard Farmer Feedback ({platformData.dashboardFeedbacks.length})</h2>
              {platformData.dashboardFeedbacks.length === 0 ? (
                <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl text-xs text-slate-400">No dashboard feedbacks submitted yet.</div>
              ) : (
                platformData.dashboardFeedbacks.map((f) => (
                  <div key={f._id} className="bg-slate-900 border border-slate-800 p-4 rounded-2xl space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white">{f.user?.name || f.name || 'Farmer'} {f.email ? `(${f.email})` : ''}</span>
                      <span className="text-amber-400 font-black">{'★'.repeat(f.rating || 0)} ({f.rating}/5)</span>
                    </div>
                    {f.categories?.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {f.categories.map((c, i) => (
                          <span key={i} className="px-2 py-0.5 rounded-full bg-slate-800 text-emerald-300 text-[10px] font-semibold">{c}</span>
                        ))}
                      </div>
                    )}
                    {f.message && <p className="text-slate-300 bg-slate-950 p-2.5 rounded-xl border border-slate-800">{f.message}</p>}
                    <div className="text-[11px] text-slate-500">{new Date(f.createdAt).toLocaleString()}</div>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-3">
              <h2 className="text-sm font-black text-emerald-300 uppercase tracking-wider">🛒 Marketplace Buyer Feedback ({platformData.marketFeedbacks.length})</h2>
              {platformData.marketFeedbacks.length === 0 ? (
                <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl text-xs text-slate-400">No marketplace feedbacks submitted yet.</div>
              ) : (
                platformData.marketFeedbacks.map((mf) => (
                  <div key={mf._id} className="bg-slate-900 border border-slate-800 p-4 rounded-2xl space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white">{mf.buyerName || mf.buyer?.name || 'Buyer'} — {mf.listing?.title || mf.listing?.cropType || 'Listing'}</span>
                      <span className="text-amber-400 font-black">{'★'.repeat(mf.rating || 0)} ({mf.rating}/5)</span>
                    </div>
                    <p className="text-slate-300 bg-slate-950 p-2.5 rounded-xl border border-slate-800">{mf.comment}</p>
                    <div className="text-[11px] text-slate-500">{new Date(mf.createdAt).toLocaleString()}</div>
                  </div>
                ))
              )}
            </div>

            {/* Recent Disease Scans from Plant Doctor & Chatbot */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-black text-cyan-300 uppercase tracking-wider">
                    Recent Disease Scans ({recentScans.length})
                  </h3>
                  <p className="text-xs text-slate-400">
                    All crop &amp; disease detections performed by farmers across Plant Doctor and Chatbot.
                  </p>
                </div>
              </div>
              {recentScans.length === 0 ? (
                <div className="text-xs text-slate-400">No disease scans recorded yet.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="py-2 pr-3">Farmer</th>
                        <th className="py-2 pr-3">Crop</th>
                        <th className="py-2 pr-3">Detected Disease / Outcome</th>
                        <th className="py-2 pr-3">Confidence</th>
                        <th className="py-2 pr-3">Source</th>
                        <th className="py-2">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {recentScans.slice(0, 50).map((sc) => (
                        <tr key={sc._id || sc.requestId}>
                          <td className="py-2 pr-3 text-slate-200">{sc.user?.name || sc.user?.email || 'Farmer'}</td>
                          <td className="py-2 pr-3 font-semibold text-emerald-300 capitalize">{sc.cropName || sc.cropSlug || '-'}</td>
                          <td className="py-2 pr-3 text-amber-200">{sc.diseaseName || sc.diseaseSlug || sc.pipelineOutcome}</td>
                          <td className="py-2 pr-3">{sc.confidence != null ? `${(Number(sc.confidence) * 100).toFixed(1)}%` : '-'}</td>
                          <td className="py-2 pr-3 text-cyan-300">{sc.learnedFromFeedback ? 'Learned Model' : sc.source}</td>
                          <td className="py-2 pr-3 text-slate-400">{sc.createdAt ? new Date(sc.createdAt).toLocaleString() : '-'}</td>
                          <td className="py-2">
                            <button
                              type="button"
                              onClick={() => setSelectedScanModal(sc)}
                              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 font-semibold"
                            >
                              Full Info
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Complaints & Reports Section */}
        {activeTab === 'complaints' && (
          <div className="space-y-6">
            <div className="space-y-3">
              <h2 className="text-sm font-black text-rose-300 uppercase tracking-wider">🚨 Helpdesk Complaints ({platformData.complaints.length})</h2>
              {platformData.complaints.length === 0 ? (
                <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl text-xs text-slate-400">No complaints filed yet.</div>
              ) : (
                platformData.complaints.map((c) => (
                  <div key={c._id} className="bg-slate-900 border border-slate-800 p-4 rounded-2xl space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-white">{c.name} ({c.email}) — <span className="text-amber-300">{c.category}</span></span>
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-950 border border-slate-700 font-bold uppercase text-[10px]">{c.status}</span>
                    </div>
                    <p className="text-slate-300 bg-slate-950 p-3 rounded-xl border border-slate-800">{c.message}</p>
                    {c.status !== 'resolved' && c.status !== 'dismissed' && (
                      <div className="flex gap-2">
                        <button onClick={() => handleUpdateTicket(c._id, 'in_review')} className="px-3 py-1 rounded-lg bg-amber-600/20 text-amber-300 font-bold">Mark In Review</button>
                        <button onClick={() => handleUpdateTicket(c._id, 'resolved')} className="px-3 py-1 rounded-lg bg-emerald-600/20 text-emerald-300 font-bold">Resolve</button>
                        <button onClick={() => handleUpdateTicket(c._id, 'dismissed')} className="px-3 py-1 rounded-lg bg-rose-600/20 text-rose-300 font-bold">Dismiss</button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="space-y-3">
              <h2 className="text-sm font-black text-sky-300 uppercase tracking-wider">👨‍🌾 Agriculture Officer Inquiries ({platformData.officerInquiries.length})</h2>
              {platformData.officerInquiries.length === 0 ? (
                <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl text-xs text-slate-400">No officer inquiries submitted yet.</div>
              ) : (
                platformData.officerInquiries.map((inq) => (
                  <div key={inq._id} className="bg-slate-900 border border-slate-800 p-4 rounded-2xl space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-white">{inq.name} · {inq.phone} · {inq.district} — <span className="text-sky-300">{inq.category}</span></span>
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-950 border border-slate-700 font-bold uppercase text-[10px]">{inq.status}</span>
                    </div>
                    {inq.message && <p className="text-slate-300 bg-slate-950 p-3 rounded-xl border border-slate-800">{inq.message}</p>}
                    {inq.status !== 'resolved' && (
                      <button onClick={() => handleUpdateTicket(inq._id, 'resolved')} className="px-3 py-1 rounded-lg bg-emerald-600/20 text-emerald-300 font-bold">Mark Resolved</button>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-2">
                <h2 className="text-xs font-black text-amber-300 uppercase">Marketplace Reports ({platformData.marketReports.length})</h2>
                {platformData.marketReports.map((r) => (
                  <div key={r._id} className="bg-slate-900 border border-slate-800 p-3 rounded-xl text-xs">
                    <div className="font-bold text-white">{r.reason || 'Report'}</div>
                    <div className="text-slate-400">{r.description}</div>
                  </div>
                ))}
              </div>
              <div className="space-y-2">
                <h2 className="text-xs font-black text-purple-300 uppercase">Community Reports ({platformData.communityReports.length})</h2>
                {platformData.communityReports.map((r) => (
                  <div key={r._id} className="bg-slate-900 border border-slate-800 p-3 rounded-xl text-xs">
                    <div className="font-bold text-white">{r.reason || 'Report'}</div>
                    <div className="text-slate-400">{r.description}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Users Tab with Search, Filter & Details Modal */}
        {activeTab === 'users' && (
          <div className="space-y-3">
            <div className="bg-slate-900 border border-slate-800 p-3.5 rounded-xl text-xs text-slate-300">
              <strong className="text-amber-300">Note on Disabling Users:</strong> Disabling an account suspends login & API access immediately without deleting their profile or chat history. They do <strong>not</strong> need to re-register—re-enabling restores full access.
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                placeholder="Search by name, email, or address..."
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white"
              />
              {['all', 'active', 'suspended', 'verified'].map((f) => (
                <button
                  key={f}
                  onClick={() => setUserFilter(f)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize ${userFilter === f ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-slate-400 border border-slate-800'}`}
                >
                  {f}
                </button>
              ))}
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="p-3">Name</th>
                    <th className="p-3">Email</th>
                    <th className="p-3">Phone</th>
                    <th className="p-3">Farm / Location</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {users
                    .filter((u) => {
                      const q = userSearch.trim().toLowerCase();
                      const matchQ = !q || `${u.name} ${u.email} ${u.address || ''}`.toLowerCase().includes(q);
                      if (!matchQ) return false;
                      if (userFilter === 'active') return u.isActive !== false;
                      if (userFilter === 'suspended') return u.isActive === false;
                      if (userFilter === 'verified') return Boolean(u.isEmailVerified);
                      return true;
                    })
                    .map((u) => (
                    <tr key={u._id} className="hover:bg-slate-800/40">
                      <td className="p-3 font-bold text-white">{u.name}</td>
                      <td className="p-3 text-slate-300">{u.email}</td>
                      <td className="p-3 text-slate-300">{u.phone || '—'}</td>
                      <td className="p-3 text-slate-400">{u.farmDetails?.farmName || '—'} {u.address ? `(${u.address})` : ''}</td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded-full font-bold ${u.isActive !== false ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'}`}>
                          {u.isActive !== false ? 'Active' : 'Suspended'}
                        </span>
                      </td>
                      <td className="p-3 flex gap-2">
                        <button onClick={() => setSelectedUserModal(u)} className="px-2.5 py-1 rounded-lg bg-sky-600/20 text-sky-300 font-semibold">Details</button>
                        <button
                          onClick={() => handleToggleUser(u._id)}
                          className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold"
                        >
                          {u.isActive !== false ? 'Disable' : 'Enable'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {selectedScanModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => setSelectedScanModal(null)}>
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto text-xs" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-cyan-300">Detected Disease Full Information</h3>
              <button onClick={() => setSelectedScanModal(null)} className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 hover:text-white">Close</button>
            </div>
            {selectedScanModal.imageSha256 && (
              <img
                src={`${API_BASE}/plant-disease/image/${selectedScanModal.imageSha256}`}
                alt="Scanned plant"
                onError={(e) => { e.currentTarget.style.display = 'none'; }}
                className="w-32 h-32 object-cover rounded-xl border border-slate-700"
              />
            )}
            <div className="grid grid-cols-2 gap-3 bg-slate-950 p-3.5 rounded-xl border border-slate-800">
              <div><span className="text-slate-400">Farmer:</span> <span className="text-white font-semibold">{selectedScanModal.user?.name || selectedScanModal.user?.email || 'Farmer'}</span></div>
              <div><span className="text-slate-400">Crop:</span> <span className="text-emerald-300 font-semibold capitalize">{selectedScanModal.cropName || selectedScanModal.cropSlug || '-'}</span></div>
              <div><span className="text-slate-400">Disease / Outcome:</span> <span className="text-amber-300 font-semibold">{selectedScanModal.diseaseName || selectedScanModal.diseaseSlug || selectedScanModal.pipelineOutcome}</span></div>
              <div><span className="text-slate-400">Confidence:</span> <span className="text-white">{selectedScanModal.confidence != null ? `${(Number(selectedScanModal.confidence) * 100).toFixed(1)}%` : '-'}</span></div>
              <div><span className="text-slate-400">Source:</span> <span className="text-cyan-300">{selectedScanModal.source}</span></div>
              <div><span className="text-slate-400">Model:</span> <span className="text-slate-200">{selectedScanModal.modelVersion || 'plantguard-v1'}</span></div>
              <div className="col-span-2"><span className="text-slate-400">Time:</span> <span className="text-slate-300">{selectedScanModal.createdAt ? new Date(selectedScanModal.createdAt).toLocaleString() : '-'}</span></div>
            </div>
            {selectedScanModal.instructionSheet && (
              <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 space-y-2">
                <div className="font-bold text-emerald-300">Treatment &amp; Dosage Plan</div>
                {selectedScanModal.instructionSheet.A_diagnosis?.early_symptoms && (
                  <p className="text-slate-300"><strong className="text-white">Symptoms:</strong> {typeof selectedScanModal.instructionSheet.A_diagnosis.early_symptoms === 'object' ? JSON.stringify(selectedScanModal.instructionSheet.A_diagnosis.early_symptoms) : selectedScanModal.instructionSheet.A_diagnosis.early_symptoms}</p>
                )}
                {selectedScanModal.instructionSheet.B_treatment?.organic_options?.length > 0 && (
                  <p className="text-slate-300"><strong className="text-emerald-300">Organic:</strong> {selectedScanModal.instructionSheet.B_treatment.organic_options.map((o) => String(o?.product_or_practice || o?.details || o?.title || '')).filter(Boolean).join(' · ')}</p>
                )}
                {selectedScanModal.instructionSheet.C_dosage?.length > 0 && (
                  <p className="text-slate-300"><strong className="text-amber-300">Chemical / Dosage:</strong> {selectedScanModal.instructionSheet.C_dosage.map((d) => `${d?.product || 'Treatment'} (${d?.active_ingredient || ''}) — ${d?.exact_verified_dosage || ''}`).join(' | ')}</p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {selectedUserModal && (
              <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => setSelectedUserModal(null)}>
                <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 max-w-lg w-full space-y-3 text-xs" onClick={(e) => e.stopPropagation()}>
                  <div className="flex justify-between items-center border-b border-slate-800 pb-2">
                    <h3 className="text-base font-bold text-white">{selectedUserModal.name}</h3>
                    <button onClick={() => setSelectedUserModal(null)} className="text-slate-400 hover:text-white font-bold">✕</button>
                  </div>
                  <div><strong>Email:</strong> {selectedUserModal.email} ({selectedUserModal.isEmailVerified ? 'Verified' : 'Unverified'})</div>
                  <div><strong>Phone:</strong> {selectedUserModal.phone || 'N/A'}</div>
                  <div><strong>Address:</strong> {selectedUserModal.address || 'N/A'}</div>
                  <div><strong>Farm Name:</strong> {selectedUserModal.farmDetails?.farmName || 'N/A'}</div>
                  <div><strong>Land Size:</strong> {selectedUserModal.farmDetails?.displayLandSize || selectedUserModal.farmDetails?.landSize || 'N/A'} {selectedUserModal.farmDetails?.landUnit || ''}</div>
                  <div><strong>Crops:</strong> {Array.isArray(selectedUserModal.farmDetails?.cropTypes) ? selectedUserModal.farmDetails.cropTypes.join(', ') : (selectedUserModal.farmDetails?.cropTypes || 'N/A')}</div>
                  <div><strong>Soil / Irrigation:</strong> {selectedUserModal.farmDetails?.soilType || 'N/A'} / {selectedUserModal.farmDetails?.irrigationType || 'N/A'}</div>
                  <div><strong>Last Login:</strong> {selectedUserModal.lastLogin ? new Date(selectedUserModal.lastLogin).toLocaleString() : 'Never'}</div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Marketplace Listings & Schemes Moderation Tab */}
        {activeTab === 'moderation' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-3">
              <h2 className="text-sm font-black text-emerald-300 uppercase">🛒 Marketplace Listings ({listings.length})</h2>
              {listings.map((l) => (
                <div key={l._id} className="bg-slate-900 border border-slate-800 p-4 rounded-2xl text-xs space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-white">
                      {l.title || l.cropType || 'Unnamed Product'} {l.cropType ? `(${l.cropType})` : ''} — ₹{l.pricePerUnit ?? l.pricePerKg ?? 0}/{l.unit || 'kg'} ({l.remainingQuantity ?? l.quantity ?? 0} {l.unit || 'kg'})
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-950 border border-slate-700 uppercase text-[10px]">{l.status}</span>
                  </div>
                  <div className="text-slate-400">Seller: {l.farmer?.name || l.farmerName || 'Farmer'} ({l.farmer?.email || l.farmerContact || 'N/A'})</div>
                  <div className="flex gap-2">
                    <button onClick={() => handleModerateListing(l._id, 'active')} className="px-2.5 py-1 rounded-lg bg-emerald-600/20 text-emerald-300 font-bold">Approve</button>
                    <button onClick={() => handleModerateListing(l._id, 'flagged')} className="px-2.5 py-1 rounded-lg bg-amber-600/20 text-amber-300 font-bold">Flag</button>
                    <button onClick={() => handleModerateListing(l._id, 'removed')} className="px-2.5 py-1 rounded-lg bg-rose-600/20 text-rose-300 font-bold">Remove</button>
                  </div>
                </div>
              ))}
            </div>
            <div className="space-y-3">
              <h2 className="text-sm font-black text-sky-300 uppercase">🏛️ Government Schemes ({schemes.length})</h2>
              <form onSubmit={handleCreateScheme} className="bg-slate-900 border border-slate-800 p-4 rounded-2xl space-y-2 text-xs">
                <div className="font-bold text-white">Add Custom Government Scheme</div>
                <input type="text" required placeholder="Scheme Name" value={schemeForm.schemeName} onChange={(e) => setSchemeForm({ ...schemeForm, schemeName: e.target.value })} className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
                <input type="text" required placeholder="Benefit Summary" value={schemeForm.benefit} onChange={(e) => setSchemeForm({ ...schemeForm, benefit: e.target.value })} className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
                <input type="text" required placeholder="Description" value={schemeForm.description} onChange={(e) => setSchemeForm({ ...schemeForm, description: e.target.value })} className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
                <input type="url" required placeholder="Official Portal URL (https://...)" value={schemeForm.officialPortalUrl} onChange={(e) => setSchemeForm({ ...schemeForm, officialPortalUrl: e.target.value })} className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
                <button type="submit" className="px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold">Add Scheme</button>
              </form>
              {schemes.map((s) => (
                <div key={s._id} className="bg-slate-900 border border-slate-800 p-4 rounded-2xl text-xs space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-white">{s.schemeName?.en || s.name || s.title || 'Government Scheme'}</span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-950 border border-slate-700 uppercase text-[10px]">{s.status || 'published'}</span>
                  </div>
                  {(s.department?.en || s.benefit?.en || s.benefit) && (
                    <div className="text-slate-400">{typeof s.department === 'string' ? s.department : s.department?.en} {s.benefit?.en || (typeof s.benefit === 'string' ? s.benefit : '')}</div>
                  )}
                  {s._id && String(s._id).length === 24 && (
                    <div className="flex gap-2">
                      <button onClick={() => handleVerifyScheme(s._id)} className="px-3 py-1 rounded-lg bg-sky-600/20 text-sky-300 font-bold">Verify & Publish</button>
                      <button onClick={() => handleDeleteScheme(s._id)} className="px-3 py-1 rounded-lg bg-rose-600/20 text-rose-300 font-bold">Delete</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Freshness Rules Tab (Clear Labels & Explanations) */}
        {activeTab === 'rules' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <form onSubmit={handleSaveRule} className="bg-slate-900 border border-slate-800 p-5 rounded-2xl space-y-3 text-xs">
              <h3 className="font-bold text-sm text-white">Add / Update Crop Freshness Rule</h3>
              <p className="text-slate-400">Defines how many days after harvest a crop stays Fresh, Aging, or Old in the Marketplace.</p>
              <div>
                <label className="block font-bold text-slate-300 mb-1">Crop Name</label>
                <input type="text" required placeholder="e.g., potato, tomato" value={ruleForm.cropName} onChange={(e) => setRuleForm({ ...ruleForm, cropName: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
              </div>
              <div>
                <label className="block font-bold text-slate-300 mb-1">Storage Method</label>
                <select value={ruleForm.storageType} onChange={(e) => setRuleForm({ ...ruleForm, storageType: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
                  <option value="fresh">Normal / Ambient Storage</option>
                  <option value="cold_storage">Cold Storage</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-slate-300 mb-1">Newly Arrived (Days)</label>
                  <input type="number" min="1" value={ruleForm.newly_arrived_days} onChange={(e) => setRuleForm({ ...ruleForm, newly_arrived_days: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
                </div>
                <div>
                  <label className="block font-bold text-slate-300 mb-1">Fresh Window (Days)</label>
                  <input type="number" min="1" value={ruleForm.fresh_days} onChange={(e) => setRuleForm({ ...ruleForm, fresh_days: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
                </div>
                <div>
                  <label className="block font-bold text-slate-300 mb-1">Aging Window (Days)</label>
                  <input type="number" min="1" value={ruleForm.aging_days} onChange={(e) => setRuleForm({ ...ruleForm, aging_days: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
                </div>
                <div>
                  <label className="block font-bold text-slate-300 mb-1">Old / Spoilage After (Days)</label>
                  <input type="number" min="1" value={ruleForm.old_after_days} onChange={(e) => setRuleForm({ ...ruleForm, old_after_days: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
                </div>
              </div>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold">Save Freshness Rule</button>
            </form>
            <div className="lg:col-span-2 space-y-3">
              {rules.map((r, idx) => (
                <div key={idx} className="bg-slate-900 border border-slate-800 p-4 rounded-2xl text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="font-bold text-white text-sm capitalize">{r.cropName} ({r.storageType === 'cold_storage' ? 'Cold Storage' : 'Normal Storage'})</div>
                    <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 font-bold">Verified</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                    <div className="bg-slate-950 p-2 rounded-lg border border-slate-800"><span className="text-slate-400">Newly Arrived:</span> <strong className="text-sky-300">0–{r.newly_arrived_days} days</strong></div>
                    <div className="bg-slate-950 p-2 rounded-lg border border-slate-800"><span className="text-slate-400">Fresh Quality:</span> <strong className="text-emerald-300">Up to {r.fresh_days} days</strong></div>
                    <div className="bg-slate-950 p-2 rounded-lg border border-slate-800"><span className="text-slate-400">Aging (Sell Soon):</span> <strong className="text-amber-300">Up to {r.aging_days} days</strong></div>
                    <div className="bg-slate-950 p-2 rounded-lg border border-slate-800"><span className="text-slate-400">Old Stock:</span> <strong className="text-rose-300">After {r.old_after_days} days</strong></div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'crops_catalog' && (
          <CropsCatalogModule
            crops={cropsCatalog}
            onCreateCrop={async (body) => { await adminFetch('/crops-catalog', { method: 'POST', body: JSON.stringify(body) }); showToast('Crop added'); loadAllAdminData(feedbackFilter); }}
            onDeleteCrop={async (id) => { await adminFetch(`/crops-catalog/${id}`, { method: 'DELETE' }); showToast('Crop removed'); loadAllAdminData(feedbackFilter); }}
            onAddDisease={async (id, body) => { await adminFetch(`/crops-catalog/${id}/diseases`, { method: 'POST', body: JSON.stringify(body) }); showToast('Disease added'); loadAllAdminData(feedbackFilter); }}
          />
        )}

        {activeTab === 'advisories' && (
          <AdvisoriesModule
            advisories={advisoriesList}
            onCreateAdvisory={async (body) => { await adminFetch('/advisories', { method: 'POST', body: JSON.stringify(body) }); showToast('Advisory saved'); loadAllAdminData(feedbackFilter); }}
            onUpdateAdvisory={async (id, body) => { await adminFetch(`/advisories/${id}`, { method: 'PUT', body: JSON.stringify(body) }); showToast('Advisory updated'); loadAllAdminData(feedbackFilter); }}
            onDeleteAdvisory={async (id) => { await adminFetch(`/advisories/${id}`, { method: 'DELETE' }); showToast('Advisory deleted'); loadAllAdminData(feedbackFilter); }}
          />
        )}

        {activeTab === 'knowledge' && (
          <KnowledgeBaseModule
            docs={knowledgeDocs}
            onCreateDoc={async (body) => { await adminFetch('/knowledge', { method: 'POST', body: JSON.stringify(body) }); showToast('Knowledge record added'); loadAllAdminData(feedbackFilter); }}
            onUpdateStatus={async (id, verificationStatus) => { await adminFetch(`/knowledge/${id}/status`, { method: 'PATCH', body: JSON.stringify({ verificationStatus }) }); showToast(`Marked ${verificationStatus}`); loadAllAdminData(feedbackFilter); }}
            onDeleteDoc={async (id) => { await adminFetch(`/knowledge/${id}`, { method: 'DELETE' }); showToast('Deleted'); loadAllAdminData(feedbackFilter); }}
          />
        )}

        {activeTab === 'reports' && (
          <ReportsModule adminFetch={adminFetch} auditLogs={auditLogs} />
        )}

        {activeTab === 'staff' && (
          <StaffDirectoryModule
            staff={staffList}
            onCreateStaff={async (body) => { await adminFetch('/staff', { method: 'POST', body: JSON.stringify(body) }); showToast('Staff added'); loadAllAdminData(feedbackFilter); }}
            onToggleStaff={async (id, status) => { await adminFetch(`/staff/${id}`, { method: 'PUT', body: JSON.stringify({ status }) }); showToast('Staff status updated'); loadAllAdminData(feedbackFilter); }}
            onDeleteStaff={async (id) => { await adminFetch(`/staff/${id}`, { method: 'DELETE' }); showToast('Staff removed'); loadAllAdminData(feedbackFilter); }}
          />
        )}

        {/* Security & Multi-Admin Tab */}
        {activeTab === 'security' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
            <form onSubmit={handleChangeAdminPassword} className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-3">
              <h2 className="text-base font-bold text-white">🔑 Change Your Admin Password</h2>
              <input type="password" required placeholder="Current Password" value={passwordForm.currentPassword} onChange={(e) => setPasswordForm({ ...passwordForm, currentPassword: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
              <input type="password" required minLength={8} placeholder="New Password (min 8 chars)" value={passwordForm.newPassword} onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
              <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold">Update Password</button>
            </form>

            <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-4">
              <form onSubmit={handleCreateAdmin} className="space-y-3">
                <h2 className="text-base font-bold text-white">🛡️ Add New Admin Account</h2>
                <input type="text" required placeholder="Admin Name" value={newAdminForm.name} onChange={(e) => setNewAdminForm({ ...newAdminForm, name: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
                <input type="email" required placeholder="Admin Email" value={newAdminForm.email} onChange={(e) => setNewAdminForm({ ...newAdminForm, email: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
                <input type="password" required minLength={8} placeholder="Password (min 8 chars)" value={newAdminForm.password} onChange={(e) => setNewAdminForm({ ...newAdminForm, password: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
                <button type="submit" className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold">Create Admin</button>
              </form>
              <div className="pt-3 border-t border-slate-800 space-y-2">
                <div className="font-bold text-slate-300">Active Admins ({adminsList.length})</div>
                {adminsList.map((a) => (
                  <div key={a._id} className="bg-slate-950 border border-slate-800 p-2.5 rounded-xl flex justify-between">
                    <span className="font-semibold text-white">{a.name} ({a.email})</span>
                    <span className="text-emerald-300 font-bold">Admin</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
