import React, { useState, useEffect, useRef } from 'react';
import {
  Camera, Upload, ShieldAlert, CheckCircle2, AlertTriangle, HelpCircle,
  Leaf, FlaskConical, Sprout, FileText, BookOpen, RefreshCw,
  ExternalLink, Info, ChevronDown, ChevronUp, ShieldCheck, XCircle
} from 'lucide-react';
import { toast } from 'react-toastify';
import { useLanguage } from '../context/LanguageContext';
import plantDiseaseText from '../i18n/plantDisease';
import plantDiseaseService from '../services/plantDiseaseService';
import api from '../services/api';
import { saveFarmerSectionInput } from '../utils/farmerContextStore';
import dataBridgeService from '../services/dataBridgeService';

const INDIAN_STATES = [
  '', 'West Bengal', 'Andhra Pradesh', 'Bihar', 'Gujarat', 'Haryana',
  'Himachal Pradesh', 'Jammu and Kashmir', 'Karnataka', 'Madhya Pradesh',
  'Maharashtra', 'Odisha', 'Punjab', 'Rajasthan', 'Tamil Nadu', 'Telangana',
  'Uttar Pradesh', 'Uttarakhand', 'Assam'
];

const OUTCOME_STYLES = {
  DISEASE_DIAGNOSED: { bg: 'bg-amber-50 border-amber-300', text: 'text-amber-900', icon: AlertTriangle },
  POSSIBLE_DIAGNOSES: { bg: 'bg-yellow-50 border-yellow-300', text: 'text-yellow-900', icon: HelpCircle },
  HEALTHY_PLANT: { bg: 'bg-emerald-50 border-emerald-300', text: 'text-emerald-900', icon: CheckCircle2 },
  NON_PLANT_IMAGE: { bg: 'bg-red-50 border-red-300', text: 'text-red-900', icon: XCircle },
  QUALITY_REJECTED: { bg: 'bg-orange-50 border-orange-300', text: 'text-orange-900', icon: ShieldAlert },
  UNSUPPORTED_CROP: { bg: 'bg-slate-50 border-slate-300', text: 'text-slate-900', icon: Info },
  UNKNOWN_DISEASE: { bg: 'bg-purple-50 border-purple-300', text: 'text-purple-900', icon: HelpCircle },
  UNCERTAIN_PLANT: { bg: 'bg-orange-50 border-orange-300', text: 'text-orange-900', icon: HelpCircle },
  UNCERTAIN_HEALTH: { bg: 'bg-yellow-50 border-yellow-300', text: 'text-yellow-900', icon: HelpCircle },
};

const TOXICITY_BADGE = {
  Green: 'bg-emerald-100 text-emerald-800 border-emerald-400',
  Blue: 'bg-blue-100 text-blue-800 border-blue-400',
  Yellow: 'bg-yellow-100 text-yellow-800 border-yellow-400',
  Red: 'bg-red-100 text-red-800 border-red-400',
};

