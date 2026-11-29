import React, { useState, useEffect } from 'react';
import { TrendingUp, RefreshCw } from 'lucide-react';
import api from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';

const UI = {
  en: {
    title: 'Official GoI MSP Benchmarks & Mandi Reference',
    sub: 'Verified Minimum Support Prices (PIB / MoA&FW CCEA Releases) — compare before selling',
    crop: 'Crop',
    season: 'Marketing Season',
    quintal: 'MSP (₹/Quintal)',
    perKg: 'MSP (₹/kg)',
    liveNote: 'Live APMC Mandi records shown when DATA_GOV_IN_API_KEY is configured.'
  },
  hi: {
    title: 'सरकारी न्यूनतम समर्थन मूल्य (MSP) एवं मंडी संदर्भ',
    sub: 'भारत सरकार / PIB द्वारा घोषित प्रमाणित MSP दरें — बिक्री से पहले तुलना करें',
    crop: 'फसल',
    season: 'विपणन सत्र',
    quintal: 'MSP (₹/क्विंटल)',
    perKg: 'MSP (₹/किग्रा)',
    liveNote: 'DATA_GOV_IN_API_KEY सेट होने पर लाइव APMC मंडी भाव भी दिखते हैं।'
  },
  bn: {
    title: 'সরকারি ন্যূনতম সহায়ক মূল্য (MSP) ও মান্ডি রেফারেন্স',
    sub: 'ভারত সরকার / PIB অনুমোদিত MSP দর — বিক্রির আগে যাচাই করুন',
    crop: 'ফসল',
    season: 'বিপণন মৌসুম',
    quintal: 'MSP (₹/কুইন্টাল)',
    perKg: 'MSP (₹/কেজি)',
    liveNote: 'DATA_GOV_IN_API_KEY সেট থাকলে লাইভ APMC মান্ডি দরও দেখা যায়।'
  }
};

const MspBenchmarksCard = () => {
  const { language } = useLanguage();
  const t = UI[language] || UI.en;
  const [benchmarks, setBenchmarks] = useState([]);
  const [liveMandi, setLiveMandi] = useState([]);
  const [sourceAttr, setSourceAttr] = useState('');
  const [loading, setLoading] = useState(true);

  const fetchBenchmarks = async () => {
    setLoading(true);
    try {
      const res = await api.get('/market/msp-benchmarks', { silent: true });
      const d = res.data?.data || {};
      if (Array.isArray(d.benchmarks)) setBenchmarks(d.benchmarks);
      if (Array.isArray(d.liveMandiRecords)) setLiveMandi(d.liveMandiRecords);
      if (d.sourceAttribution) setSourceAttr(d.sourceAttribution);
    } catch (_) {}
    setLoading(false);
  };

  useEffect(() => {
    fetchBenchmarks();
  }, []);

  if (loading && benchmarks.length === 0) return null;

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-emerald-200 p-5 mb-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-5 h-5 text-emerald-700" />
          <div>
            <h2 className="text-base font-bold text-gray-900">{t.title}</h2>
            <p className="text-xs text-gray-500">{t.sub}</p>
          </div>
        </div>
        <button type="button" onClick={fetchBenchmarks}
          className="p-2 rounded-lg text-emerald-700 hover:bg-emerald-50 transition">
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="overflow-x-auto max-h-60 overflow-y-auto border rounded-xl">
        <table className="w-full text-left text-xs">
          <thead className="bg-emerald-50 text-emerald-900 sticky top-0">
            <tr>
              <th className="px-3 py-2 font-bold">{t.crop}</th>
              <th className="px-3 py-2 font-bold">{t.season}</th>
              <th className="px-3 py-2 font-bold">{t.quintal}</th>
              <th className="px-3 py-2 font-bold">{t.perKg}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {benchmarks.map((b) => (
              <tr key={`${b.crop}-${b.season}`} className="hover:bg-gray-50">
                <td className="px-3 py-2 font-semibold text-gray-800">{b.crop}</td>
                <td className="px-3 py-2 text-gray-600">{b.season}</td>
                <td className="px-3 py-2 font-bold text-emerald-700">₹{Number(b.mspPerQuintal).toLocaleString()}</td>
                <td className="px-3 py-2 font-semibold text-gray-800">₹{b.mspPerKg}/kg</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {liveMandi.length > 0 && (
        <div className="mt-3 pt-3 border-t text-xs">
          <p className="font-bold text-emerald-800 mb-2">Live APMC Mandi Prices (Agmarknet)</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {liveMandi.slice(0, 6).map((m, idx) => (
              <div key={idx} className="p-2 rounded-lg bg-emerald-50 border border-emerald-100">
                <p className="font-bold text-gray-900">{m.commodity} ({m.variety})</p>
                <p className="text-gray-600">{m.market}, {m.district}</p>
                <p className="text-emerald-700 font-bold">Modal: ₹{m.modalPrice}/qtl</p>
              </div>
            ))}
          </div>
        </div>
      )}

      <p className="text-[11px] text-gray-400 mt-2">
        {sourceAttr || t.liveNote}
      </p>
    </div>
  );
};

export default MspBenchmarksCard;
