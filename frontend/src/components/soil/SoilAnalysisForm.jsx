import React, { useState, useEffect, useRef, useCallback } from 'react';
import soilService from '../../services/soilService';
import dataBridgeService from '../../services/dataBridgeService';
import { useLanguage } from '../../context/LanguageContext';
import soilTranslations from '../../i18n/soilTranslations';
import { RefreshCw, Link2 } from 'lucide-react';

const SYNC_UI_LABELS = {
  en: {
    bannerTitle: 'Connected Farm Data Fetched from Other Pages',
    bannerSub: 'Fields below are automatically pre-filled from your Profile, Weather, Irrigation, Water, Yield, Plant Doctor & Soil History.',
    refreshBtn: 'Refresh Sync',
    syncing: 'Fetching...',
    fieldsPreFilled: 'fields pre-filled',
    noExternalYet: 'Fill your Profile, Weather, Irrigation, Water, Yield or Plant Doctor pages anytime to auto-populate soil fields.',
    sources: {
      profile: 'Profile',
      weather: 'Weather',
      irrigation: 'Irrigation',
      water: 'Water Management',
      yield: 'Yield Prediction',
      plantDoctor: 'Plant Doctor',
      soilHistory: 'Previous Soil Test',
      manual: 'Manual'
    },
    chips: {
      profile: 'Profile',
      weather: 'Weather',
      irrigation: 'Irrigation',
      water: 'Water',
      yield: 'Yield',
      plantDoctor: 'Plant Doctor',
      sources: 'sources',
      acre: 'acre'
    },
    syncedTag: 'Synced from'
  },
  hi: {
    bannerTitle: 'अन्य पेजों से जुड़ा फार्म डेटा प्राप्त हुआ',
    bannerSub: 'नीचे दिए गए फ़ील्ड आपकी प्रोफ़ाइल, मौसम, सिंचाई, जल प्रबंधन, उपज, प्लांट डॉक्टर और पिछले मिट्टी परीक्षण से स्वतः भरे गए हैं।',
    refreshBtn: 'डेटा रीफ़्रेश करें',
    syncing: 'लोड हो रहा है...',
    fieldsPreFilled: 'फ़ील्ड स्वतः भरे गए',
    noExternalYet: 'ऑटो-फ़िल के लिए प्रोफ़ाइल, मौसम, सिंचाई, जल या उपज पेज में डेटा दर्ज करें।',
    sources: {
      profile: 'प्रोफ़ाइल',
      weather: 'मौसम',
      irrigation: 'सिंचाई',
      water: 'जल प्रबंधन',
      yield: 'उपज अनुमान',
      plantDoctor: 'प्लांट डॉक्टर',
      soilHistory: 'पिछला मिट्टी परीक्षण',
      manual: 'मैनुअल'
    },
    chips: {
      profile: 'प्रोफ़ाइल',
      weather: 'मौसम',
      irrigation: 'सिंचाई',
      water: 'जल स्रोत',
      yield: 'उपज',
      plantDoctor: 'प्लांट डॉक्टर',
      sources: 'स्रोत',
      acre: 'एकड़'
    },
    syncedTag: 'स्रोत:'
  },
  bn: {
    bannerTitle: 'অন্যান্য পেজ থেকে খামারের সংযুক্ত তথ্য আনা হয়েছে',
    bannerSub: 'নিচের তথ্যগুলো আপনার প্রোফাইল, আবহাওয়া, সেচ, জল ব্যবস্থাপনা, ফলন, প্ল্যান্ট ডক্টর এবং পূর্ববর্তী মাটি পরীক্ষা থেকে স্বয়ংক্রিয়ভাবে পূরণ করা হয়েছে।',
    refreshBtn: 'তথ্য রিফ্রেশ করুন',
    syncing: 'আনা হচ্ছে...',
    fieldsPreFilled: 'টি ঘর পূরণ হয়েছে',
    noExternalYet: 'স্বয়ংক্রিয় পূরণের জন্য প্রোফাইল, আবহাওয়া, সেচ, জল বা ফলন পেজে তথ্য দিন।',
    sources: {
      profile: 'প্রোফাইল',
      weather: 'আবহাওয়া',
      irrigation: 'সেচ',
      water: 'জল ব্যবস্থাপনা',
      yield: 'ফলন অনুমান',
      plantDoctor: 'প্ল্যান্ট ডক্টর',
      soilHistory: 'পূর্ববর্তী মাটি পরীক্ষা',
      manual: 'হাতে লেখা'
    },
    chips: {
      profile: 'প্রোফাইল',
      weather: 'আবহাওয়া',
      irrigation: 'সেচ',
      water: 'জলের উৎস',
      yield: 'ফলন',
      plantDoctor: 'প্ল্যান্ট ডক্টর',
      sources: 'টি উৎস',
      acre: 'একর'
    },
    syncedTag: 'তথ্যসূত্র:'
  }
};

