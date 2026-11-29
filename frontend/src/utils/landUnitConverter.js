/**
 * Standard Indian Agricultural Land Unit Conversions to Acres
 * Used across Profile, Irrigation, Water Advisory, Soil Analysis & Yield Calculators
 */

export const INDIAN_LAND_UNITS = [
  { id: 'acres',    acresPerUnit: 1,       label: { en: 'Acres',                 hi: 'एकड़',                bn: 'একর' } },
  { id: 'hectares', acresPerUnit: 2.47105, label: { en: 'Hectares',              hi: 'हेक्टेयर',           bn: 'হেক্টর' } },
  { id: 'bigha_wb', acresPerUnit: 0.3306,  label: { en: 'Bigha (WB / Assam)',    hi: 'बीघा (बंगाल / असम)',  bn: 'বিঘা (পশ্চিমবঙ্গ)' } },
  { id: 'bigha_up', acresPerUnit: 0.625,   label: { en: 'Pucca Bigha (UP/Bihar)',hi: 'पक्का बीघा (UP/बिहार)',bn: 'পাকা বিঘা (UP/বিহার)' } },
  { id: 'katha',    acresPerUnit: 0.01653, label: { en: 'Katha (720 sq ft)',     hi: 'कट्ठा',              bn: 'কাঠা' } },
  { id: 'guntha',   acresPerUnit: 0.025,   label: { en: 'Guntha (MH / KA)',      hi: 'गुंठा',              bn: 'গুণ্ঠা' } },
  { id: 'killa',    acresPerUnit: 1,       label: { en: 'Killa (Punjab/Haryana)',hi: 'किल्ला',             bn: 'কিল্লা' } },
];

export function convertToAcres(value, unitId = 'acres') {
  const n = parseFloat(value);
  if (Number.isNaN(n) || n < 0) return 0;
  const unit = INDIAN_LAND_UNITS.find((u) => u.id === unitId) || INDIAN_LAND_UNITS[0];
  return Number((n * unit.acresPerUnit).toFixed(3));
}

export function convertFromAcres(acres, unitId = 'acres') {
  const n = parseFloat(acres);
  if (Number.isNaN(n) || n < 0) return 0;
  const unit = INDIAN_LAND_UNITS.find((u) => u.id === unitId) || INDIAN_LAND_UNITS[0];
  return Number((n / unit.acresPerUnit).toFixed(2));
}