export default function PlantDiseaseDetection() {
  const { language } = useLanguage();
  const txt = plantDiseaseText[language] || plantDiseaseText.en;
  const txtVal = (v) => (v && typeof v === 'object' ? (v[language] || v.en || Object.values(v)[0] || '') : v);
  const prevLangRef = useRef(language);

  const [mode, setMode] = useState('single'); // single | multi | followup
  const [singleFile, setSingleFile] = useState(null);
  const [singlePreview, setSinglePreview] = useState(null);

  const [closeupFile, setCloseupFile] = useState(null);
  const [wholePlantFile, setWholePlantFile] = useState(null);
  const [undersideFile, setUndersideFile] = useState(null);

  const [showContext, setShowContext] = useState(false);
  const [context, setContext] = useState({
    crop_hint: '',
    variety: '',
    state: 'West Bengal',
    district: '',
    block: '',
    plant_age_days: '',
    growth_stage: '',
    affected_parts: 'leaf',
    affected_area_pct: '',
    recent_rainfall: '',
    irrigation_pattern: '',
    soil_condition: '',
    recent_pesticide: '',
    days_since_last_treatment: '',
  });

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [activeTab, setActiveTab] = useState('organic');

  // Follow-up state
  const [baseImg, setBaseImg] = useState(null);
  const [followImg, setFollowImg] = useState(null);
  const [daysElapsed, setDaysElapsed] = useState('7');
  const [treatmentApplied, setTreatmentApplied] = useState('');
  const [followupResult, setFollowupResult] = useState(null);

  const [supportedCrops, setSupportedCrops] = useState([]);
  const [cropChoice, setCropChoice] = useState('');
  const [cropError, setCropError] = useState(false);
  const [scanHistory, setScanHistory] = useState([]);
  const [expandedScanId, setExpandedScanId] = useState(null);
  const [pdFeedback, setPdFeedback] = useState(null);
  const [showPdDislike, setShowPdDislike] = useState(false);
  const [pdSuggestedDisease, setPdSuggestedDisease] = useState('');
  const [pdFeedbackNote, setPdFeedbackNote] = useState('');
  const [submittingPdFb, setSubmittingPdFb] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.get('/plant-disease/history', { silent: true })
      .then((res) => {
        if (!cancelled && Array.isArray(res.data?.history)) {
          setScanHistory(res.data.history);
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [result]);

  useEffect(() => {
    plantDiseaseService.getSupportedCrops(language)
      .then((d) => setSupportedCrops(d.crops || []))
      .catch(() => {});
  }, [language]);

  // Connect Profile & Weather into Plant Doctor initial context
  useEffect(() => {
    (async () => {
      try {
        const wx = await dataBridgeService.getAutoLocationAndWeather();
        setContext((prev) => ({
          ...prev,
          state: wx.state || prev.state,
          district: prev.district || wx.district || wx.city || '',
          recent_rainfall: prev.recent_rainfall || (Number(wx.rainfall) > 10 ? 'heavy' : Number(wx.rainfall) > 2 ? 'moderate' : Number(wx.rainfall) > 0 ? 'light' : 'none'),
        }));
      } catch (_) {}
    })();
  }, []);

  const handleSingleSelect = (file) => {
    if (!file) return;
    setSingleFile(file);
    setSinglePreview(URL.createObjectURL(file));
    setResult(null);
  };

  const cleanContext = () => {
    const out = {};
    Object.entries(context).forEach(([k, v]) => {
      if (v !== '' && v !== null) {
        if (k === 'affected_parts') {
          out[k] = String(v).split(',').map((s) => s.trim()).filter(Boolean);
        } else if (['plant_age_days', 'affected_area_pct', 'days_since_last_treatment'].includes(k)) {
          const n = Number(v);
          if (!Number.isNaN(n)) out[k] = n;
        } else {
          out[k] = v;
        }
      }
    });
    return out;
  };

  const runDiagnose = async (overrideLang) => {
    const reqLang = typeof overrideLang === 'string' ? overrideLang : language;
    const reqTxt = plantDiseaseText[reqLang] || plantDiseaseText.en;
    const effectiveCrop = String(context.crop_hint || '').trim();
    if (!effectiveCrop) {
      setCropError(true);
      toast.error(reqTxt.toasts.needCropName);
      return;
    }
    setCropError(false);
    setLoading(true);
    setResult(null);
    try {
      const ctx = cleanContext();
      let data;
      if (mode === 'single') {
        if (!singleFile) {
          toast.warning(reqTxt.toasts.needSingleImg);
          setLoading(false);
          return;
        }
        data = await plantDiseaseService.diagnoseSingle(singleFile, reqLang, ctx);
      } else {
        if (!closeupFile) {
          toast.warning(reqTxt.toasts.needCloseupImg);
          setLoading(false);
          return;
        }
        data = await plantDiseaseService.diagnoseMultiView({
          closeupLeaf: closeupFile,
          wholePlant: wholePlantFile,
          leafUnderside: undersideFile,
          lang: reqLang,
          contextObj: ctx,
        });
      }
      setResult(data);
      setPdFeedback(null);
      setShowPdDislike(false);
      setPdSuggestedDisease('');
      setPdFeedbackNote('');
      saveFarmerSectionInput('plantDoctor', {
        outcome: data.pipeline_outcome,
        crop: data.stage_c_crop?.crop_name || context.crop_hint,
        cropSlug: data.stage_c_crop?.crop_slug || context.crop_hint,
        health: data.stage_d_health?.status,
        disease: data.stage_e_disease?.disease_name,
        confidence: data.stage_e_disease?.confidence,
        message: data.message,
      });
      if (typeof overrideLang !== 'string') {
        setActiveTab('organic');
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || reqTxt.toasts.diagnosisFail);
    } finally {
      setLoading(false);
    }
  };

  const runFollowup = async (overrideLang) => {
    const reqLang = typeof overrideLang === 'string' ? overrideLang : language;
    const reqTxt = plantDiseaseText[reqLang] || plantDiseaseText.en;
    if (!baseImg || !followImg) {
      toast.warning(reqTxt.toasts.needBothImgs);
      return;
    }
    setLoading(true);
    try {
      const res = await plantDiseaseService.compareFollowup({
        baselineImage: baseImg,
        followupImage: followImg,
        daysElapsed,
        treatmentApplied,
        lang: reqLang,
      });
      setFollowupResult(res);
    } catch (err) {
      toast.error(reqTxt.toasts.followupFail);
    } finally {
      setLoading(false);
    }
  };

  // Automatically refresh diagnosis / follow-up text when user switches UI language
  useEffect(() => {
    if (prevLangRef.current === language) return;
    prevLangRef.current = language;
    if ((mode === 'single' && result && singleFile) || (mode === 'multi' && result && closeupFile)) {
      runDiagnose(language);
    } else if (mode === 'followup' && followupResult && baseImg && followImg) {
      runFollowup(language);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language]);

  const translateStatus = (val) => {
    if (!val) return '—';
    return txt.statusValues?.[val] || val.replace(/_/g, ' ');
  };

  const sheet = result?.instruction_sheet;
  const outcomeMeta = OUTCOME_STYLES[result?.pipeline_outcome] || OUTCOME_STYLES.UNCERTAIN_HEALTH;
  const OutcomeIcon = outcomeMeta.icon;

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-12">
      {/* Header */}
      <div className="bg-gradient-to-r from-emerald-900 via-green-800 to-teal-800 text-white rounded-2xl p-6 shadow-lg">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-emerald-200 text-xs font-semibold uppercase tracking-wider mb-1">
              <ShieldCheck className="w-4 h-4" />
              {txt.evidenceBadge}
            </div>
            <h1 className="text-2xl md:text-3xl font-bold">{txt.pageTitle}</h1>
            <p className="text-emerald-100 text-sm mt-1 max-w-3xl">{txt.pageSubtitle}</p>
          </div>
          {supportedCrops.length > 0 && (
            <div className="bg-white/10 backdrop-blur rounded-xl px-4 py-2 text-xs">
              <div className="font-semibold text-emerald-200 mb-1">
                {txt.supportedCropsLabel} ({supportedCrops.length})
              </div>
              <div className="flex flex-wrap gap-1 max-w-xs">
                {supportedCrops.map((c) => (
                  <span key={c.slug || c.crop_slug} className="bg-emerald-950/50 px-2 py-0.5 rounded-full">
                    {typeof c.name === 'object' ? (c.name[language] || c.name.en || c.slug || c.crop_slug) : c.name}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Mode Switcher */}
        <div className="flex flex-wrap gap-2 mt-5">
          {[
            { id: 'single', label: txt.singleMode, icon: Leaf },
            { id: 'multi', label: txt.multiMode, icon: Camera },
            { id: 'followup', label: txt.followupMode, icon: RefreshCw },
          ].map((m) => {
            const Icon = m.icon;
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                onClick={() => setMode(m.id)}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition ${
                  active
                    ? 'bg-white text-emerald-900 shadow'
                    : 'bg-emerald-950/40 text-emerald-100 hover:bg-emerald-950/70'
                }`}
              >
                <Icon className="w-4 h-4" />
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* SINGLE OR MULTI-VIEW DIAGNOSIS WORKSPACE */}
      {(mode === 'single' || mode === 'multi') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Panel: Upload + Context */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-5 space-y-4">
              {mode === 'single' ? (
                <>
                  <h2 className="font-bold text-gray-800 flex items-center gap-2">
                    <Upload className="w-5 h-5 text-emerald-600" />
                    {txt.uploadLabel}
                  </h2>

                  <div className="border-2 border-dashed border-emerald-300 rounded-xl p-4 bg-emerald-50/40 text-center">
                    {singlePreview ? (
                      <div className="space-y-3">
                        <img
                          src={singlePreview}
                          alt="Uploaded plant preview"
                          className="max-h-64 mx-auto rounded-lg object-contain border border-gray-200"
                        />
                        <button
                          onClick={() => { setSingleFile(null); setSinglePreview(null); setResult(null); }}
                          className="text-xs text-red-600 hover:underline font-medium"
                        >
                          {txt.clearBtn}
                        </button>
                      </div>
                    ) : (
                      <p className="text-sm text-gray-600 py-6">{txt.uploadHint}</p>
                    )}

                    <div className="flex flex-wrap justify-center gap-3 mt-3">
                      <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-semibold hover:bg-emerald-700">
                        <Upload className="w-4 h-4" />
                        {txt.chooseImage}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => handleSingleSelect(e.target.files?.[0])}
                        />
                      </label>
                      <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 bg-white border border-emerald-600 text-emerald-700 rounded-lg text-sm font-semibold hover:bg-emerald-50">
                        <Camera className="w-4 h-4" />
                        {txt.cameraBtn}
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          className="hidden"
                          onChange={(e) => handleSingleSelect(e.target.files?.[0])}
                        />
                      </label>
                    </div>
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  <h2 className="font-bold text-gray-800 flex items-center gap-2">
                    <Camera className="w-5 h-5 text-emerald-600" />
                    {txt.multiViewTitle}
                  </h2>
                  {[
                    { label: txt.closeupLabel, file: closeupFile, setter: setCloseupFile },
                    { label: txt.wholePlantLabel, file: wholePlantFile, setter: setWholePlantFile },
                    { label: txt.undersideLabel, file: undersideFile, setter: setUndersideFile },
                  ].map((slot) => (
                    <div key={slot.label} className="p-3 border border-gray-200 rounded-xl bg-gray-50 flex items-center justify-between gap-2">
                      <div className="text-xs">
                        <div className="font-semibold text-gray-800">{slot.label}</div>
                        <div className="text-gray-500">{slot.file ? slot.file.name : txt.noFileChosen}</div>
                      </div>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="text-xs max-w-[180px]"
                        onChange={(e) => slot.setter(e.target.files?.[0] || null)}
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Mandatory Crop Selector */}
              <div className={`text-xs p-3 rounded-xl border ${cropError ? 'border-red-400 bg-red-50/40' : 'border-emerald-200 bg-emerald-50/30'}`}>
                <label className="block font-bold text-gray-800 mb-1">
                  {txt.fields.cropHint}
                </label>
                <select
                  value={cropChoice}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCropChoice(val);
                    setCropError(false);
                    if (val === '__other__') {
                      setContext({ ...context, crop_hint: '' });
                    } else {
                      setContext({ ...context, crop_hint: val });
                    }
                  }}
                  className={`w-full border rounded-lg px-2.5 py-2 bg-white text-gray-800 font-medium ${cropError ? 'border-red-500 ring-1 ring-red-400' : 'border-emerald-300'}`}
                >
                  <option value="">{txt.selectAuto}</option>
                  {supportedCrops.map((c) => (
                    <option key={c.slug || c.crop_slug} value={c.slug || c.crop_slug}>
                      {typeof c.name === 'object' ? (c.name[language] || c.name.en || c.slug || c.crop_slug) : c.name}
                    </option>
                  ))}
                  <option value="__other__">{txt.otherCropOption}</option>
                </select>
                {cropChoice === '__other__' && (
                  <input
                    type="text"
                    value={context.crop_hint}
                    onChange={(e) => {
                      setCropError(false);
                      setContext({ ...context, crop_hint: e.target.value });
                    }}
                    placeholder={txt.otherCropPlaceholder}
                    className="mt-2 w-full border border-emerald-300 rounded-lg px-2.5 py-2 bg-white text-gray-800"
                  />
                )}
                <p className={`mt-1 text-[11px] ${cropError ? 'text-red-700 font-semibold' : 'text-gray-600'}`}>
                  {cropError ? txt.toasts.needCropName : txt.cropRequiredHelper}
                </p>
              </div>

              {/* Optional Farmer Context Accordion */}
              <div className="border border-gray-200 rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowContext(!showContext)}
                  className="w-full px-4 py-2.5 bg-gray-50 flex items-center justify-between text-xs font-semibold text-gray-700 hover:bg-gray-100"
                >
                  <span>{txt.contextToggle}</span>
                  {showContext ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
                {showContext && (
                  <div className="p-4 grid grid-cols-2 gap-3 text-xs bg-white">
                    <div>
                      <label className="block font-medium text-gray-600 mb-1">{txt.fields.state}</label>
                      <select
                        value={context.state}
                        onChange={(e) => setContext({ ...context, state: e.target.value })}
                        className="w-full border rounded-lg px-2 py-1.5"
                      >
                        {INDIAN_STATES.map((st) => (
                          <option key={st} value={st}>{st || txt.selectOption}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-gray-600 mb-1">{txt.fields.district}</label>
                      <input
                        type="text"
                        value={context.district}
                        onChange={(e) => setContext({ ...context, district: e.target.value })}
                        placeholder={txt.districtPlaceholder}
                        className="w-full border rounded-lg px-2 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-gray-600 mb-1">{txt.fields.block}</label>
                      <input
                        type="text"
                        value={context.block}
                        onChange={(e) => setContext({ ...context, block: e.target.value })}
                        className="w-full border rounded-lg px-2 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-gray-600 mb-1">{txt.fields.variety}</label>
                      <input
                        type="text"
                        value={context.variety}
                        onChange={(e) => setContext({ ...context, variety: e.target.value })}
                        className="w-full border rounded-lg px-2 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-gray-600 mb-1">{txt.fields.growthStage}</label>
                      <select
                        value={context.growth_stage}
                        onChange={(e) => setContext({ ...context, growth_stage: e.target.value })}
                        className="w-full border rounded-lg px-2 py-1.5"
                      >
                        <option value="">{txt.selectOption}</option>
                        <option value="nursery">{txt.growthStages.nursery}</option>
                        <option value="vegetative">{txt.growthStages.vegetative}</option>
                        <option value="flowering">{txt.growthStages.flowering}</option>
                        <option value="fruiting">{txt.growthStages.fruiting}</option>
                        <option value="harvest_near">{txt.growthStages.harvest_near}</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-gray-600 mb-1">{txt.fields.rainfall}</label>
                      <select
                        value={context.recent_rainfall}
                        onChange={(e) => setContext({ ...context, recent_rainfall: e.target.value })}
                        className="w-full border rounded-lg px-2 py-1.5"
                      >
                        <option value="">{txt.selectOption}</option>
                        <option value="none">{txt.rainfallOpts.none}</option>
                        <option value="light">{txt.rainfallOpts.light}</option>
                        <option value="moderate">{txt.rainfallOpts.moderate}</option>
                        <option value="heavy">{txt.rainfallOpts.heavy}</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-gray-600 mb-1">{txt.fields.irrigation}</label>
                      <select
                        value={context.irrigation_pattern}
                        onChange={(e) => setContext({ ...context, irrigation_pattern: e.target.value })}
                        className="w-full border rounded-lg px-2 py-1.5"
                      >
                        <option value="">{txt.selectOption}</option>
                        <option value="drip">{txt.irrigationOpts.drip}</option>
                        <option value="furrow">{txt.irrigationOpts.furrow}</option>
                        <option value="overhead_sprinkler">{txt.irrigationOpts.overhead_sprinkler}</option>
                        <option value="rainfed">{txt.irrigationOpts.rainfed}</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-gray-600 mb-1">{txt.fields.recentPesticide}</label>
                      <input
                        type="text"
                        value={context.recent_pesticide}
                        onChange={(e) => setContext({ ...context, recent_pesticide: e.target.value })}
                        placeholder={txt.pesticidePlaceholder}
                        className="w-full border rounded-lg px-2 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-gray-600 mb-1">{txt.fields.daysSince}</label>
                      <input
                        type="number"
                        min="0"
                        value={context.days_since_last_treatment}
                        onChange={(e) => setContext({ ...context, days_since_last_treatment: e.target.value })}
                        className="w-full border rounded-lg px-2 py-1.5"
                      />
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => runDiagnose()}
                disabled={loading}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold text-sm shadow transition flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    {txt.analyzing}
                  </>
                ) : (
                  <>
                    <Sprout className="w-4 h-4" />
                    {txt.runDiagnosis}
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Right Panel: Pipeline Output & Evidence Tabs */}
          <div className="lg:col-span-7 space-y-4">
            {!result && (
              <div className="bg-white rounded-2xl border border-gray-200 p-8 text-center text-gray-500">
                <Leaf className="w-12 h-12 text-emerald-300 mx-auto mb-3" />
                <p className="font-medium text-gray-700">{txt.emptyResultTitle}</p>
                <p className="text-xs mt-1">{txt.emptyResultSubtitle}</p>
              </div>
            )}

            {result && (
              <>
                {/* Pipeline Stage Summary Pills */}
                <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm space-y-4">
                  <div className={`border rounded-xl p-4 flex items-start gap-3 ${outcomeMeta.bg} ${outcomeMeta.text}`}>
                    <OutcomeIcon className="w-6 h-6 flex-shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wider opacity-75">
                        {txt.outcomeLabels?.[result.pipeline_outcome] || result.pipeline_outcome.replace(/_/g, ' ')}
                      </div>
                      <div className="text-lg font-bold mt-0.5">{result.message}</div>
                      {result.stage_e_disease?.scientific_name && (
                        <div className="text-xs italic mt-0.5">
                          {txt.causalScientific}: {result.stage_e_disease.scientific_name} ({result.stage_e_disease.disease_category})
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 5-Stage Breakdown */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                    <div className="p-2.5 rounded-lg bg-gray-50 border">
                      <div className="font-semibold text-gray-500">{txt.stageLabels.stageA}</div>
                      <div className={`font-bold mt-1 ${result.stage_a_quality?.passed ? 'text-emerald-700' : 'text-red-700'}`}>
                        {result.stage_a_quality?.passed ? txt.statusValues.PASSED : txt.statusValues.FAILED}
                      </div>
                      <div className="text-[11px] text-gray-500">
                        {txt.blurVar}: {result.stage_a_quality?.laplacian_variance}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-gray-50 border">
                      <div className="font-semibold text-gray-500">{txt.stageLabels.stageB}</div>
                      <div className="font-bold mt-1 text-gray-800">{translateStatus(result.stage_b_plant?.status)}</div>
                      {result.stage_b_plant && (
                        <div className="text-[11px] text-gray-500">
                          P({txt.statusValues.PLANT}): {(result.stage_b_plant.plant_probability * 100).toFixed(1)}%
                        </div>
                      )}
                    </div>
                    <div className="p-2.5 rounded-lg bg-gray-50 border">
                      <div className="font-semibold text-gray-500">{txt.stageLabels.stageC}</div>
                      <div className="font-bold mt-1 text-gray-800">
                        {txtVal(result.stage_c_crop?.crop_name) || translateStatus(result.stage_c_crop?.status)}
                      </div>
                      {result.stage_c_crop?.confidence != null && (
                        <div className="text-[11px] text-gray-500">
                          {(result.stage_c_crop.confidence * 100).toFixed(1)}%
                        </div>
                      )}
                    </div>
                    <div className="p-2.5 rounded-lg bg-gray-50 border">
                      <div className="font-semibold text-gray-500">{txt.stageLabels.stageD}</div>
                      <div className="font-bold mt-1 text-gray-800">{translateStatus(result.stage_d_health?.status)}</div>
                      {result.stage_d_health && (
                        <div className="text-[11px] text-gray-500">
                          P({txt.statusValues.HEALTHY}): {(result.stage_d_health.healthy_probability * 100).toFixed(1)}%
                        </div>
                      )}
                    </div>
                    <div className="p-2.5 rounded-lg bg-gray-50 border">
                      <div className="font-semibold text-gray-500">{txt.stageLabels.stageE}</div>
                      <div className="font-bold mt-1 text-gray-800 truncate" title={txtVal(result.stage_e_disease?.disease_name)}>
                        {txtVal(result.stage_e_disease?.disease_name) || translateStatus(result.stage_e_disease?.status)}
                      </div>
                      {result.stage_e_disease?.confidence != null && (
                        <div className="text-[11px] text-gray-500">
                          {(result.stage_e_disease.confidence * 100).toFixed(1)}%
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Quality Retake Guidance */}
                  {result.stage_a_quality?.guidance?.length > 0 && (
                    <div className="bg-orange-50 border border-orange-200 rounded-xl p-3 text-xs text-orange-900">
                      <div className="font-bold mb-1">{txt.qualityGuidance}:</div>
                      <ul className="list-disc pl-4 space-y-1">
                        {result.stage_a_quality.guidance.map((g, i) => <li key={i}>{g}</li>)}
                      </ul>
                    </div>
                  )}

                  {/* Severity Restraint & Alternatives */}
                  {result.stage_e_disease?.severity && (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-700 flex items-start gap-2">
                      <Info className="w-4 h-4 text-slate-500 flex-shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold">{txt.severityNote}: </span>
                        {result.stage_e_disease.severity.message}
                      </div>
                    </div>
                  )}

                  {result.stage_e_disease?.alternatives?.length > 1 && (
                    <div className="text-xs">
                      <div className="font-semibold text-gray-700 mb-1.5">{txt.alternatives}:</div>
                      <div className="flex flex-wrap gap-2">
                        {result.stage_e_disease.alternatives.map((alt) => (
                          <span key={alt.disease_slug} className="px-2.5 py-1 rounded-full bg-gray-100 border text-gray-700">
                            {alt.disease_name} — {(alt.confidence * 100).toFixed(1)}%
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Verified Treatment Advisory Tabs */}
                {sheet && (
                  <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
                    <div className="flex flex-wrap border-b bg-gray-50">
                      {[
                        { id: 'organic', label: txt.tabs.organic, icon: Sprout },
                        { id: 'chemical', label: txt.tabs.chemical, icon: FlaskConical },
                        { id: 'instructions', label: txt.tabs.instructions, icon: FileText },
                        { id: 'safety', label: txt.tabs.safety, icon: ShieldAlert },
                        { id: 'sources', label: txt.tabs.sources, icon: BookOpen },
                      ].map((tab) => {
                        const Icon = tab.icon;
                        return (
                          <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id)}
                            className={`flex items-center gap-1.5 px-4 py-3 text-xs font-semibold border-b-2 transition ${
                              activeTab === tab.id
                                ? 'border-emerald-600 text-emerald-700 bg-white'
                                : 'border-transparent text-gray-600 hover:text-gray-900'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="p-5 space-y-4 text-sm">
                      {/* Context Notes */}
                      {sheet.context_notes?.length > 0 && (
                        <div className="bg-teal-50 border border-teal-200 rounded-xl p-3 text-xs text-teal-900 space-y-1">
                          <div className="font-bold">{txt.contextNotesTitle}:</div>
                          {sheet.context_notes.map((n, i) => <div key={i}>• {n}</div>)}
                        </div>
                      )}

                      {/* ORGANIC & BIOLOGICAL TAB */}
                      {activeTab === 'organic' && (
                        <div className="space-y-4">
                          <div>
                            <h3 className="font-bold text-gray-800 mb-2">{txt.organicHeading}</h3>
                            {sheet.B_treatment.organic_options.length === 0 ? (
                              <p className="text-xs text-gray-500">{txt.noOrganicDoc}</p>
                            ) : (
                              <div className="space-y-3">
                                {sheet.B_treatment.organic_options.map((o) => (
                                  <div key={o.record_uid} className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-1.5 text-xs">
                                    <div className="font-bold text-emerald-900 text-sm">{o.product_or_practice}</div>
                                    <div><span className="font-semibold">{txt.labels.category}:</span> {o.category} | <span className="font-semibold">{txt.labels.dosage}:</span> {o.dosage}</div>
                                    <div><span className="font-semibold">{txt.labels.method}:</span> {o.application_method}</div>
                                    <div><span className="font-semibold">{txt.labels.limitations}:</span> {o.limitations}</div>
                                    <div><span className="font-semibold">{txt.labels.compatibility}:</span> {o.compatibility_safety}</div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          <div>
                            <h3 className="font-bold text-gray-800 mb-2">{txt.bioHeading}</h3>
                            {sheet.B_treatment.biological_options.length === 0 ? (
                              <p className="text-xs text-gray-500">{txt.noBioDoc}</p>
                            ) : (
                              <div className="space-y-3">
                                {sheet.B_treatment.biological_options.map((b) => (
                                  <div key={b.record_uid} className="p-3.5 rounded-xl border border-teal-200 bg-teal-50/40 space-y-1.5 text-xs">
                                    <div className="font-bold text-teal-900 text-sm">{b.bioagent_name}</div>
                                    <div><span className="font-semibold">{txt.labels.formulation}:</span> {b.formulation} | <span className="font-semibold">{txt.labels.dosage}:</span> {b.dosage}</div>
                                    <div><span className="font-semibold">{txt.labels.carrier}:</span> {b.water_volume_or_carrier}</div>
                                    <div><span className="font-semibold">{txt.labels.method}:</span> {b.application_method}</div>
                                    <div><span className="font-semibold">{txt.labels.limitations}:</span> {b.limitations}</div>
                                    <div className="text-amber-800"><span className="font-semibold">{txt.labels.compatibility}:</span> {b.compatibility_restrictions}</div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* CHEMICAL TAB */}
                      {activeTab === 'chemical' && (
                        <div className="space-y-3">
                          {sheet.B_treatment.chemical_options.length === 0 ? (
                            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 text-xs">
                              <div className="font-bold text-sm mb-1">{txt.noVerifiedChemical}</div>
                              <p>{txt.noChemDetail}</p>
                            </div>
                          ) : (
                            sheet.B_treatment.chemical_options.map((c) => (
                              <div key={c.record_uid} className="p-4 rounded-xl border border-blue-200 bg-blue-50/30 space-y-2 text-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="font-bold text-blue-950 text-sm">
                                    {c.registered_formulation} ({c.active_ingredient})
                                  </div>
                                  <span className={`px-2 py-0.5 rounded-full border font-semibold ${TOXICITY_BADGE[c.toxicity_label_color] || 'bg-gray-100'}`}>
                                    {c.toxicity_classification}
                                  </span>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                                  <div><span className="font-semibold">{txt.labels.approvedCrop}:</span> {c.approved_crop}</div>
                                  <div><span className="font-semibold">{txt.labels.approvedTarget}:</span> {c.approved_target}</div>
                                  <div><span className="font-semibold">{txt.labels.exactDosage}:</span> {c.dosage_value} ({c.dose_basis})</div>
                                  <div><span className="font-semibold">{txt.labels.waterVolume}:</span> {c.water_volume}</div>
                                  <div><span className="font-semibold">{txt.labels.phi}:</span> {c.pre_harvest_interval}</div>
                                  <div><span className="font-semibold">{txt.labels.rei}:</span> {c.re_entry_interval}</div>
                                  <div><span className="font-semibold">{txt.labels.sprayInterval}:</span> {c.interval_days}</div>
                                  <div><span className="font-semibold">{txt.labels.maxLimit}:</span> {c.max_application_limit}</div>
                                </div>
                                <div><span className="font-semibold">{txt.labels.method}:</span> {c.application_method}</div>
                                <div><span className="font-semibold">{txt.labels.compatibility}:</span> {c.compatibility_restrictions}</div>
                                <div className="text-gray-500">{txt.labels.ref}: {c.cibrc_registration_ref} · {txt.labels.verified}: {c.last_verified}</div>
                              </div>
                            ))
                          )}
                        </div>
                      )}

                      {/* COMPLETE A-F INSTRUCTION SHEET TAB */}
                      {activeTab === 'instructions' && (
                        <div className="space-y-4 text-xs">
                          <div className="p-3.5 border rounded-xl">
                            <h4 className="font-bold text-sm text-emerald-900 mb-1.5">{sheet.headings.A}</h4>
                            <p><span className="font-semibold">{txt.labels.crop}:</span> {sheet.A_diagnosis.crop_affected} (<em>{sheet.A_diagnosis.crop_scientific_name}</em>)</p>
                            <p><span className="font-semibold">{txt.labels.condition}:</span> {sheet.A_diagnosis.disease_identified} (<em>{sheet.A_diagnosis.disease_scientific_name}</em>)</p>
                            <p className="mt-1"><span className="font-semibold">{txt.labels.earlySymptoms}:</span> {sheet.A_diagnosis.early_symptoms}</p>
                            <p><span className="font-semibold">{txt.labels.advancedSymptoms}:</span> {sheet.A_diagnosis.advanced_symptoms}</p>
                            <p><span className="font-semibold">{txt.labels.transmission}:</span> {sheet.A_diagnosis.transmission_mechanism}</p>
                            <p><span className="font-semibold">{txt.labels.favourableConditions}:</span> {sheet.A_diagnosis.favourable_conditions}</p>
                            <p className="mt-1 text-amber-900 bg-amber-50 p-2 rounded"><span className="font-semibold">{txt.differentialNote}:</span> {sheet.A_diagnosis.differential_diagnosis_notes}</p>
                          </div>

                          <div className="p-3.5 border rounded-xl">
                            <h4 className="font-bold text-sm text-emerald-900 mb-1.5">{sheet.headings.B}</h4>
                            <p><span className="font-semibold">{txt.labels.organicCount}:</span> {sheet.B_treatment.organic_options.length}</p>
                            <p><span className="font-semibold">{txt.labels.bioCount}:</span> {sheet.B_treatment.biological_options.length}</p>
                            <p><span className="font-semibold">{txt.labels.chemStatus}:</span> {sheet.B_treatment.chemical_availability_status}</p>
                            <div className="mt-1.5">
                              <span className="font-semibold">{txt.labels.preventiveMeasures}:</span>
                              <ul className="list-disc pl-4 mt-0.5">
                                {sheet.B_treatment.preventive_alternatives.map((p, i) => <li key={i}>{p}</li>)}
                              </ul>
                            </div>
                          </div>

                          <div className="p-3.5 border rounded-xl">
                            <h4 className="font-bold text-sm text-emerald-900 mb-1.5">{sheet.headings.C}</h4>
                            {sheet.C_dosage.length === 0 ? (
                              <p className="text-gray-600">{txt.noVerifiedChemical}</p>
                            ) : sheet.C_dosage.map((d, i) => (
                              <div key={i} className="mb-2 pb-2 border-b last:border-b-0">
                                <div className="font-semibold">{d.product} ({d.active_ingredient})</div>
                                <div>{txt.labels.dosage}: {d.exact_verified_dosage} · {txt.labels.water}: {d.water_quantity}</div>
                                <div>{txt.labels.area}: {d.area_covered}</div>
                                <div>{txt.labels.example}: {d.calculation_example}</div>
                              </div>
                            ))}
                          </div>

                          <div className="p-3.5 border rounded-xl">
                            <h4 className="font-bold text-sm text-emerald-900 mb-1.5">{sheet.headings.D}</h4>
                            {sheet.D_application.length === 0 ? (
                              <p className="text-gray-600">{txt.labels.noChemD}</p>
                            ) : sheet.D_application.map((a, i) => (
                              <div key={i} className="mb-2 pb-2 border-b last:border-b-0 space-y-0.5">
                                <div className="font-semibold">{a.product}</div>
                                <div><span className="font-semibold">{txt.labels.preparation}:</span> {a.preparation_procedure}</div>
                                <div><span className="font-semibold">{txt.labels.equipment}:</span> {a.equipment_required}</div>
                                <div><span className="font-semibold">{txt.labels.timing}:</span> {a.best_timing}</div>
                                <div><span className="font-semibold">{txt.labels.interval}:</span> {a.interval_between_applications} · <span className="font-semibold">{txt.labels.maxApps}:</span> {a.max_applications}</div>
                              </div>
                            ))}
                          </div>

                          <div className="p-3.5 border rounded-xl">
                            <h4 className="font-bold text-sm text-emerald-900 mb-1.5">{sheet.headings.F}</h4>
                            {sheet.F_harvest_and_monitoring.chemical_waiting_periods.map((w, i) => (
                              <div key={i}><span className="font-semibold">{w.product}:</span> PHI = {w.pre_harvest_interval} | REI = {w.re_entry_interval}</div>
                            ))}
                            <p className="mt-1"><span className="font-semibold">{txt.labels.monitor}:</span> {sheet.F_harvest_and_monitoring.symptoms_to_monitor}</p>
                            <p><span className="font-semibold">{txt.labels.reassess}:</span> {sheet.F_harvest_and_monitoring.when_to_reassess}</p>
                            <p><span className="font-semibold">{txt.labels.expertEscalation}:</span> {sheet.F_harvest_and_monitoring.when_to_contact_expert}</p>
                          </div>
                        </div>
                      )}

                      {/* SAFETY & PPE TAB */}
                      {activeTab === 'safety' && (
                        <div className="space-y-3 text-xs">
                          {sheet.E_safety.length === 0 ? (
                            <p className="text-gray-600">{txt.labels.noChemSafety}</p>
                          ) : sheet.E_safety.map((s, idx) => (
                            <div key={idx} className="p-4 rounded-xl border border-red-200 bg-red-50/30 space-y-1.5">
                              <div className="font-bold text-red-900 text-sm">{s.toxicity_classification}</div>
                              {s.localized_summary && <p className="font-medium text-gray-800">{s.localized_summary}</p>}
                              <div><span className="font-semibold">{txt.labels.gloves}:</span> {s.gloves}</div>
                              <div><span className="font-semibold">{txt.labels.mask}:</span> {s.mask_or_respirator}</div>
                              <div><span className="font-semibold">{txt.labels.clothing}:</span> {s.protective_clothing}</div>
                              <div><span className="font-semibold">{txt.labels.eyeProtection}:</span> {s.eye_protection}</div>
                              <div><span className="font-semibold">{txt.labels.windDrift}:</span> {s.wind_drift_precaution}</div>
                              <div><span className="font-semibold">{txt.labels.waterSources}:</span> {s.water_source_precaution}</div>
                              <div><span className="font-semibold">{txt.labels.childrenLivestock}:</span> {s.children_livestock_precaution}</div>
                              <div><span className="font-semibold">{txt.labels.storage}:</span> {s.storage_instruction}</div>
                              <div><span className="font-semibold">{txt.labels.containerDisposal}:</span> {s.container_disposal}</div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* SOURCES & REGIONAL TAB */}
                      {activeTab === 'sources' && (
                        <div className="space-y-4 text-xs">
                          {sheet.regional_advisories?.length > 0 && (
                            <div>
                              <h4 className="font-bold text-sm text-gray-800 mb-2">{txt.labels.regionalTitle}</h4>
                              <div className="space-y-2">
                                {sheet.regional_advisories.map((r, i) => (
                                  <div key={i} className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/40">
                                    <div className="font-bold text-emerald-900">{r.state} — {r.district_or_zone} ({r.season})</div>
                                    <p className="mt-1">{r.advisory_summary}</p>
                                    {r.recommended_varieties?.length > 0 && (
                                      <p className="mt-1 text-gray-700"><span className="font-semibold">{txt.labels.varieties}:</span> {r.recommended_varieties.join(', ')}</p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          <div>
                            <h4 className="font-bold text-sm text-gray-800 mb-2">{txt.labels.sourcesTitle}</h4>
                            <div className="space-y-2">
                              {(result.references || []).map((ref) => (
                                <div key={ref.ref_code} className="p-3 rounded-xl border bg-gray-50 flex items-start justify-between gap-2">
                                  <div>
                                    <div className="font-bold text-gray-800">{ref.title}</div>
                                    <div className="text-gray-600">{ref.publisher} · {ref.document_identifier}</div>
                                    <div className="text-[11px] text-gray-500">{txt.labels.tier}: {ref.authority_tier} · {txt.labels.verified}: {ref.accessed_date}</div>
                                  </div>
                                  <a
                                    href={ref.source_url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-emerald-700 hover:underline flex items-center gap-1 flex-shrink-0 font-semibold"
                                  >
                                    {txt.labels.sourceLink} <ExternalLink className="w-3.5 h-3.5" />
                                  </a>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* FOLLOW-UP COMPARISON MODE */}
      {mode === 'followup' && (
        <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm space-y-5">
          <div>
            <h2 className="text-xl font-bold text-gray-800">{txt.followupTitle}</h2>
            <p className="text-sm text-gray-600 mt-1">{txt.followupSubtitle}</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 border rounded-xl bg-gray-50 space-y-2">
              <div className="font-semibold text-sm">{txt.baselineImg}</div>
              <input type="file" accept="image/*" onChange={(e) => setBaseImg(e.target.files?.[0] || null)} />
            </div>
            <div className="p-4 border rounded-xl bg-gray-50 space-y-2">
              <div className="font-semibold text-sm">{txt.followupImg}</div>
              <input type="file" accept="image/*" onChange={(e) => setFollowImg(e.target.files?.[0] || null)} />
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div>
              <label className="block font-medium text-gray-700 mb-1">{txt.daysElapsed}</label>
              <input type="number" value={daysElapsed} onChange={(e) => setDaysElapsed(e.target.value)} className="w-full border rounded-lg px-3 py-2" />
            </div>
            <div>
              <label className="block font-medium text-gray-700 mb-1">{txt.treatmentApplied}</label>
              <input type="text" value={treatmentApplied} onChange={(e) => setTreatmentApplied(e.target.value)} placeholder={txt.treatmentPlaceholder} className="w-full border rounded-lg px-3 py-2" />
            </div>
          </div>
          <button
            onClick={() => runFollowup()}
            disabled={loading}
            className="px-6 py-2.5 bg-emerald-600 text-white font-semibold rounded-xl hover:bg-emerald-700"
          >
            {txt.compareBtn}
          </button>

          {followupResult && (
            <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-2 text-sm">
              <div className="font-bold text-emerald-950">{txt.labels.visualStatus}: {followupResult.outcome}</div>
              <p>{followupResult.summary}</p>
              <div className="grid grid-cols-3 gap-3 text-xs pt-2">
                <div className="p-2 bg-white rounded border">{txt.labels.greenDelta}: {followupResult.deltas?.green_ratio_delta}</div>
                <div className="p-2 bg-white rounded border">{txt.labels.stressDelta}: {followupResult.deltas?.stress_ratio_delta}</div>
                <div className="p-2 bg-white rounded border">{txt.labels.brightnessDelta}: {followupResult.deltas?.brightness_delta}</div>
              </div>
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                {followupResult.caution}
              </div>
            </div>
          )}
        </div>
      )}

      {/* DIAGNOSIS FEEDBACK FOR CONTINUOUS LEARNING */}
      {result && (
        <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm font-bold text-gray-800">
              {language === 'bn'
                ? 'এই রোগ শনাক্তকরণ কি সঠিক ছিল?'
                : language === 'hi'
                ? 'क्या यह रोग पहचान सही थी?'
                : 'Was this diagnosis accurate?'}
            </div>
            {pdFeedback ? (
              <span className="text-xs font-bold px-3 py-1 rounded-full bg-emerald-100 text-emerald-800">
                {pdFeedback === 'like' ? '👍 Feedback Saved' : '📝 Correction Sent for Admin Review'}
              </span>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={submittingPdFb}
                  onClick={async () => {
                    setSubmittingPdFb(true);
                    try {
                      await api.post('/plant-disease/feedback', {
                        requestId: result.request_id,
                        imageSha256: result.image_sha256 || null,
                        rating: 'like',
                        predictedOutcome: result.pipeline_outcome,
                        predictedCrop: result.stage_c_crop?.crop_slug || cropChoice || null,
                        predictedDisease: result.stage_e_disease?.disease_slug || null,
                        predictedConfidence: result.stage_e_disease?.confidence ?? null,
                        modelVersion: result.model_version || 'plantguard-v1',
                      });
                      setPdFeedback('like');
                      toast.success('Thank you! Positive feedback recorded.');
                    } catch (e) {
                      toast.error(e.response?.data?.message || 'Could not submit feedback');
                    } finally {
                      setSubmittingPdFb(false);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold"
                >
                  👍 {language === 'bn' ? 'সঠিক' : language === 'hi' ? 'सही' : 'Correct'}
                </button>
                <button
                  type="button"
                  disabled={submittingPdFb}
                  onClick={() => setShowPdDislike((v) => !v)}
                  className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-bold"
                >
                  👎 {language === 'bn' ? 'ভুল / সংশোধন দিন' : language === 'hi' ? 'गलत / सुधार बताएं' : 'Wrong / Suggest Correct Disease'}
                </button>
              </div>
            )}
          </div>
          {showPdDislike && !pdFeedback && (
            <div className="pt-2 border-t border-gray-100 grid grid-cols-1 md:grid-cols-3 gap-2">
              <input
                type="text"
                value={pdSuggestedDisease}
                onChange={(e) => setPdSuggestedDisease(e.target.value)}
                placeholder={language === 'bn' ? 'সঠিক রোগের নাম লিখুন...' : language === 'hi' ? 'सही रोग का नाम लिखें...' : 'Enter correct disease name...'}
                className="border rounded-lg px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={pdFeedbackNote}
                onChange={(e) => setPdFeedbackNote(e.target.value)}
                placeholder={language === 'bn' ? 'বিস্তারিত (ঐচ্ছিক)...' : language === 'hi' ? 'विवरण (वैकल्पिक)...' : 'What was wrong? (optional)...'}
                className="border rounded-lg px-3 py-2 text-xs"
              />
              <button
                type="button"
                disabled={submittingPdFb}
                onClick={async () => {
                  if (!pdSuggestedDisease.trim() && !pdFeedbackNote.trim()) {
                    toast.error('Please enter the correct disease name');
                    return;
                  }
                  setSubmittingPdFb(true);
                  try {
                    await api.post('/plant-disease/feedback', {
                      requestId: result.request_id,
                      imageSha256: result.image_sha256 || null,
                      rating: 'dislike',
                      suggestedCrop: result.stage_c_crop?.crop_slug || cropChoice || '',
                      suggestedDisease: pdSuggestedDisease.trim(),
                      feedbackText: pdFeedbackNote.trim() || `Correct disease: ${pdSuggestedDisease.trim()}`,
                      predictedOutcome: result.pipeline_outcome,
                      predictedCrop: result.stage_c_crop?.crop_slug || cropChoice || null,
                      predictedDisease: result.stage_e_disease?.disease_slug || null,
                      predictedConfidence: result.stage_e_disease?.confidence ?? null,
                      modelVersion: result.model_version || 'plantguard-v1',
                    });
                    setPdFeedback('dislike');
                    setShowPdDislike(false);
                    toast.info('Submitted! Once admin approves, the model will learn this & expand the dataset.');
                  } catch (e) {
                    toast.error(e.response?.data?.message || 'Failed to submit correction');
                  } finally {
                    setSubmittingPdFb(false);
                  }
                }}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
              >
                {submittingPdFb ? 'Submitting...' : 'Submit Correction'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* UNIFIED SCAN HISTORY (Plant Doctor + Chatbot) */}
      <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-gray-800">
            {language === 'bn'
              ? '📋 আমার উদ্ভিদ পরীক্ষার ইতিহাস (প্ল্যান্ট ডক্টর ও চ্যাটবট)'
              : language === 'hi'
              ? '📋 मेरी पौधा जांच हिस्ट्री (प्लांट डॉक्टर व चैटबॉट)'
              : '📋 My Plant Scans (Plant Doctor & Chatbot)'}
          </h3>
          <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
            {scanHistory.length}
          </span>
        </div>
        {scanHistory.length === 0 ? (
          <p className="text-xs text-gray-500">
            {language === 'bn'
              ? 'এখনো কোনো উদ্ভিদ পরীক্ষা করা হয়নি।'
              : language === 'hi'
              ? 'अभी तक कोई पौधा जांच रिकॉर्ड नहीं है।'
              : 'No plant scans recorded yet.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {scanHistory.slice(0, 10).map((item, idx) => {
              const rowKey = item.request_id || String(idx);
              const isExpanded = expandedScanId === rowKey;
              const sh = item.instruction_sheet;
              return (
                <div
                  key={rowKey}
                  onClick={() => {
                    setResult({
                      request_id: item.request_id,
                      pipeline_outcome: item.pipeline_outcome,
                      stage_a_quality: { passed: true },
                      stage_b_plant: { status: 'PLANT', plant_probability: 0.99 },
                      stage_c_crop: {
                        crop_slug: item.crop_slug,
                        crop_name: item.crop_name || item.crop_slug,
                        confidence: item.confidence,
                      },
                      stage_d_health: {
                        status: item.pipeline_outcome === 'HEALTHY_PLANT' ? 'HEALTHY' : 'DISEASED',
                        healthy_probability: item.pipeline_outcome === 'HEALTHY_PLANT' ? 0.95 : 0.05,
                      },
                      stage_e_disease: item.disease_slug || item.disease_name ? {
                        disease_slug: item.disease_slug,
                        disease_name: item.disease_name || item.disease_slug,
                        confidence: item.confidence,
                      } : null,
                      instruction_sheet: sh || null,
                      message: `${(typeof item.disease_name === 'object' ? item.disease_name?.en : item.disease_name) || item.pipeline_outcome}`,
                    });
                    setActiveTab('organic');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="p-3 rounded-xl border border-gray-200 bg-gray-50 hover:bg-emerald-50/40 hover:border-emerald-300 cursor-pointer transition text-xs space-y-2"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="font-bold text-gray-900 capitalize">
                        {(typeof item.crop_name === 'object' && item.crop_name ? (item.crop_name[language] || item.crop_name.en) : item.crop_name) || item.crop_slug || 'Plant'} — {(typeof item.disease_name === 'object' && item.disease_name ? (item.disease_name[language] || item.disease_name.en) : item.disease_name) || item.disease_slug || item.pipeline_outcome}
                      </div>
                      <div className="text-gray-500 mt-0.5">
                        {item.source === 'chatbot' || item.source === 'chatbot_learned' ? '🤖 Chatbot' : '🔬 Plant Doctor'}
                        {item.confidence != null ? ` · ${(Number(item.confidence) * 100).toFixed(0)}%` : ''}
                        {item.created_at ? ` · ${new Date(item.created_at).toLocaleDateString()}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {sh && (
                        <button
                          type="button"
                          onClick={() => setExpandedScanId(isExpanded ? null : rowKey)}
                          className="px-2 py-0.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-semibold text-[10px]"
                        >
                          {isExpanded ? 'Hide Plan' : 'Treatment & Dosage'}
                        </button>
                      )}
                      <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                        item.pipeline_outcome === 'HEALTHY_PLANT'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}>
                        {item.pipeline_outcome === 'HEALTHY_PLANT' ? 'Healthy' : 'Diagnosed'}
                      </span>
                    </div>
                  </div>

                  {isExpanded && sh && (
                    <div className="pt-2 border-t border-gray-200 space-y-1.5 text-[11px] text-gray-700 bg-white p-2.5 rounded-lg">
                      {sh.A_diagnosis?.early_symptoms && (
                        <div><span className="font-semibold text-gray-900">Symptoms:</span> {sh.A_diagnosis.early_symptoms}</div>
                      )}
                      {sh.B_treatment?.organic_options?.length > 0 && (
                        <div>
                          <span className="font-semibold text-emerald-800">Organic / Cultural:</span>{' '}
                          {sh.B_treatment.organic_options.map((o) => o.details || o.title || o).join(' · ')}
                        </div>
                      )}
                      {sh.C_dosage?.length > 0 && (
                        <div>
                          <span className="font-semibold text-amber-800">Pesticides &amp; Dosage:</span>{' '}
                          {sh.C_dosage.map((d) => `${d.product || 'Treatment'} (${d.active_ingredient || ''}) — ${d.exact_verified_dosage || ''}`).join(' | ')}
                        </div>
                      )}
                      {sh.B_treatment?.preventive_alternatives?.length > 0 && (
                        <div>
                          <span className="font-semibold text-gray-900">Prevention:</span> {sh.B_treatment.preventive_alternatives.join(' · ')}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
