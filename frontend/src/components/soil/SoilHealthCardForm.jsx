import React, { useState, useEffect } from 'react';
import soilService from '../../services/soilService';
import api from '../../services/api';
import dataBridgeService from '../../services/dataBridgeService';
import { useLanguage } from '../../context/LanguageContext';

const LABELS = {
  en: {
    title: 'Government Soil Health Card (Lab Entry)',
    subtitle: 'Enter exact laboratory readings from your printed Soil Health Card for ICAR threshold evaluation',
    nitrogen: 'Available Nitrogen (N) — kg/ha',
    nitrogenHint: 'ICAR: Low < 280 | Medium 280–560 | High > 560 kg/ha',
    phosphorus: 'Available Phosphorus (P) — kg/ha',
    phosphorusHint: 'ICAR: Low < 10 | Medium 10–25 | High > 25 kg/ha',
    potassium: 'Available Potassium (K) — kg/ha',
    potassiumHint: 'ICAR: Low < 120 | Medium 120–280 | High > 280 kg/ha',
    ph: 'Soil pH (1:2 water)',
    phHint: 'Acidic < 6.5 (Lime) | Neutral 6.5–7.5 | Alkaline > 7.5 (Gypsum if > 8.5)',
    oc: 'Organic Carbon (OC) — %',
    ocHint: 'ICAR: Low < 0.50% | Medium 0.50–0.75% | High > 0.75%',
    zinc: 'Available Zinc (Zn) — ppm (Optional)',
    zincHint: 'ICAR DTPA: Deficient < 0.6 ppm',
    texture: 'Soil Texture',
    crop: 'Target / Current Crop',
    submit: 'Analyze Soil Health Card',
    analyzing: 'Evaluating Lab Report...',
    error: 'Please enter valid N, P, K (kg/ha) and pH readings.'
  },
  hi: {
    title: 'सरकारी मृदा स्वास्थ्य कार्ड (लैब रिपोर्ट)',
    subtitle: 'ICAR मानकों के अनुसार सटीक सलाह के लिए अपने मृदा स्वास्थ्य कार्ड के मान दर्ज करें',
    nitrogen: 'उपलब्ध नाइट्रोजन (N) — किग्रा/हेक्टेयर',
    nitrogenHint: 'ICAR: कम < 280 | मध्यम 280–560 | उच्च > 560 किग्रा/हेक्टेयर',
    phosphorus: 'उपलब्ध फॉस्फोरस (P) — किग्रा/हेक्टेयर',
    phosphorusHint: 'ICAR: कम < 10 | मध्यम 10–25 | उच्च > 25 किग्रा/हेक्टेयर',
    potassium: 'उपलब्ध पोटाश (K) — किग्रा/हेक्टेयर',
    potassiumHint: 'ICAR: कम < 120 | मध्यम 120–280 | उच्च > 280 किग्रा/हेक्टेयर',
    ph: 'मिट्टी का pH (1:2)',
    phHint: 'अम्लीय < 6.5 (चूना) | उदासीन 6.5–7.5 | क्षारीय > 7.5 (जिप्सम > 8.5)',
    oc: 'जैविक कार्बन (OC) — %',
    ocHint: 'ICAR: कम < 0.50% | मध्यम 0.50–0.75% | उच्च > 0.75%',
    zinc: 'उपलब्ध जिंक (Zn) — ppm (वैकल्पिक)',
    zincHint: 'ICAR DTPA: कमी < 0.6 ppm',
    texture: 'मिट्टी की बनावट',
    crop: 'लक्ष्य / वर्तमान फसल',
    submit: 'मृदा स्वास्थ्य कार्ड विश्लेषण करें',
    analyzing: 'लैब रिपोर्ट का मूल्यांकन हो रहा है...',
    error: 'कृपया सही N, P, K (किग्रा/हेक्टेयर) और pH मान दर्ज करें।'
  },
  bn: {
    title: 'সরকারি সয়েল হেলথ কার্ড (ল্যাব রিপোর্ট)',
    subtitle: 'ICAR মানদণ্ড অনুযায়ী সঠিক পরামর্শের জন্য আপনার মাটি পরীক্ষার কার্ডের ল্যাব মান দিন',
    nitrogen: 'উপলব্ধ নাইট্রোজেন (N) — কেজি/হেক্টর',
    nitrogenHint: 'ICAR: কম < ২৮০ | মাঝারি ২৮০–৫৬০ | উচ্চ > ৫৬০ কেজি/হেক্টর',
    phosphorus: 'উপলব্ধ ফসফরাস (P) — কেজি/হেক্টর',
    phosphorusHint: 'ICAR: কম < ১০ | মাঝারি ১০–২৫ | উচ্চ > ২৫ কেজি/হেক্টর',
    potassium: 'উপলব্ধ পটাশ (K) — কেজি/হেক্টর',
    potassiumHint: 'ICAR: কম < ১২০ | মাঝারি ১২০–২৮০ | উচ্চ > ২৮০ কেজি/হেক্টর',
    ph: 'মাটির pH (১:২)',
    phHint: 'অম্লীয় < ৬.৫ (চুন) | নিরপেক্ষ ৬.৫–৭.৫ | ক্ষারীয় > ৭.৫ (জিপসাম > ৮.৫)',
    oc: 'জৈব কার্বন (OC) — %',
    ocHint: 'ICAR: কম < ০.৫০% | মাঝারি ০.৫০–০.৭৫% | উচ্চ > ০.৭৫%',
    zinc: 'উপলব্ধ জিঙ্ক (Zn) — ppm (ঐচ্ছিক)',
    zincHint: 'ICAR DTPA: ঘাটতি < ০.৬ ppm',
    texture: 'মাটির গঠন',
    crop: 'লক্ষ্য / বর্তমান ফসল',
    submit: 'সয়েল হেলথ কার্ড বিশ্লেষণ করুন',
    analyzing: 'রিপোর্ট যাচাই করা হচ্ছে...',
    error: 'অনুগ্রহ করে সঠিক N, P, K এবং pH মান দিন।'
  }
};

