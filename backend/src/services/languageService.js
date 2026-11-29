/**
 * AgriSathi V3 — Robust Multilingual Language & Script Detection Engine
 * Supports: English (en), Bengali (bn), Hindi (hi), Banglish (bn-latin), Hinglish (hi-latin)
 */

class LanguageService {
  detectLanguage(text, contextLang = null) {
    const str = String(text || '').trim();
    if (!str) {
      const defaultLang = (contextLang === 'bn' || contextLang === 'bengali') ? 'bn' : ((contextLang === 'hi' || contextLang === 'hindi') ? 'hi' : 'en');
      return {
        language: defaultLang,
        script: defaultLang === 'bn' ? 'bengali' : (defaultLang === 'hi' ? 'devanagari' : 'latin'),
        romanized: false,
        confidence: 0.90
      };
    }

    // Layer 1: Unicode Script Inspection
    const bengaliChars = (str.match(/[\u0980-\u09FF]/g) || []).length;
    const devanagariChars = (str.match(/[\u0900-\u097F]/g) || []).length;
    const totalChars = str.length;

    if (bengaliChars > 0 && bengaliChars >= devanagariChars) {
      return {
        language: 'bn',
        script: 'bengali',
        romanized: false,
        confidence: Math.min(0.99, roundTwo(0.85 + (bengaliChars / totalChars) * 0.15))
      };
    }

    if (devanagariChars > 0 && devanagariChars > bengaliChars) {
      return {
        language: 'hi',
        script: 'devanagari',
        romanized: false,
        confidence: Math.min(0.99, roundTwo(0.85 + (devanagariChars / totalChars) * 0.15))
      };
    }

    // Layer 2: Romanized-Language Classifier (Banglish & Hinglish)
    const lower = str.toLowerCase();
    const words = lower.split(/\s+/);

    const banglishKeywords = ['ami', 'tumi', 'apni', 'amar', 'tomar', 'apnar', 'ki', 'ache', 'nei', 'hobe', 'korte', 'parbo', 'dhan', 'mati', 'pata', 'rog', 'sar', 'jol', 'kemon', 'kothay', 'kecho', 'brishti', 'jomi'];
    const hinglishKeywords = ['mujhe', 'mera', 'meri', 'mere', 'tum', 'kya', 'kaise', 'kab', 'paani', 'barish', 'bimari', 'keeda', 'khad', 'patte', 'chahiye', 'karo', 'karni', 'fasal', 'mitti', 'sinchai'];

    let bnScore = 0;
    let hiScore = 0;

    words.forEach(w => {
      const cleanW = w.replace(/[^a-z]/g, '');
      if (banglishKeywords.includes(cleanW)) bnScore += 2;
      if (hinglishKeywords.includes(cleanW)) hiScore += 2;
    });

    if (bnScore > 0 && bnScore >= hiScore) {
      return {
        language: 'bn',
        script: 'latin',
        romanized: true,
        confidence: Math.min(0.95, roundTwo(0.75 + (bnScore * 0.05)))
      };
    }

    if (hiScore > 0 && hiScore > bnScore) {
      return {
        language: 'hi',
        script: 'latin',
        romanized: true,
        confidence: Math.min(0.95, roundTwo(0.75 + (hiScore * 0.05)))
      };
    }

    // Layer 3: Context Fallback or English Default
    if (contextLang === 'bn' || contextLang === 'bengali') {
      return { language: 'bn', script: 'bengali', romanized: false, confidence: 0.85 };
    }
    if (contextLang === 'hi' || contextLang === 'hindi') {
      return { language: 'hi', script: 'devanagari', romanized: false, confidence: 0.85 };
    }

    return {
      language: 'en',
      script: 'latin',
      romanized: false,
      confidence: 0.98
    };
  }

  getSystemPromptLanguageInstruction(langObj) {
    const { language, script, romanized } = langObj;
    if (language === 'bn') {
      return "CRITICAL LANGUAGE MANDATE: You MUST respond strictly in Bengali (বাংলা) script. Do not output English or Hindi paragraphs.";
    }
    if (language === 'hi') {
      return "CRITICAL LANGUAGE MANDATE: You MUST respond strictly in Hindi (हिन्दी) Devanagari script. Do not output English or Bengali paragraphs.";
    }
    return "CRITICAL LANGUAGE MANDATE: Respond strictly in English. Do not output Bengali or Hindi script.";
  }
}

function roundTwo(num) {
    return Math.round(num * 100) / 100;
}

module.exports = new LanguageService();