const SoilObservationForm = ({ onAnalysisComplete }) => {
  const { language } = useLanguage();
  const t = soilTranslations[language]?.form ?? soilTranslations.en.form;
  const ui = SYNC_UI_LABELS[language] ?? SYNC_UI_LABELS.en;
  const steps = t.steps;
  const enSteps = soilTranslations.en.form.steps;

  const [analyzing,       setAnalyzing]       = useState(false);
  const [syncingPages,    setSyncingPages]    = useState(true);
  const [currentStep,     setCurrentStep]     = useState(0);
  const [answers,         setAnswers]         = useState({});
  const [fieldSources,    setFieldSources]    = useState({});
  const [connectedData,   setConnectedData]   = useState(null);
  const [error,           setError]           = useState(null);
  const touchedKeysRef = useRef(new Set());

  const syncFromAllPages = useCallback(async () => {
    setSyncingPages(true);
    try {
      const { prefillAnswers, fieldSources: nextSources, connectedSummary } =
        await dataBridgeService.getSoilPrefillFromOtherPages();

      setConnectedData(connectedSummary);
      setAnswers((prev) => {
        const merged = { ...prev };
        Object.entries(prefillAnswers || {}).forEach(([key, val]) => {
          if (val && !touchedKeysRef.current.has(key)) {
            merged[key] = val;
          }
        });
        return merged;
      });
      setFieldSources((prev) => {
        const mergedSrc = { ...prev };
        Object.entries(nextSources || {}).forEach(([key, src]) => {
          if (!touchedKeysRef.current.has(key)) {
            mergedSrc[key] = src;
          }
        });
        return mergedSrc;
      });
    } catch (err) {
      console.warn('Cross-page soil sync warning:', err);
    } finally {
      setSyncingPages(false);
    }
  }, []);

  useEffect(() => {
    syncFromAllPages();
    const onCtxChange = () => syncFromAllPages();
    window.addEventListener('agrisathi_farmer_context_updated', onCtxChange);
    window.addEventListener('agrisathi_irrigation_updated', onCtxChange);
    return () => {
      window.removeEventListener('agrisathi_farmer_context_updated', onCtxChange);
      window.removeEventListener('agrisathi_irrigation_updated', onCtxChange);
    };
  }, [syncFromAllPages]);

  const step          = steps[currentStep];
  const enStep        = enSteps[currentStep] || step;
  const isStepComplete = step.questions.every((q) => answers[q.key]);
  const isLastStep    = currentStep === steps.length - 1;
  const progress      = ((currentStep + 1) / steps.length) * 100;
  const syncedCount   = Object.keys(fieldSources).filter((k) => fieldSources[k] && fieldSources[k] !== 'manual').length;

  const handleChange = (key, value) => {
    touchedKeysRef.current.add(key);
    setAnswers((prev) => ({ ...prev, [key]: value }));
    setFieldSources((prev) => ({ ...prev, [key]: 'manual' }));
  };

  const handleSubmit = async () => {
    setAnalyzing(true);
    setError(null);
    try {
      const payload = {
        ...answers,
        crossPageContext: connectedData || null
      };
      const result = await soilService.analyzeObservation(payload);
      dataBridgeService.saveLatestSoilData(result);
      onAnalysisComplete(result);
    } catch (err) {
      setError(t.error);
      console.error('Analysis error:', err);
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto bg-white rounded-xl shadow-lg p-6">
      {/* Header */}
      <div className="mb-6 text-center border-b pb-5">
        <h2 className="text-3xl font-bold text-green-700 mb-2">{t.title}</h2>
        <p className="text-gray-600 text-lg">{t.subtitle}</p>
        <p className="text-sm text-gray-500 mt-2">{t.hint}</p>
      </div>

      {/* Connected Cross-Page Data Panel */}
      <div className="mb-6 p-4 rounded-xl bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-emerald-700" />
            <h3 className="text-sm font-bold text-emerald-900">{ui.bannerTitle}</h3>
            {syncedCount > 0 && (
              <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-emerald-600 text-white">
                {syncedCount} {ui.fieldsPreFilled}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={syncFromAllPages}
            disabled={syncingPages}
            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-lg bg-white text-emerald-800 border border-emerald-300 hover:bg-emerald-100 transition disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingPages ? 'animate-spin' : ''}`} />
            {syncingPages ? ui.syncing : ui.refreshBtn}
          </button>
        </div>

        <p className="text-xs text-emerald-800 mb-3">{ui.bannerSub}</p>

        {connectedData ? (
          <div className="flex flex-wrap gap-2 text-xs">
            {(connectedData.profile?.city || connectedData.profile?.primaryCrop || connectedData.profile?.soilType) && (
              <span className="px-2.5 py-1 rounded-md bg-white border border-emerald-200 text-gray-700">
                <strong>{ui.chips.profile}:</strong>{' '}
                {[
                  typeof connectedData.profile.city === 'string' ? connectedData.profile.city : '',
                  connectedData.profile.landSize ? `${connectedData.profile.landSize} ${ui.chips.acre}` : '',
                  typeof connectedData.profile.primaryCrop === 'string' ? connectedData.profile.primaryCrop : '',
                  typeof connectedData.profile.soilType === 'string' ? connectedData.profile.soilType : ''
                ].filter(Boolean).join(' · ')}
              </span>
            )}
            {connectedData.weather && (
              <span className="px-2.5 py-1 rounded-md bg-white border border-sky-200 text-gray-700">
                <strong>{ui.chips.weather}:</strong>{' '}
                {String(connectedData.weather.temperature ?? '--')}°C · {String(connectedData.weather.humidity ?? '--')}% · {String(connectedData.weather.season ?? '')}
              </span>
            )}
            {connectedData.irrigation?.crop && (
              <span className="px-2.5 py-1 rounded-md bg-white border border-blue-200 text-gray-700">
                <strong>{ui.chips.irrigation}:</strong>{' '}
                {String(connectedData.irrigation.crop)}{connectedData.irrigation.frequency ? ` (${String(connectedData.irrigation.frequency)})` : ''}
              </span>
            )}
            {Number(connectedData.water?.sourceCount) > 0 && (
              <span className="px-2.5 py-1 rounded-md bg-white border border-cyan-200 text-gray-700">
                <strong>{ui.chips.water}:</strong>{' '}
                {Number(connectedData.water.sourceCount)} {ui.chips.sources}
                {Array.isArray(connectedData.water.sourceTypes) && connectedData.water.sourceTypes.length ? ` (${connectedData.water.sourceTypes.join(', ')})` : ''}
              </span>
            )}
            {connectedData.yield?.crop && (
              <span className="px-2.5 py-1 rounded-md bg-white border border-amber-200 text-gray-700">
                <strong>{ui.chips.yield}:</strong>{' '}
                {String(connectedData.yield.crop)}{connectedData.yield.predictedYield ? ` (${String(connectedData.yield.predictedYield)})` : ''}
              </span>
            )}
            {connectedData.plantDoctor?.crop && (
              <span className="px-2.5 py-1 rounded-md bg-white border border-rose-200 text-gray-700">
                <strong>{ui.chips.plantDoctor}:</strong>{' '}
                {String(connectedData.plantDoctor.crop)} · {String(connectedData.plantDoctor.healthStatus ?? '')}
              </span>
            )}
          </div>
        ) : (
          <p className="text-xs text-gray-500">{ui.noExternalYet}</p>
        )}
      </div>

      {/* Progress Bar */}
      <div className="mb-8">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-semibold text-gray-700">
            {t.stepLabel} {currentStep + 1} {t.of} {steps.length}
          </span>
          <span className="text-sm text-gray-500">{Math.round(progress)}{t.complete}</span>
        </div>
        <div className="w-full bg-gray-200 rounded-full h-3">
          <div className="bg-green-600 h-3 rounded-full transition-all duration-300" style={{ width: `${progress}%` }} />
        </div>
        <div className="flex justify-around mt-3">
          {steps.map((s, idx) => (
            <div key={idx} className="flex flex-col items-center gap-1">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition-all ${
                idx < currentStep  ? 'bg-green-600 text-white' :
                idx === currentStep ? 'bg-green-400 text-green-900 ring-2 ring-green-200' :
                'bg-gray-200 text-gray-400'
              }`}>
                {idx < currentStep ? '✓' : s.icon}
              </div>
              <span className={`text-xs ${idx === currentStep ? 'text-green-600 font-semibold' : 'text-gray-400'}`}>
                {s.title}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Step Title */}
      <div className="mb-6 p-4 bg-green-50 rounded-lg border-l-4 border-green-600">
        <h3 className="text-xl font-bold text-gray-800">{step.icon} {step.title}</h3>
        <p className="text-sm text-gray-500 mt-1">{t.answerAll}</p>
      </div>

      {/* Questions */}
      <div className="space-y-5">
        {step.questions.map((q, qIdx) => {
          const enQ = enStep.questions[qIdx] || q;
          const srcKey = fieldSources[q.key];
          return (
            <div key={q.key} className="mb-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <label className="block text-gray-700 font-semibold">{q.label}</label>
                {srcKey && srcKey !== 'manual' && answers[q.key] && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800 border border-emerald-200">
                    ✓ {ui.syncedTag} {ui.sources[srcKey] || srcKey}
                  </span>
                )}
              </div>
              <select
                value={answers[q.key] || ''}
                onChange={(e) => handleChange(q.key, e.target.value)}
                className="w-full p-4 border-2 border-gray-300 rounded-lg focus:border-green-500 focus:outline-none text-base"
                required
              >
                <option value="">{t.selectAnswer}</option>
                {q.options.map((opt, oIdx) => {
                  const canonicalVal = enQ.options?.[oIdx] ?? opt;
                  return (
                    <option key={canonicalVal} value={canonicalVal}>{opt}</option>
                  );
                })}
              </select>
              {answers[q.key] && (
                <p className="mt-1 text-sm text-green-600 font-medium">{t.recorded}</p>
              )}
            </div>
          );
        })}
      </div>

      {/* Navigation */}
      <div className="flex justify-between items-center mt-8 pt-6 border-t">
        <button
          type="button"
          onClick={() => setCurrentStep((p) => p - 1)}
          className={`px-6 py-3 bg-gray-200 text-gray-700 rounded-lg font-semibold hover:bg-gray-300 transition ${currentStep === 0 ? 'invisible' : ''}`}
        >
          {t.previous}
        </button>

        {!isLastStep ? (
          <button
            type="button"
            onClick={() => setCurrentStep((p) => p + 1)}
            disabled={!isStepComplete}
            className={`px-6 py-3 rounded-lg font-semibold transition ${
              isStepComplete ? 'bg-green-600 text-white hover:bg-green-700' : 'bg-gray-300 text-gray-500 cursor-not-allowed'
            }`}
          >
            {t.next}
          </button>
        ) : (
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!isStepComplete || analyzing}
            className={`px-8 py-3 rounded-lg font-bold text-lg transition ${
              isStepComplete && !analyzing ? 'bg-green-600 text-white hover:bg-green-700 shadow-lg' : 'bg-gray-300 text-gray-500 cursor-not-allowed'
            }`}
          >
            {analyzing ? t.analysing : t.startAnalysis}
          </button>
        )}
      </div>

      {error && <p className="mt-4 text-center text-red-600 font-medium">{error}</p>}

      {/* Tip */}
      <div className="mt-6 p-4 bg-blue-50 rounded-lg border border-blue-200">
        <p className="text-sm text-blue-800">{t.tip}</p>
      </div>
    </div>
  );
};

export default SoilObservationForm;