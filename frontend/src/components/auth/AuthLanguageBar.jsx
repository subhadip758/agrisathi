import React from 'react';
import { useLanguage } from '../../context/LanguageContext';

const LANG_OPTIONS = [
  { code: 'en', label: 'EN' },
  { code: 'hi', label: 'हिंदी' },
  { code: 'bn', label: 'বাংলা' },
];

export default function AuthLanguageBar() {
  const { language, setLanguage } = useLanguage();

  return (
    <div className="flex justify-end mb-3">
      <div className="inline-flex items-center gap-1 bg-white/90 border border-emerald-200 rounded-full p-1 shadow-sm">
        {LANG_OPTIONS.map((opt) => (
          <button
            key={opt.code}
            type="button"
            onClick={() => setLanguage(opt.code)}
            className={`px-2.5 py-1 rounded-full text-xs font-bold transition ${
              language === opt.code
                ? 'bg-emerald-600 text-white'
                : 'text-gray-600 hover:bg-emerald-50'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}
