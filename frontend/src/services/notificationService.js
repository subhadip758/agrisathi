import api from './api';
import dataBridgeService from './dataBridgeService';
import { getFarmerActiveContext } from '../utils/farmerContextStore';

export const READ_STORAGE_KEY = 'agrisathi_read_notification_ids';
export const DISMISSED_STORAGE_KEY = 'agrisathi_dismissed_notification_ids';

export function readIdSet(key) {
  try {
    const raw = localStorage.getItem(key);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch (_) {
    return new Set();
  }
}

export function saveIdSet(key, setObj) {
  try {
    localStorage.setItem(key, JSON.stringify(Array.from(setObj).slice(-100)));
    window.dispatchEvent(new CustomEvent('agrisathi_notifications_state_updated'));
  } catch (_) {}
}

export function resolveLocalizedText(val, language = 'en') {
  let cur = val;
  let depth = 0;
  while (cur && typeof cur === 'object' && depth < 5) {
    if (Array.isArray(cur)) {
      cur = cur.map((x) => resolveLocalizedText(x, language)).filter(Boolean).join(', ');
      break;
    }
    cur = cur[language] ?? cur.en ?? cur.hi ?? cur.bn ?? Object.values(cur)[0] ?? '';
    depth += 1;
  }
  return cur == null ? '' : String(cur);
}

export function formatRelativeTime(isoOrDate, language = 'en') {
  if (!isoOrDate) return language === 'bn' ? 'এইমাত্র' : language === 'hi' ? 'अभी' : 'Just now';
  const ts = new Date(isoOrDate).getTime();
  if (Number.isNaN(ts)) return language === 'bn' ? 'এইমাত্র' : language === 'hi' ? 'अभी' : 'Just now';
  const diffMs = Date.now() - ts;
  if (diffMs < 60000) {
    return language === 'bn' ? 'এইমাত্র' : language === 'hi' ? 'अभी' : 'Just now';
  }
  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) {
    return language === 'bn' ? `${mins} মিনিট আগে` : language === 'hi' ? `${mins} मिनट पहले` : `${mins}m ago`;
  }
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) {
    return language === 'bn' ? `${hrs} ঘণ্টা আগে` : language === 'hi' ? `${hrs} घंटे पहले` : `${hrs}h ago`;
  }
  const days = Math.floor(hrs / 24);
  return language === 'bn' ? `${days} দিন আগে` : language === 'hi' ? `${days} दिन पहले` : `${days}d ago`;
}

function getLocalIsoDateOffset(daysOffset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  return `${yr}-${mo}-${da}`;
}

const NOTIF_CACHE_TTL_MS = 8000;
let _notifCache = { key: '', ts: 0, value: null };
let _inflightNotifPromise = null;