const SoilHealthCardForm = ({ onAnalysisComplete }) => {
  const { language } = useLanguage();
  const t = LABELS[language] || LABELS.en;

  const [form, setForm] = useState({
    nitrogenKgHa: '',
    phosphorusKgHa: '',
    potassiumKgHa: '',
    ph: '',
    organicCarbonPct: '',
    zincPpm: '',
    soilTexture: 'LOAM',
    targetCrop: ''
  });
  const [analyzing, setAnalyzing] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [shcStatus, setShcStatus] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const prof = dataBridgeService.getProfileSnapshot() || {};
    const s = String(prof?.soilType || '').toLowerCase();
    let tex = 'LOAM';
    if (s.includes('sandy')) tex = 'SANDY_LOAM';
    else if (s.includes('clay')) tex = 'CLAY_LOAM';
    setForm((prev) => ({
      ...prev,
      soilTexture: tex,
      targetCrop: prev.targetCrop || prof?.primaryCrop || ''
    }));
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.nitrogenKgHa || !form.phosphorusKgHa || !form.potassiumKgHa || !form.ph) {
      setError(t.error);
      return;
    }
    setAnalyzing(true);
    try {
      const result = await soilService.analyzeSoilHealthCard(form);
      dataBridgeService.saveLatestSoilData(result);
      onAnalysisComplete(result);
    } catch (err) {
      setError(err?.message || t.error);
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-4xl mx-auto bg-white rounded-xl shadow-lg p-6 space-y-5">
      <div className="border-b pb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-emerald-800">{t.title}</h2>
          <p className="text-sm text-gray-600 mt-1">{t.subtitle}</p>
        </div>
        <label className="cursor-pointer inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-bold">
          {extracting ? '⏳ Reading Photo...' : '📷 Upload SHC / Soil Photo (Auto-Fill)'}
          <input
            type="file"
            accept="image/*"
            disabled={extracting}
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              setExtracting(true);
              setError('');
              setShcStatus('');
              const fd = new FormData();
              fd.append('image', file);
              try {
                const res = await api.post('/soil/extract-shc', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
                const ex = res.data?.extracted || {};
                setForm((prev) => ({
                  ...prev,
                  nitrogenKgHa: ex.nitrogenKgHa ?? prev.nitrogenKgHa,
                  phosphorusKgHa: ex.phosphorusKgHa ?? prev.phosphorusKgHa,
                  potassiumKgHa: ex.potassiumKgHa ?? prev.potassiumKgHa,
                  ph: ex.ph ?? prev.ph,
                  organicCarbonPct: ex.organicCarbonPct ?? prev.organicCarbonPct,
                  zincPpm: ex.zincPpm ?? prev.zincPpm,
                }));
                setShcStatus('Values extracted from photo. Review and click Analyze Soil Health Card.');
              } catch (err) {
                setError(err?.response?.data?.message || 'Could not extract values from photo. Please enter manually.');
              } finally {
                setExtracting(false);
              }
            }}
          />
        </label>
      </div>
      {shcStatus && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">{shcStatus}</div>}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">{t.nitrogen}</label>
          <input type="number" step="0.1" min="0" required value={form.nitrogenKgHa}
            onChange={(e) => setForm({ ...form, nitrogenKgHa: e.target.value })}
            placeholder="e.g. 240" className="w-full p-3 border rounded-lg" />
          <p className="text-[11px] text-gray-500 mt-1">{t.nitrogenHint}</p>
        </div>

        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">{t.phosphorus}</label>
          <input type="number" step="0.1" min="0" required value={form.phosphorusKgHa}
            onChange={(e) => setForm({ ...form, phosphorusKgHa: e.target.value })}
            placeholder="e.g. 16" className="w-full p-3 border rounded-lg" />
          <p className="text-[11px] text-gray-500 mt-1">{t.phosphorusHint}</p>
        </div>

        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">{t.potassium}</label>
          <input type="number" step="0.1" min="0" required value={form.potassiumKgHa}
            onChange={(e) => setForm({ ...form, potassiumKgHa: e.target.value })}
            placeholder="e.g. 145" className="w-full p-3 border rounded-lg" />
          <p className="text-[11px] text-gray-500 mt-1">{t.potassiumHint}</p>
        </div>

        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">{t.ph}</label>
          <input type="number" step="0.1" min="3" max="11" required value={form.ph}
            onChange={(e) => setForm({ ...form, ph: e.target.value })}
            placeholder="e.g. 6.5" className="w-full p-3 border rounded-lg" />
          <p className="text-[11px] text-gray-500 mt-1">{t.phHint}</p>
        </div>

        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">{t.oc}</label>
          <input type="number" step="0.01" min="0" max="5" value={form.organicCarbonPct}
            onChange={(e) => setForm({ ...form, organicCarbonPct: e.target.value })}
            placeholder="e.g. 0.52" className="w-full p-3 border rounded-lg" />
          <p className="text-[11px] text-gray-500 mt-1">{t.ocHint}</p>
        </div>

        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">{t.zinc}</label>
          <input type="number" step="0.01" min="0" max="20" value={form.zincPpm}
            onChange={(e) => setForm({ ...form, zincPpm: e.target.value })}
            placeholder="e.g. 0.55" className="w-full p-3 border rounded-lg" />
          <p className="text-[11px] text-gray-500 mt-1">{t.zincHint}</p>
        </div>

        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">{t.texture}</label>
          <select value={form.soilTexture} onChange={(e) => setForm({ ...form, soilTexture: e.target.value })}
            className="w-full p-3 border rounded-lg">
            <option value="LOAM">Loam</option>
            <option value="SANDY_LOAM">Sandy Loam</option>
            <option value="CLAY_LOAM">Clay Loam</option>
            <option value="CLAY">Clay</option>
            <option value="SANDY">Sandy</option>
          </select>
        </div>

        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">{t.crop}</label>
          <input type="text" value={form.targetCrop}
            onChange={(e) => setForm({ ...form, targetCrop: e.target.value })}
            placeholder="e.g. Rice / Wheat / Tomato" className="w-full p-3 border rounded-lg" />
        </div>
      </div>

      {error && <p className="text-sm text-red-600 font-medium">{error}</p>}

      <button type="submit" disabled={analyzing}
        className="w-full py-3 bg-emerald-600 text-white rounded-lg font-bold hover:bg-emerald-700 transition disabled:opacity-60">
        {analyzing ? t.analyzing : t.submit}
      </button>
    </form>
  );
};

export default SoilHealthCardForm;
