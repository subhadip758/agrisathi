import React, { useState, useEffect, useCallback } from 'react';
import { Bell, Trash2, ArrowLeft, RefreshCw, ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import {
  getLiveNotifications,
  formatRelativeTime,
  resolveLocalizedText,
  readIdSet,
  saveIdSet,
  READ_STORAGE_KEY,
  DISMISSED_STORAGE_KEY,
} from '../services/notificationService';

const Notifications = () => {
  const { language } = useLanguage();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeFilter, setActiveFilter] = useState('All');
  const [selectedNotification, setSelectedNotification] = useState(null);
  const [readIds, setReadIds] = useState(() => readIdSet(READ_STORAGE_KEY));
  const [dismissedIds, setDismissedIds] = useState(() => readIdSet(DISMISSED_STORAGE_KEY));
  const [, setTick] = useState(0);

  const buildLiveNotifications = useCallback(async (force = false) => {
    setLoading(true);
    try {
      const alerts = await getLiveNotifications(language, force);
      setItems(alerts);
    } finally {
      setLoading(false);
    }
  }, [language]);

  useEffect(() => {
    buildLiveNotifications();
    const refreshHandler = () => buildLiveNotifications();
    const stateSyncHandler = () => {
      setReadIds(readIdSet(READ_STORAGE_KEY));
      setDismissedIds(readIdSet(DISMISSED_STORAGE_KEY));
    };
    const pollId = setInterval(buildLiveNotifications, 60000);
    const tickId = setInterval(() => setTick((n) => n + 1), 30000);
    window.addEventListener('agrisathi_farmer_context_updated', refreshHandler);
    window.addEventListener('agrisathi_irrigation_updated', refreshHandler);
    window.addEventListener('agrisathi_notifications_state_updated', stateSyncHandler);
    return () => {
      clearInterval(pollId);
      clearInterval(tickId);
      window.removeEventListener('agrisathi_farmer_context_updated', refreshHandler);
      window.removeEventListener('agrisathi_irrigation_updated', refreshHandler);
      window.removeEventListener('agrisathi_notifications_state_updated', stateSyncHandler);
    };
  }, [buildLiveNotifications]);

  const handleMarkAllRead = () => {
    const next = new Set(readIds);
    items.forEach((n) => next.add(n.id));
    setReadIds(next);
    saveIdSet(READ_STORAGE_KEY, next);
  };

  const handleClearAll = () => {
    const next = new Set(dismissedIds);
    items.forEach((n) => next.add(n.id));
    setDismissedIds(next);
    saveIdSet(DISMISSED_STORAGE_KEY, next);
  };

  const handleDeleteItem = (id) => {
    const next = new Set(dismissedIds);
    next.add(id);
    setDismissedIds(next);
    saveIdSet(DISMISSED_STORAGE_KEY, next);
  };

  const visibleItems = items.filter((n) => !dismissedIds.has(n.id));
  const filtered = activeFilter === 'All' ? visibleItems : visibleItems.filter((n) => n.category === activeFilter);

  const catLabels = {
    All: language === 'bn' ? 'সব' : language === 'hi' ? 'सभी' : 'All',
    Alerts: language === 'bn' ? 'জরুরি সতর্কতা' : language === 'hi' ? 'चेतावनी' : 'Alerts',
    Reminders: language === 'bn' ? 'রিমাইন্ডার' : language === 'hi' ? 'अनुस्मारक' : 'Reminders',
    Updates: language === 'bn' ? 'সংবাদ ও আপডেট' : language === 'hi' ? 'समाचार एवं अपडेट' : 'Updates',
  };

  return (
    <div className="max-w-4xl mx-auto p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div className="flex items-center gap-3">
          <Link to="/dashboard" className="p-2 hover:bg-gray-100 rounded-full transition">
            <ArrowLeft className="w-5 h-5 text-gray-600" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
              <Bell className="w-6 h-6 text-green-600" />
              {language === 'bn' ? 'গুরুত্বপূর্ণ বিজ্ঞপ্তি' : language === 'hi' ? 'महत्वपूर्ण सूचनाएं' : 'Important Notifications'}
            </h1>
            <p className="text-xs text-gray-500 mt-1">
              {language === 'bn'
                ? 'প্রোফাইল, আবহাওয়া, মাটি, সেচ, জল, উদ্ভিদ ডাক্তার এবং লাইভ সংবাদের ভিত্তিতে তৈরি রিয়েল-টাইম সতর্কতা'
                : language === 'hi'
                ? 'प्रोफ़ाइल, मौसम, मिट्टी, सिंचाई, जल, पौधा डॉक्टर और लाइव समाचार से रीयल-टाइम महत्वपूर्ण अलर्ट'
                : 'Live cross-page important alerts generated from your Profile, Weather, Soil, Water, Irrigation, Plant Doctor & News'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => buildLiveNotifications(true)}
            disabled={loading}
            className="px-3 py-1.5 bg-green-50 text-green-700 hover:bg-green-100 rounded-lg text-xs font-semibold transition flex items-center gap-1"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {language === 'bn' ? 'রিফ্রেশ' : language === 'hi' ? 'रिफ्रेश' : 'Refresh'}
          </button>
          <button
            onClick={handleMarkAllRead}
            className="px-3 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-lg text-xs font-semibold transition"
          >
            ✓ {language === 'bn' ? 'সব পঠিত' : language === 'hi' ? 'सभी पढ़ा हुआ' : 'Mark all read'}
          </button>
          <button
            onClick={handleClearAll}
            className="px-3 py-1.5 bg-red-50 text-red-700 hover:bg-red-100 rounded-lg text-xs font-semibold transition flex items-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {language === 'bn' ? 'সব মুছুন' : language === 'hi' ? 'सभी हटाएं' : 'Clear All'}
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2 border-b pb-2">
        {['All', 'Alerts', 'Reminders', 'Updates'].map((cat) => (
          <button
            key={cat}
            onClick={() => setActiveFilter(cat)}
            className={`px-4 py-2 text-xs font-bold rounded-xl transition ${
              activeFilter === cat ? 'bg-green-600 text-white shadow-md' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {catLabels[cat]}
          </button>
        ))}
      </div>

      {loading && visibleItems.length === 0 ? (
        <div className="text-center py-12 text-sm text-gray-500">
          {language === 'bn' ? 'সকল পেজ থেকে লাইভ সতর্কতা যাচাই করা হচ্ছে...' : language === 'hi' ? 'सभी पेजों से लाइव अलर्ट जांचे जा रहे हैं...' : 'Evaluating live farm signals across all pages...'}
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-2xl border border-gray-100 shadow-sm">
          <Bell className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <h3 className="text-lg font-bold text-gray-700">
            {language === 'bn' ? 'কোনো জরুরি বিজ্ঞপ্তি নেই' : language === 'hi' ? 'कोई महत्वपूर्ण सूचना नहीं है' : 'No urgent notifications'}
          </h3>
          <p className="text-xs text-gray-400 mt-1">
            {language === 'bn' ? 'এই মুহূর্তে কোনো জরুরি সতর্কতা পাওয়া যায়নি।' : language === 'hi' ? 'इस समय कोई महत्वपूर्ण चेतावनी नहीं है।' : 'All monitored farm conditions look normal right now.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const unread = !readIds.has(item.id);
            const titleText = resolveLocalizedText(item.titleText ?? item.title, language);
            const msgText = resolveLocalizedText(item.messageText ?? item.message, language);
            return (
              <div
                key={item.id}
                className={`p-4 rounded-xl border transition flex items-start justify-between ${
                  item.severity === 'high'
                    ? 'bg-red-50/50 border-red-200'
                    : unread
                    ? 'bg-blue-50/50 border-blue-200'
                    : 'bg-white border-gray-200'
                }`}
              >
                <div className="space-y-1 flex-1 pr-4">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-bold text-gray-900 text-sm">{titleText}</h3>
                    {unread && (
                      <span className="px-2 py-0.5 bg-blue-600 text-white text-[10px] font-bold rounded-full">
                        {language === 'bn' ? 'নতুন' : language === 'hi' ? 'नया' : 'NEW'}
                      </span>
                    )}
                    {item.severity === 'high' && (
                      <span className="px-2 py-0.5 bg-red-600 text-white text-[10px] font-bold rounded-full">
                        {language === 'bn' ? 'জরুরি' : language === 'hi' ? 'जरूरी' : 'IMPORTANT'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-700 leading-relaxed">{msgText}</p>
                  <div className="flex items-center gap-3 pt-1">
                    <span className="text-[10px] text-gray-500 font-medium">
                      {formatRelativeTime(item.timestamp, language)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedNotification({ ...item, titleText, msgText })}
                      className="text-[11px] font-semibold text-green-700 hover:underline flex items-center gap-1"
                    >
                      {language === 'bn' ? 'বিস্তারিত দেখুন' : language === 'hi' ? 'विवरण देखें' : 'View Details'}
                      <ExternalLink className="w-3 h-3" />
                    </button>
                    {item.externalUrl && (
                      <a href={item.externalUrl} target="_blank" rel="noopener noreferrer" className="text-[11px] font-semibold text-green-700 hover:underline flex items-center gap-1">
                        {language === 'bn' ? 'পড়ুন' : language === 'hi' ? 'पढ़ें' : 'Read'}
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>

                <button
                  onClick={() => handleDeleteItem(item.id)}
                  className="text-gray-400 hover:text-red-600 p-1.5 transition"
                  title={language === 'bn' ? 'মুছুন' : language === 'hi' ? 'हटाएं' : 'Dismiss'}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {selectedNotification && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setSelectedNotification(null)}>
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-base font-bold text-gray-900">{selectedNotification.titleText}</h3>
              <button type="button" onClick={() => setSelectedNotification(null)} className="text-gray-400 hover:text-gray-700 font-bold text-sm">✕</button>
            </div>
            <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">{selectedNotification.msgText}</p>
            <div className="text-xs text-gray-500">
              {formatRelativeTime(selectedNotification.timestamp, language)}
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
              {selectedNotification.link && selectedNotification.link !== '/notifications' && (
                <Link
                  to={selectedNotification.link}
                  onClick={() => setSelectedNotification(null)}
                  className="px-3.5 py-1.5 rounded-lg bg-green-600 hover:bg-green-700 text-white text-xs font-semibold"
                >
                  {language === 'bn' ? 'পেজ খুলুন' : language === 'hi' ? 'पेज खोलें' : 'Open Page'}
                </Link>
              )}
              <button
                type="button"
                onClick={() => setSelectedNotification(null)}
                className="px-3.5 py-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Notifications;
