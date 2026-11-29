import React, { useState, useEffect } from 'react';
import { Wallet, Plus, Trash2 } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import dataBridgeService from '../../services/dataBridgeService';
import { saveFarmerSectionInput } from '../../utils/farmerContextStore';
import { INDIAN_LAND_UNITS, convertToAcres } from '../../utils/landUnitConverter';

const LEDGER_KEY = 'agrisathi_farm_ledger';

const TXT = {
  en: {
    title: 'Farm Expense & Profit Ledger',
    sub: 'Track seed, fertilizer, pesticide, irrigation & labour costs against harvest revenue',
    crop: 'Crop',
    area: 'Area',
    seed: 'Seed Cost (₹)',
    fert: 'Fertilizer Cost (₹)',
    pest: 'Pesticide Cost (₹)',
    water: 'Irrigation/Fuel (₹)',
    labour: 'Labour/Other (₹)',
    yieldKg: 'Harvest Yield (kg)',
    priceKg: 'Sale Price (₹/kg)',
    addEntry: 'Save Ledger Entry',
    totalCost: 'Total Cost',
    revenue: 'Gross Revenue',
    netProfit: 'Net Profit / Loss',
    entries: 'Recorded Seasons',
    empty: 'No season expenses logged yet.'
  },
  hi: {
    title: 'खेत खर्च और लाभ बहीखाता',
    sub: 'बीज, उर्वरक, कीटनाशक, सिंचाई और मजदूरी की लागत बनाम उपज आय ट्रैक करें',
    crop: 'फसल',
    area: 'क्षेत्रफल',
    seed: 'बीज खर्च (₹)',
    fert: 'उर्वरक खर्च (₹)',
    pest: 'कीटनाशक खर्च (₹)',
    water: 'सिंचाई/ईंधन (₹)',
    labour: 'मजदूरी/अन्य (₹)',
    yieldKg: 'कुल उपज (किग्रा)',
    priceKg: 'बिक्री मूल्य (₹/किग्रा)',
    addEntry: 'बहीखाता सहेजें',
    totalCost: 'कुल लागत',
    revenue: 'कुल आय',
    netProfit: 'शुद्ध लाभ / हानि',
    entries: 'दर्ज मौसम',
    empty: 'अभी तक कोई खर्च दर्ज नहीं किया गया है।'
  },
  bn: {
    title: 'খামারের খরচ ও লাভের খাতা',
    sub: 'বীজ, সার, কীটনাশক, সেচ ও শ্রম ব্যয়ের বিপরীতে ফসলের আয় হিসাব রাখুন',
    crop: 'ফসল',
    area: 'জমির পরিমাণ',
    seed: 'বীজ খরচ (₹)',
    fert: 'সার খরচ (₹)',
    pest: 'কীটনাশক খরচ (₹)',
    water: 'সেচ/জ্বালানি (₹)',
    labour: 'মজুরি/অন্যান্য (₹)',
    yieldKg: 'মোট ফলন (কেজি)',
    priceKg: 'বিক্রয় মূল্য (₹/কেজি)',
    addEntry: 'হিসাব সংরক্ষণ করুন',
    totalCost: 'মোট খরচ',
    revenue: 'মোট আয়',
    netProfit: 'নিট লাভ / ক্ষতি',
    entries: 'সংরক্ষিত মৌসুম',
    empty: 'এখনো কোনো খরচের হিসাব যোগ করা হয়নি।'
  }
};