export async function getLiveNotifications(language = 'en', forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && _notifCache.value && _notifCache.key === language && (now - _notifCache.ts) < NOTIF_CACHE_TTL_MS) {
    return _notifCache.value;
  }
  if (!forceRefresh && _inflightNotifPromise) {
    return _inflightNotifPromise;
  }

  _inflightNotifPromise = (async () => {
    const activeCtx = getFarmerActiveContext();
    const profile = dataBridgeService.getProfileSnapshot();

    const [weatherRes, irrRes, soilHistRes, waterStatsRes, pdHistRes, newsRes, targetedRes] = await Promise.allSettled([
      dataBridgeService.getAutoLocationAndWeather(),
      api.get('/irrigation/rule-based/schedules', { silent: true }).then((r) => r.data).catch(() => null),
      api.get('/soil/history', { silent: true }).then((r) => r.data?.data || []).catch(() => []),
      api.get('/water-sources/stats', { silent: true }).catch(() => null),
      api.get('/plant-disease/history', { silent: true }).catch(() => null),
      api.get('/news/live', { params: { lang: language || 'en' }, silent: true }).catch(() => null),
      api.get('/feedback/my-alerts', { silent: true }).catch(() => null),
      api.get('/feedback/public-advisories', { silent: true }).catch(() => null),
    ]);

  const alerts = [];
  const nowMs = Date.now();

  // 0. Admin Targeted Alerts (specific farmer / district / all)
  const targetedAlerts = targetedRes.status === 'fulfilled' ? (targetedRes.value?.data?.alerts || []) : [];
  for (const ta of targetedAlerts) {
    alerts.push({
      id: `admin-alert-${ta._id}`,
      type: 'admin',
      category: 'Alerts',
      severity: ta.severity || 'medium',
      link: '/notifications',
      timestamp: ta.createdAt || new Date().toISOString(),
      title: { en: ta.title, hi: ta.title, bn: ta.title },
      message: { en: ta.message, hi: ta.message, bn: ta.message },
    });
  }

  // 1. Profile completeness reminder (only if missing basic location or crop info)
  if (!profile.address || profile.cropTypes.length === 0) {
    alerts.push({
      id: 'profile-setup-needed',
      type: 'profile',
      category: 'Reminders',
      severity: 'medium',
      link: '/profile',
      timestamp: new Date().toISOString(),
      title: {
        en: 'Complete Farmer Profile for Personalized Analysis',
        hi: 'सटीक सलाह के लिए किसान प्रोफ़ाइल पूरी करें',
        bn: 'সঠিক বিশ্লেষণের জন্য কৃষক প্রোফাইল সম্পূর্ণ করুন',
      },
      message: {
        en: 'Save your location, land size, and primary crops on Profile so Weather, Irrigation, Soil, Water, Yield, and Plant Doctor analyze your farm automatically.',
        hi: 'प्रोफ़ाइल पेज पर अपना पता, भूमि आकार और फसलें सहेजें ताकि सभी पेज सटीक विश्लेषण कर सकें।',
        bn: 'প্রোফাইল পাতায় আপনার ঠিকানা, জমির পরিমাণ ও ফসল সংরক্ষণ করুন যাতে সব পেজ আপনার খামারের সঠিক বিশ্লেষণ করতে পারে।',
      },
    });
  }

  // 2. Live Weather Alerts strictly matching current telemetry & tomorrow's forecast (NO fake rain!)
  const wx = weatherRes.status === 'fulfilled' ? weatherRes.value : null;
  if (wx) {
    const city = wx.city || profile.city || 'Farm';
    const rainNow = Number(wx.rainfall) || 0;
    const tempNow = Number(wx.temperature) || 0;
    const humNow = Number(wx.humidity) || 0;
    const forecastArr = Array.isArray(wx.forecast) ? wx.forecast : [];
    const wxTimestamp = wx.fetchedAt || new Date().toISOString();

    // Current live rainfall right now
    if (rainNow >= 5) {
      alerts.push({
        id: `wx-rain-now-${city}-${Math.round(rainNow)}`,
        type: 'weather',
        category: 'Alerts',
        severity: rainNow >= 15 ? 'high' : 'medium',
        link: '/weather',
        timestamp: wxTimestamp,
        title: {
          en: `Active Rainfall Alert (${rainNow}mm) — ${city}`,
          hi: `वर्तमान वर्षा चेतावनी (${rainNow} मिमी) — ${city}`,
          bn: `বর্তমান বৃষ্টি সতর্কতা (${rainNow} মিমি) — ${city}`,
        },
        message: {
          en: `Live weather reports ${rainNow}mm rainfall right now in ${city}. Pause foliar spraying and clear field drainage channels.`,
          hi: `${city} में अभी ${rainNow} मिमी वर्षा हो रही है। छिड़काव रोकें और जल निकासी साफ रखें।`,
          bn: `${city}-এ এখন ${rainNow} মিমি বৃষ্টিপাত হচ্ছে। স্প্রে বন্ধ রাখুন ও নালা পরিষ্কার রাখুন।`,
        },
      });
    }

    // Check tomorrow's actual forecast explicitly (must have actual rainfall >= 5mm or prob >= 65%)
    const tomorrowIso = getLocalIsoDateOffset(1);
    const tomorrowDay = forecastArr.find((d) => String(d?.date || '').startsWith(tomorrowIso)) || forecastArr[1];
    if (tomorrowDay) {
      const tomRain = Number(tomorrowDay.rainfall) || 0;
      const tomProb = Number(tomorrowDay.precipitationProbability) || 0;
      const tomMax = Number(tomorrowDay.tempMax);

      if (tomRain >= 5 || (tomProb >= 65 && tomRain > 0)) {
        alerts.push({
          id: `wx-rain-tomorrow-${city}-${tomorrowIso}-${Math.round(tomRain)}`,
          type: 'weather',
          category: 'Alerts',
          severity: tomRain >= 15 ? 'high' : 'medium',
          link: '/weather',
          timestamp: wxTimestamp,
          title: {
            en: `Tomorrow Rainfall Forecast (${tomRain}mm) — ${city}`,
            hi: `कल बारिश का पूर्वानुमान (${tomRain} मिमी) — ${city}`,
            bn: `আগামীকালের বৃষ্টির পূর্বাভাস (${tomRain} মিমি) — ${city}`,
          },
          message: {
            en: `Forecast for ${city} tomorrow (${tomorrowIso}): ${tomRain}mm rain (${tomProb}% probability). Plan irrigation and spraying accordingly.`,
            hi: `${city} में कल (${tomorrowIso}) ${tomRain} मिमी बारिश (${tomProb}% संभावना) का अनुमान है। सिंचाई व छिड़काव की योजना बनाएं।`,
            bn: `${city}-এ আগামীকাল (${tomorrowIso}) ${tomRain} মিমি বৃষ্টির সম্ভাবনা (${tomProb}%)। সেচ ও স্প্রে সেই অনুযায়ী পরিকল্পনা করুন।`,
          },
        });
      }

      if (!Number.isNaN(tomMax) && tomMax >= 38) {
        alerts.push({
          id: `wx-heat-tomorrow-${city}-${tomorrowIso}-${Math.round(tomMax)}`,
          type: 'weather',
          category: 'Alerts',
          severity: 'high',
          link: '/weather',
          timestamp: wxTimestamp,
          title: {
            en: `Tomorrow High Heat Alert (${Math.round(tomMax)}°C) — ${city}`,
            hi: `कल उच्च तापमान चेतावनी (${Math.round(tomMax)}°C) — ${city}`,
            bn: `আগামীকাল তাপপ্রবাহ সতর্কতা (${Math.round(tomMax)}°C) — ${city}`,
          },
          message: {
            en: `Forecast peak tomorrow in ${city} reaches ${Math.round(tomMax)}°C. Schedule early-morning irrigation to avoid heat stress.`,
            hi: `${city} में कल अधिकतम तापमान ${Math.round(tomMax)}°C रहने की संभावना है। सुबह जल्दी सिंचाई करें।`,
            bn: `${city}-এ আগামীকাল সর্বোচ্চ তাপমাত্রা ${Math.round(tomMax)}°C হতে পারে। সকালে সেচ দিন।`,
          },
        });
      }
    }

    // Current Heat Stress
    if (tempNow >= 36) {
      alerts.push({
        id: `wx-heat-now-${city}-${Math.round(tempNow)}`,
        type: 'weather',
        category: 'Alerts',
        severity: 'high',
        link: '/weather',
        timestamp: wxTimestamp,
        title: {
          en: `Current Heat Stress (${Math.round(tempNow)}°C) — ${city}`,
          hi: `उच्च तापमान चेतावनी (${Math.round(tempNow)}°C) — ${city}`,
          bn: `উচ্চ তাপমাত্রা সতর্কতা (${Math.round(tempNow)}°C) — ${city}`,
        },
        message: {
          en: `Current temperature in ${city} is ${Math.round(tempNow)}°C. Irrigate early morning or evening and protect sensitive crops.`,
          hi: `${city} में वर्तमान तापमान ${Math.round(tempNow)}°C है। सुबह या शाम को सिंचाई करें।`,
          bn: `${city}-এ বর্তমান তাপমাত্রা ${Math.round(tempNow)}°C। ভোর বা সন্ধ্যায় সেচ দিন।`,
        },
      });
    }

    // Current Fungal Blight Risk
    if (humNow >= 85 && tempNow >= 20 && tempNow <= 32) {
      alerts.push({
        id: `wx-fungal-${city}-${Math.round(humNow)}`,
        type: 'weather',
        category: 'Alerts',
        severity: 'medium',
        link: '/plant-doctor',
        timestamp: wxTimestamp,
        title: {
          en: `High Humidity Blight Risk (${Math.round(humNow)}%) — ${city}`,
          hi: `उच्च आर्द्रता झुलसा जोखिम (${Math.round(humNow)}%) — ${city}`,
          bn: `অতিরিক্ত আর্দ্রতায় ধসা রোগের ঝুঁকি (${Math.round(humNow)}%) — ${city}`,
        },
        message: {
          en: `Live humidity is ${Math.round(humNow)}% at ${Math.round(tempNow)}°C in ${city}, favoring fungal blight. Inspect leaves in Plant Doctor.`,
          hi: `${city} में ${Math.round(tempNow)}°C पर ${Math.round(humNow)}% नमी झुलसा रोग बढ़ा सकती है।`,
          bn: `${city}-এ ${Math.round(tempNow)}°C তাপমাত্রায় ${Math.round(humNow)}% আর্দ্রতা ধসা রোগের অনুকূল।`,
        },
      });
    }
  }

  // 3. Current/Upcoming Irrigation Reminders ONLY (exclude stale past schedules > 48h overdue)
  const irrPayload = irrRes.status === 'fulfilled' ? (irrRes.value?.data || irrRes.value) : null;
  const irrList = Array.isArray(irrPayload) ? irrPayload : [];
  const activeIrr = irrList.filter((s) => s && s.isActive !== false);
  if (activeIrr.length > 0) {
    const top = activeIrr[0];
    const urg = String(top.irrigationSchedule?.urgency || '').toLowerCase();
    const crop = top.farmDetails?.cropType || profile.primaryCrop || 'Crop';
    const liters = Number(top.irrigationSchedule?.waterQuantity || top.waterRequirement?.totalWaterLiters || 0);
    const nextDate = top.irrigationSchedule?.nextIrrigationDate ? new Date(top.irrigationSchedule.nextIrrigationDate).getTime() : null;
    const isDueWindow = nextDate ? (nextDate - nowMs <= 24 * 3600 * 1000 && nextDate - nowMs >= -48 * 3600 * 1000) : false;
    const isRecentCreated = top.createdAt ? (nowMs - new Date(top.createdAt).getTime() <= 7 * 24 * 3600 * 1000) : false;

    if ((urg === 'critical' || urg === 'high' || isDueWindow) && (isDueWindow || isRecentCreated)) {
      alerts.push({
        id: `irr-due-${top.scheduleId || top._id}`,
        type: 'irrigation',
        category: 'Reminders',
        severity: urg === 'critical' ? 'high' : 'medium',
        link: '/irrigation',
        timestamp: top.createdAt || new Date().toISOString(),
        title: {
          en: `Irrigation Due (${top.irrigationSchedule?.urgency || 'Scheduled'}) — ${crop}`,
          hi: `सिंचाई अनुस्मारक (${top.irrigationSchedule?.urgency || 'निर्धारित'}) — ${crop}`,
          bn: `সেচের সময় হয়েছে (${top.irrigationSchedule?.urgency || 'নির্ধারিত'}) — ${crop}`,
        },
        message: {
          en: `${crop} (${top.farmDetails?.farmSize || profile.landSize || 1} ac) needs ${liters.toLocaleString()} L (${top.irrigationSchedule?.frequency || 'scheduled'}).`,
          hi: `${crop} (${top.farmDetails?.farmSize || profile.landSize || 1} एकड़) के लिए ${liters.toLocaleString()} लीटर सिंचाई की आवश्यकता है।`,
          bn: `${crop} (${top.farmDetails?.farmSize || profile.landSize || 1} একর)-এর জন্য ${liters.toLocaleString()} লিটার সেচ প্রয়োজন।`,
        },
      });
    }
  }

  // 4. Water Storage & Recent Advisory Alerts (advisory only if from last 24h)
  const wStats = waterStatsRes.status === 'fulfilled' ? waterStatsRes.value?.data?.data : null;
  if (wStats && wStats.totalCapacity > 0 && wStats.avgAvailabilityPct < 30) {
    alerts.push({
      id: `water-low-${wStats.avgAvailabilityPct}`,
      type: 'water',
      category: 'Alerts',
      severity: 'high',
      link: '/water-analytics',
      timestamp: new Date().toISOString(),
      title: {
        en: `Low Farm Water Reserve (${wStats.avgAvailabilityPct}%)`,
        hi: `खेत जल भंडार कम (${wStats.avgAvailabilityPct}%)`,
        bn: `খামারের জল সঞ্চয় কম (${wStats.avgAvailabilityPct}%)`,
      },
      message: {
        en: `Stored water is ${Number(wStats.totalAvailable || 0).toLocaleString()} L out of ${Number(wStats.totalCapacity || 0).toLocaleString()} L.`,
        hi: `उपलब्ध जल ${Number(wStats.totalCapacity || 0).toLocaleString()} लीटर में से ${Number(wStats.totalAvailable || 0).toLocaleString()} लीटर है।`,
        bn: `মোট ${Number(wStats.totalCapacity || 0).toLocaleString()} লিটারের মধ্যে ${Number(wStats.totalAvailable || 0).toLocaleString()} লিটার জল রয়েছে।`,
      },
    });
  }

  const latestWaterAdv = activeCtx.water?.advisory;
  const waterAdvTime = activeCtx.water?.updatedAt || latestWaterAdv?.timestamp;
  const isRecentWaterAdv = waterAdvTime ? (nowMs - new Date(waterAdvTime).getTime() <= 24 * 3600 * 1000) : false;
  if (latestWaterAdv && isRecentWaterAdv && (latestWaterAdv.decision === 'IRRIGATE_NOW' || latestWaterAdv.decision === 'DRAIN_EXCESS_WATER')) {
    const isDrain = latestWaterAdv.decision === 'DRAIN_EXCESS_WATER';
    alerts.push({
      id: `water-adv-${latestWaterAdv.decision}-${waterAdvTime}`,
      type: 'water',
      category: 'Alerts',
      severity: 'high',
      link: '/water-analytics',
      timestamp: waterAdvTime,
      title: {
        en: isDrain ? 'Urgent: Drain Excess Field Water' : 'Water Advisory: Immediate Irrigation Needed',
        hi: isDrain ? 'तत्काल जल निकासी आवश्यक' : 'जल सलाह: तत्काल सिंचाई आवश्यक',
        bn: isDrain ? 'জরুরি: জমির অতিরিক্ত জল নিকাশ করুন' : 'জল পরামর্শ: এখনই সেচ প্রয়োজন',
      },
      message: {
        en: isDrain
          ? 'Field is over-saturated; halt irrigation and open drainage channels.'
          : `Apply approx. ${Number(latestWaterAdv.waterNeededLiters || 0).toLocaleString()} L (${latestWaterAdv.waterDepthMm || 0} mm) per FAO-56/ICAR schedule.`,
        hi: isDrain
          ? 'खेत में जलभराव है; सिंचाई रोकें और निकासी खोलें।'
          : `FAO-56/ICAR के अनुसार लगभग ${Number(latestWaterAdv.waterNeededLiters || 0).toLocaleString()} लीटर (${latestWaterAdv.waterDepthMm || 0} मिमी) सिंचाई करें।`,
        bn: isDrain
          ? 'জমিতে জলাবদ্ধতা রয়েছে; সেচ বন্ধ করে নিকাশি নালা খুলুন।'
          : `FAO-56/ICAR অনুযায়ী প্রায় ${Number(latestWaterAdv.waterNeededLiters || 0).toLocaleString()} লিটার (${latestWaterAdv.waterDepthMm || 0} মিমি) সেচ দিন।`,
      },
    });
  }

  // 5. Recent Soil Health Alerts (within last 14 days)
  const soilHist = soilHistRes.status === 'fulfilled' && Array.isArray(soilHistRes.value) ? soilHistRes.value : [];
  const latestSoil = soilHist[0];
  const soilAgeMs = latestSoil?.createdAt ? (nowMs - new Date(latestSoil.createdAt).getTime()) : Infinity;
  if (latestSoil && soilAgeMs <= 14 * 24 * 3600 * 1000) {
    const ph = Number(latestSoil.soilProperties?.ph?.value ?? latestSoil.results?.phValue);
    const score = Number(latestSoil.healthScore ?? latestSoil.results?.healthScore);
    const lowNutrients = [];
    const nl = latestSoil.nutrientLevels || {};
    if ((nl.nitrogen?.level || latestSoil.results?.nitrogenLevel) === 'LOW') lowNutrients.push('N');
    if ((nl.phosphorus?.level || latestSoil.results?.phosphorusLevel) === 'LOW') lowNutrients.push('P');
    if ((nl.potassium?.level || latestSoil.results?.potassiumLevel) === 'LOW') lowNutrients.push('K');

    if ((!Number.isNaN(ph) && (ph < 5.8 || ph > 8.0)) || (!Number.isNaN(score) && score < 65) || lowNutrients.length > 0) {
      alerts.push({
        id: `soil-alert-${latestSoil.analysisId || latestSoil._id}`,
        type: 'soil',
        category: 'Alerts',
        severity: 'medium',
        link: '/soil-analysis',
        timestamp: latestSoil.createdAt,
        title: {
          en: 'Soil Health Correction Needed',
          hi: 'मिट्टी स्वास्थ्य सुधार आवश्यक',
          bn: 'মাটির স্বাস্থ্য সংশোধন প্রয়োজন',
        },
        message: {
          en: `Latest soil report: pH ${!Number.isNaN(ph) ? ph : 'N/A'}, score ${!Number.isNaN(score) ? `${score}/100` : 'N/A'}${lowNutrients.length ? `, low ${lowNutrients.join('/')}` : ''}.`,
          hi: `नवीनतम मिट्टी जांच: pH ${!Number.isNaN(ph) ? ph : 'N/A'}, स्कोर ${!Number.isNaN(score) ? `${score}/100` : 'N/A'}${lowNutrients.length ? `, कम ${lowNutrients.join('/')}` : ''}।`,
          bn: `সর্বশেষ মাটি পরীক্ষা: pH ${!Number.isNaN(ph) ? ph : 'N/A'}, স্কোর ${!Number.isNaN(score) ? `${score}/100` : 'N/A'}${lowNutrients.length ? `, ঘাটতি ${lowNutrients.join('/')}` : ''}।`,
        },
      });
    }
  }

  // 6. Recent Plant Doctor / Chatbot Disease Alerts (within last 7 days)
  const pdHist = pdHistRes.status === 'fulfilled' ? (pdHistRes.value?.data?.history || []) : [];
  const ctxScan = activeCtx.plantDoctor?.outcome ? activeCtx.plantDoctor : null;
  const histScan = pdHist[0] || null;
  const ctxTs = ctxScan?.created_at || ctxScan?.updatedAt ? new Date(ctxScan.created_at || ctxScan.updatedAt).getTime() : 0;
  const histTs = histScan?.created_at || histScan?.updatedAt ? new Date(histScan.created_at || histScan.updatedAt).getTime() : 0;
  const latestScan = ctxTs >= histTs ? (ctxScan || histScan) : (histScan || ctxScan);
  const pdTime = latestScan?.created_at || latestScan?.updatedAt;
  const pdAgeMs = pdTime ? (nowMs - new Date(pdTime).getTime()) : 0;
  const latestOutcome = latestScan?.outcome || latestScan?.pipeline_outcome;
  if (
    latestScan &&
    pdAgeMs <= 7 * 24 * 3600 * 1000 &&
    (latestOutcome === 'DISEASE_DIAGNOSED' || latestOutcome === 'POSSIBLE_DIAGNOSES' || latestOutcome === 'HEALTHY_PLANT')
  ) {
    const cropLabel = resolveLocalizedText(latestScan.crop || latestScan.crop_name || latestScan.cropSlug || latestScan.crop_slug || 'Crop', language);
    const disLabel = resolveLocalizedText(latestScan.disease || latestScan.disease_name || latestScan.disease_slug || 'Disease', language);
    const conf = latestScan.confidence != null ? ` (${(Number(latestScan.confidence) * 100).toFixed(0)}%)` : '';
    const isHealthy = latestOutcome === 'HEALTHY_PLANT';
    alerts.push({
      id: `pd-disease-${latestScan.request_id || disLabel}`,
      type: 'disease',
      category: 'Alerts',
      severity: isHealthy ? 'low' : 'high',
      link: '/plant-doctor',
      timestamp: pdTime || new Date().toISOString(),
      title: isHealthy
        ? {
            en: `Healthy Plant Confirmed: ${cropLabel}`,
            hi: `स्वस्थ पौधा पुष्टि: ${cropLabel}`,
            bn: `সুস্থ উদ্ভিদ নিশ্চিত হয়েছে: ${cropLabel}`,
          }
        : {
            en: `Disease Detected in ${cropLabel}: ${disLabel}`,
            hi: `${cropLabel} में रोग पहचान: ${disLabel}`,
            bn: `${cropLabel}-এ রোগ শনাক্ত: ${disLabel}`,
          },
      message: isHealthy
        ? {
            en: `Latest scan of ${cropLabel}${conf} shows no disease. Continue regular preventive care.`,
            hi: `${cropLabel} की नवीनतम जांच${conf} में कोई रोग नहीं मिला। नियमित देखभाल जारी रखें।`,
            bn: `${cropLabel}-এর সর্বশেষ পরীক্ষায়${conf} কোনো রোগ পাওয়া যায়নি। নিয়মিত পরিচর্যা চালিয়ে যান।`,
          }
        : {
            en: `PlantGuard diagnosed ${disLabel}${conf}. Follow CIB&RC/ICAR treatment guidance on Plant Doctor.`,
            hi: `PlantGuard ने ${disLabel}${conf} की पहचान की है। पौधा डॉक्टर पेज पर उपचार देखें।`,
            bn: `PlantGuard ${disLabel}${conf} শনাক্ত করেছে। উদ্ভিদ ডাক্তার পাতায় চিকিৎসা দেখুন।`,
          },
    });
  }

  // 7. Fresh Live Agriculture News (strictly within last 24 hours only)
  const articles = newsRes.status === 'fulfilled' ? (newsRes.value?.data?.articles || []) : [];
  const freshNews = articles
    .filter((a) => {
      if (!['Alert', 'Monsoon', 'Market', 'Subsidy'].includes(a.tag)) return false;
      const pubMs = a.publishedAt ? new Date(a.publishedAt).getTime() : NaN;
      return !Number.isNaN(pubMs) && (nowMs - pubMs) <= 24 * 3600 * 1000;
    })
    .slice(0, 2);

  for (const art of freshNews) {
    const cleanHeadline = resolveLocalizedText(art.title, language);
    const cleanSource = resolveLocalizedText(art.source || 'News', language);
    const cleanTag = resolveLocalizedText(art.tag || 'Agri', language);
    alerts.push({
      id: `news-${art.id}`,
      type: 'news',
      category: 'Updates',
      severity: 'medium',
      externalUrl: art.url,
      timestamp: art.publishedAt,
      title: {
        en: `${cleanTag} News (${cleanSource})`,
        hi: `${cleanTag} समाचार (${cleanSource})`,
        bn: `${cleanTag} সংবাদ (${cleanSource})`,
      },
      message: {
        en: resolveLocalizedText(art.title, 'en') || cleanHeadline,
        hi: resolveLocalizedText(art.title, 'hi') || cleanHeadline,
        bn: resolveLocalizedText(art.title, 'bn') || cleanHeadline,
      },
    });
  }

  alerts.sort((a, b) => {
    if (a.severity === 'high' && b.severity !== 'high') return -1;
    if (b.severity === 'high' && a.severity !== 'high') return 1;
    return new Date(b.timestamp || 0) - new Date(a.timestamp || 0);
  });

    const mapped = alerts.map((a) => ({
      ...a,
      titleText: resolveLocalizedText(a.title, language),
      messageText: resolveLocalizedText(a.message, language),
    }));
    _notifCache = { key: language, ts: Date.now(), value: mapped };
    return mapped;
  })();

  try {
    return await _inflightNotifPromise;
  } finally {
    _inflightNotifPromise = null;
  }
}