const FarmProfitLedger = () => {
  const { language } = useLanguage();
  const t = TXT[language] || TXT.en;

  const [rows, setRows] = useState(() => {
    try {
      const raw = localStorage.getItem(LEDGER_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (_) {
      return [];
    }
  });

  const [form, setForm] = useState(() => {
    const prof = dataBridgeService.getProfileSnapshot();
    return {
      crop: prof.primaryCrop || 'Rice',
      areaVal: String(prof.landSize || 1),
      areaUnit: 'acres',
      seedCost: '',
      fertCost: '',
      pestCost: '',
      waterCost: '',
      labourCost: '',
      yieldKg: '',
      pricePerKg: ''
    };
  });

  useEffect(() => {
    localStorage.setItem(LEDGER_KEY, JSON.stringify(rows));
    const totals = rows.reduce(
      (acc, r) => ({
        totalCost: acc.totalCost + r.totalCost,
        totalRevenue: acc.totalRevenue + r.revenue,
        netProfit: acc.netProfit + r.netProfit,
      }),
      { totalCost: 0, totalRevenue: 0, netProfit: 0 }
    );
    saveFarmerSectionInput('ledger', { count: rows.length, latest: rows[0] || null, totals }, { emitEvent: false });
  }, [rows]);

  const handleAdd = (e) => {
    e.preventDefault();
    const cost =
      (Number(form.seedCost) || 0) +
      (Number(form.fertCost) || 0) +
      (Number(form.pestCost) || 0) +
      (Number(form.waterCost) || 0) +
      (Number(form.labourCost) || 0);
    const rev = (Number(form.yieldKg) || 0) * (Number(form.pricePerKg) || 0);
    const acres = convertToAcres(form.areaVal, form.areaUnit) || 1;
    const item = {
      id: `LDG-${Date.now()}`,
      crop: form.crop || 'Crop',
      acres,
      totalCost: Math.round(cost),
      revenue: Math.round(rev),
      netProfit: Math.round(rev - cost),
      yieldKg: Number(form.yieldKg) || 0,
      pricePerKg: Number(form.pricePerKg) || 0,
      createdAt: new Date().toISOString(),
    };
    setRows((prev) => [item, ...prev]);
  };

  const handleDelete = (id) => {
    setRows((prev) => prev.filter((r) => r.id !== id));
  };

  return (
    <div className="mt-10 bg-white rounded-2xl shadow-md border border-gray-200 p-6 space-y-6">
      <div className="flex items-center gap-3 border-b pb-4">
        <div className="p-2.5 rounded-xl bg-emerald-100 text-emerald-700">
          <Wallet className="w-6 h-6" />
        </div>
        <div>
          <h2 className="text-xl font-bold text-gray-800">{t.title}</h2>
          <p className="text-xs text-gray-500">{t.sub}</p>
        </div>
      </div>

      <form onSubmit={handleAdd} className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
        <div>
          <label className="font-semibold text-gray-700 block mb-1">{t.crop}</label>
          <input type="text" required value={form.crop} onChange={(e) => setForm({ ...form, crop: e.target.value })}
            className="w-full p-2 border rounded-lg" />
        </div>
        <div>
          <label className="font-semibold text-gray-700 block mb-1">{t.area}</label>
          <div className="flex gap-1">
            <input type="number" step="0.1" min="0.1" value={form.areaVal}
              onChange={(e) => setForm({ ...form, areaVal: e.target.value })} className="w-1/2 p-2 border rounded-lg" />
            <select value={form.areaUnit} onChange={(e) => setForm({ ...form, areaUnit: e.target.value })}
              className="w-1/2 p-1.5 border rounded-lg text-[11px]">
              {INDIAN_LAND_UNITS.map((u) => (
                <option key={u.id} value={u.id}>{u.label[language] || u.label.en}</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="font-semibold text-gray-700 block mb-1">{t.seed}</label>
          <input type="number" min="0" value={form.seedCost} onChange={(e) => setForm({ ...form, seedCost: e.target.value })}
            placeholder="0" className="w-full p-2 border rounded-lg" />
        </div>
        <div>
          <label className="font-semibold text-gray-700 block mb-1">{t.fert}</label>
          <input type="number" min="0" value={form.fertCost} onChange={(e) => setForm({ ...form, fertCost: e.target.value })}
            placeholder="0" className="w-full p-2 border rounded-lg" />
        </div>
        <div>
          <label className="font-semibold text-gray-700 block mb-1">{t.pest}</label>
          <input type="number" min="0" value={form.pestCost} onChange={(e) => setForm({ ...form, pestCost: e.target.value })}
            placeholder="0" className="w-full p-2 border rounded-lg" />
        </div>
        <div>
          <label className="font-semibold text-gray-700 block mb-1">{t.water}</label>
          <input type="number" min="0" value={form.waterCost} onChange={(e) => setForm({ ...form, waterCost: e.target.value })}
            placeholder="0" className="w-full p-2 border rounded-lg" />
        </div>
        <div>
          <label className="font-semibold text-gray-700 block mb-1">{t.labour}</label>
          <input type="number" min="0" value={form.labourCost} onChange={(e) => setForm({ ...form, labourCost: e.target.value })}
            placeholder="0" className="w-full p-2 border rounded-lg" />
        </div>
        <div>
          <label className="font-semibold text-gray-700 block mb-1">{t.yieldKg}</label>
          <input type="number" min="0" required value={form.yieldKg} onChange={(e) => setForm({ ...form, yieldKg: e.target.value })}
            placeholder="1800" className="w-full p-2 border rounded-lg" />
        </div>
        <div>
          <label className="font-semibold text-gray-700 block mb-1">{t.priceKg}</label>
          <input type="number" step="0.1" min="0" required value={form.pricePerKg} onChange={(e) => setForm({ ...form, pricePerKg: e.target.value })}
            placeholder="24.41" className="w-full p-2 border rounded-lg" />
        </div>
        <div className="flex items-end">
          <button type="submit"
            className="w-full py-2 px-3 bg-emerald-600 text-white rounded-lg font-bold hover:bg-emerald-700 flex items-center justify-center gap-1">
            <Plus className="w-4 h-4" /> {t.addEntry}
          </button>
        </div>
      </form>

      <div>
        <h3 className="text-sm font-bold text-gray-700 mb-3">{t.entries} ({rows.length})</h3>
        {rows.length === 0 ? (
          <p className="text-xs text-gray-400">{t.empty}</p>
        ) : (
          <div className="space-y-2">
            {rows.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-gray-50 border border-gray-200 text-xs">
                <div>
                  <span className="font-bold text-gray-900">{r.crop}</span>
                  <span className="text-gray-500 ml-2">({r.acres} ac · {r.yieldKg} kg @ ₹{r.pricePerKg}/kg)</span>
                </div>
                <div className="flex items-center gap-4">
                  <span>{t.totalCost}: <strong>₹{r.totalCost.toLocaleString()}</strong></span>
                  <span>{t.revenue}: <strong>₹{r.revenue.toLocaleString()}</strong></span>
                  <span className={`font-bold ${r.netProfit >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                    {t.netProfit}: ₹{r.netProfit.toLocaleString()}
                  </span>
                  <button type="button" onClick={() => handleDelete(r.id)} className="text-gray-400 hover:text-red-600">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default FarmProfitLedger;
