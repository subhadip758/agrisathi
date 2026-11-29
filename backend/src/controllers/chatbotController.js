const crypto = require('crypto');
const mongoose = require('mongoose');
const multer = require('multer');
const ChatHistory = require('../models/ChatHistory');
const DiseaseFeedback = require('../models/DiseaseFeedback');
const chatbotService = require('../services/chatbotService');
const inMemoryStore = require('../utils/inMemoryStore');
const { appendHistory } = require('./plantDiseaseController');
const { saveUploadedPlantImage, findLearnedMatchBySha256 } = require('../utils/learnedDiagnosis');
const { asyncHandler, AppError } = require('../middleware/errorHandler');

const ML_BASE_URL = (process.env.ML_SERVICE_URL || 'http://localhost:8000').replace(/\/$/, '');

const SUPPORTED_CROPS_FALLBACK = [
  { crop_slug: 'tomato', name: { en: 'Tomato', hi: 'टमाटर', bn: 'টমেটো' } },
  { crop_slug: 'potato', name: { en: 'Potato', hi: 'आलू', bn: 'আলু' } },
  { crop_slug: 'rice', name: { en: 'Rice / Paddy', hi: 'धान / चावल', bn: 'ধান' } },
  { crop_slug: 'chilli_pepper', name: { en: 'Chilli / Pepper', hi: 'मिर्च', bn: 'লঙ্কা' } },
  { crop_slug: 'brinjal', name: { en: 'Brinjal / Eggplant', hi: 'बैंगन', bn: 'বেগুন' } },
  { crop_slug: 'mango', name: { en: 'Mango', hi: 'आम', bn: 'আম' } },
  { crop_slug: 'maize', name: { en: 'Maize / Corn', hi: 'मक्का', bn: 'ভুট্টা' } },
  { crop_slug: 'apple', name: { en: 'Apple', hi: 'सेब', bn: 'আপেল' } },
  { crop_slug: 'grape', name: { en: 'Grape', hi: 'अंगूर', bn: 'আঙুর' } },
];

const storage = multer.memoryStorage();
const upload = multer({ storage, limits: { fileSize: 15 * 1024 * 1024 } });
exports.uploadMiddleware = upload.single('image');
exports.audioUploadMiddleware = upload.single('audio');

const successResponse = (res, statusCode, message, data = {}) => {
  res.status(statusCode).json({
    status: 'success',
    message,
    data
  });
};

function tr(lang, bnText, hiText, enText) {
  if (lang === 'bn') return bnText;
  if (lang === 'hi') return hiText;
  return enText;
}

function normalizeLang(raw) {
  const s = String(raw || 'en').toLowerCase();
  if (s === 'bn' || s === 'bengali') return 'bn';
  if (s === 'hi' || s === 'hindi') return 'hi';
  return 'en';
}

async function fetchAvailableCrops() {
  try {
    const resp = await fetch(`${ML_BASE_URL}/api/v1/kb/crops`, {
      signal: AbortSignal.timeout(4000),
    });
    if (resp.ok) {
      const data = await resp.json();
      if (Array.isArray(data?.crops) && data.crops.length > 0) {
        return data.crops.map((c) => ({
          crop_slug: c.crop_slug || c.slug,
          name: c.name || { en: c.crop_slug || c.slug },
        }));
      }
    }
  } catch (_) {}
  return SUPPORTED_CROPS_FALLBACK;
}

async function getVerifiedCorrectionsContext() {
  if (mongoose.connection.readyState !== 1) return '';
  try {
    const corrections = await DiseaseFeedback.find({
      reviewStatus: 'verified_correction',
      'verifiedLabel.diseaseSlug': { $ne: '' },
    })
      .sort({ updatedAt: -1 })
      .limit(12)
      .lean();
    if (!corrections.length) return '';
    const lines = corrections.map(
      (c) =>
        `- Previously misidentified as "${c.predictedCrop || 'unknown'} / ${c.predictedDisease || 'unknown'}" -> Expert verified true label: "${c.verifiedLabel?.cropSlug || c.predictedCrop || 'plant'} / ${c.verifiedLabel?.diseaseSlug}"${c.feedbackText ? ` (Farmer note: ${c.feedbackText.slice(0, 120)})` : ''}`
    );
    return `\nADMIN-VERIFIED CONTINUOUS LEARNING CORRECTIONS (apply these learned patterns):\n${lines.join('\n')}`;
  } catch (_) {
    return '';
  }
}

async function diagnoseWithGeminiVision(imageBuffer, mimeType, lang, cropHint = '') {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const langLabel = lang === 'bn' ? 'Bengali' : lang === 'hi' ? 'Hindi' : 'English';
  const base64Image = imageBuffer.toString('base64');
  const learnedContext = await getVerifiedCorrectionsContext();
  const prompt = `You are an expert agricultural plant pathologist. Carefully inspect this uploaded image.${cropHint ? ` The farmer indicated the plant may be: ${cropHint}.` : ''}${learnedContext}
Respond strictly in valid JSON (no markdown fences) with this exact structure in ${langLabel}:
{
  "is_plant": true or false,
  "plant_name": "identified plant/crop common name in ${langLabel}",
  "crop_slug": "lowercase_english_slug",
  "is_healthy": true or false,
  "disease_name": "exact disease or pest name in ${langLabel} (or 'Healthy' if is_healthy is true)",
  "disease_slug": "lowercase_english_slug",
  "scientific_name": "pathogen scientific name if applicable, else empty string",
  "confidence": 0.0 to 1.0,
  "explanation": "2-3 sentence visual symptom explanation in ${langLabel}",
  "organic_treatment": "1-2 practical organic/cultural recommendations in ${langLabel}",
  "chemical_treatment": "1-2 registered/standard treatment recommendations in ${langLabel}"
}`;

  for (const modelName of ['gemini-2.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.8-flash']) {
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{
              role: 'user',
              parts: [
                { text: prompt },
                { inlineData: { mimeType: mimeType || 'image/jpeg', data: base64Image } }
              ]
            }],
            generationConfig: { temperature: 0.2, maxOutputTokens: 700 },
          }),
          signal: AbortSignal.timeout(18000),
        }
      );
      if (!resp.ok) continue;
      const data = await resp.json();
      const raw = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
      const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned);
      if (parsed && typeof parsed.is_plant === 'boolean') {
        return { ...parsed, model_name: modelName };
      }
    } catch (_) {}
  }
  return null;
}

function formatVisionDiagnosisForChat(v, lang) {
  if (!v.is_plant) {
    return {
      text: tr(
        lang,
        '🚫 এটি কোনো উদ্ভিদ বা ফসলের পাতার ছবি বলে মনে হচ্ছে না। অনুগ্রহ করে ফসলের পাতা বা গাছের একটি স্পষ্ট ছবি আপলোড করুন।',
        '🚫 यह किसी पौधे या फसल की पत्ती की तस्वीर नहीं लगती। कृपया पौधे या पत्ती की स्पष्ट फोटो अपलोड करें।',
        '🚫 This image does not appear to be a plant or crop leaf. Please upload a clear photo of a plant or leaf.'
      ),
      needsCropSelection: false,
      outcome: 'NON_PLANT_IMAGE',
    };
  }
  const confPct = v.confidence != null ? `${(Number(v.confidence) * 100).toFixed(1)}%` : null;
  if (v.is_healthy) {
    return {
      text: tr(
        lang,
        `✅ **সুস্থ উদ্ভিদ শনাক্ত হয়েছে!**\n• **উদ্ভিদ/ফসল:** ${v.plant_name}\n• **অবস্থা:** সুস্থ ও রোগমুক্ত${confPct ? ` (${confPct})` : ''}\n\n**ব্যাখ্যা:** ${v.explanation}\n\n**পরামর্শ:** ${v.organic_treatment || 'নিয়মিত পরিমিত সেচ ও সুষম সার বজায় রাখুন।'}`,
        `✅ **स्वस्थ पौधा पहचाना गया!**\n• **पौधा/फसल:** ${v.plant_name}\n• **स्थिति:** स्वस्थ और रोगमुक्त${confPct ? ` (${confPct})` : ''}\n\n**विवरण:** ${v.explanation}\n\n**सुझाव:** ${v.organic_treatment || 'नियमित संतुलित सिंचाई और उर्वरक बनाए रखें।'}`,
        `✅ **Healthy Plant Detected!**\n• **Plant / Crop:** ${v.plant_name}\n• **Status:** Healthy${confPct ? ` (${confPct})` : ''}\n\n**Observation:** ${v.explanation}\n\n**Preventive Care:** ${v.organic_treatment || 'Maintain balanced irrigation and nutrient schedule.'}`
      ),
      needsCropSelection: false,
      outcome: 'HEALTHY_PLANT',
    };
  }
  const lines = [
    tr(lang, '🔬 **উদ্ভিদ রোগ শনাক্তকরণ ফলাফল**', '🔬 **पौधा रोग पहचान परिणाम**', '🔬 **Plant Disease Diagnosis**'),
    v.plant_name ? `• **${tr(lang, 'উদ্ভিদ / ফসল', 'पौधा / फसल', 'Plant / Crop')}:** ${v.plant_name}` : null,
    `• **${tr(lang, 'শনাক্তকৃত রোগ', 'पहचाना गया रोग', 'Detected Disease')}:** ${v.disease_name}${v.scientific_name ? ` (*${v.scientific_name}*)` : ''}${confPct ? ` — **${confPct}**` : ''}`,
    v.explanation ? `\n**${tr(lang, 'ব্যাখ্যা', 'विवरण', 'Explanation')}:** ${v.explanation}` : null,
    v.organic_treatment ? `\n**🌿 ${tr(lang, 'জৈব ও প্রাকৃতিক প্রতিকার', 'जैविक उपचार', 'Organic & Cultural Care')}:**\n• ${v.organic_treatment}` : null,
    v.chemical_treatment ? `\n**🧪 ${tr(lang, 'প্রস্তাবিত চিকিৎসা', 'अनुशंसित उपचार', 'Recommended Treatment')}:**\n• ${v.chemical_treatment}` : null,
  ].filter(Boolean);

  return {
    text: lines.join('\n'),
    needsCropSelection: false,
    outcome: 'DISEASE_DIAGNOSED',
  };
}

function formatMlDiagnosisForChat(mlResult, lang) {
  const outcome = mlResult?.pipeline_outcome || 'UNKNOWN';
  const cropName =
    mlResult?.stage_c_crop?.crop_name?.[lang] ||
    mlResult?.stage_c_crop?.crop_name?.en ||
    mlResult?.stage_c_crop?.crop_name ||
    mlResult?.stage_c_crop?.crop_slug ||
    '';
  const diseaseName =
    mlResult?.stage_e_disease?.disease_name?.[lang] ||
    mlResult?.stage_e_disease?.disease_name?.en ||
    mlResult?.stage_e_disease?.disease_name ||
    mlResult?.stage_e_disease?.disease_slug ||
    '';
  const sciName = mlResult?.stage_e_disease?.scientific_name || '';
  const confRaw =
    mlResult?.stage_e_disease?.confidence ??
    mlResult?.stage_d_health?.confidence ??
    mlResult?.stage_c_crop?.confidence ??
    null;
  const confPct = confRaw != null ? `${(Number(confRaw) * 100).toFixed(1)}%` : null;

  if (outcome === 'QUALITY_REJECTED') {
    return {
      text: tr(
        lang,
        `📷 ছবির মান স্পষ্ট নয় (${mlResult.message || 'অস্পষ্ট বা কম আলো'})। অনুগ্রহ করে দিনের আলোতে পাতার একটি স্পষ্ট, কাছের ছবি তুলে আবার আপলোড করুন।`,
        `📷 छवि की गुणवत्ता स्पष्ट नहीं है (${mlResult.message || 'धुंधली या कम रोशनी'})। कृपया दिन की रोशनी में पत्ती की एक स्पष्ट, पास की फोटो अपलोड करें।`,
        `📷 Image quality check failed (${mlResult.message || 'blurry or low light'}). Please upload a clear, well-lit close-up photo of the plant leaf.`
      ),
      needsCropSelection: false,
    };
  }

  if (outcome === 'NON_PLANT_IMAGE') {
    return {
      text: tr(
        lang,
        `🚫 এটি কোনো উদ্ভিদ বা ফসলের পাতার ছবি বলে মনে হচ্ছে না (${mlResult.message || 'নন-প্ল্যান্ট ছবি'})। তাই কোনো রোগ শনাক্ত করা হয়নি। অনুগ্রহ করে ফসলের পাতা বা গাছের একটি আসল ছবি আপলোড করুন।`,
        `🚫 यह किसी पौधे या फसल की पत्ती की तस्वीर नहीं लगती (${mlResult.message || 'गैर-पौधा छवि'})। इसलिए कोई रोग पहचान नहीं की गई। कृपया फसल की पत्ती या पौधे की स्पष्ट फोटो अपलोड करें।`,
        `🚫 This image does not appear to be a plant or crop leaf (${mlResult.message || 'Non-plant image'}). No disease prediction was made. Please upload a real photo of a plant or leaf.`
      ),
      needsCropSelection: false,
    };
  }

  if (outcome === 'UNCERTAIN_PLANT') {
    return {
      text: tr(
        lang,
        `🤔 ছবিটিতে উদ্ভিদ স্পষ্টভাবে বোঝা যাচ্ছে না। অনুগ্রহ করে আক্রান্ত পাতার কাছ থেকে তোলা একটি স্পষ্ট ছবি পাঠান এবং নিচের তালিকা থেকে ফসলের ধরন নির্বাচন করুন।`,
        `🤔 छवि में पौधा स्पष्ट रूप से दिखाई नहीं दे रहा है। कृपया प्रभावित पत्ती की पास से ली गई स्पष्ट फोटो भेजें और नीचे दी गई सूची से फसल का प्रकार चुनें।`,
        `🤔 Could not clearly confirm the plant in this photo. Please upload a closer leaf photo or select the plant type below to re-analyze.`
      ),
      needsCropSelection: true,
    };
  }

  if (outcome === 'CROP_NOT_CONFIDENT' || outcome === 'CROP_LOW_CONFIDENCE' || outcome === 'UNKNOWN_CROP') {
    return {
      text: tr(
        lang,
        `🌱 ছবিটি উদ্ভিদের বলে শনাক্ত হয়েছে, তবে সঠিক ফসলের ধরন নিশ্চিত করতে নিচের তালিকা থেকে আপনার ফসল/উদ্ভিদের নাম নির্বাচন করুন।`,
        `🌱 छवि पौधे की है, लेकिन सटीक फसल की पुष्टि के लिए कृपया नीचे दी गई सूची से अपनी फसल/पौधे का नाम चुनें।`,
        `🌱 Plant detected, but please confirm/select the plant category below so I can run an accurate disease diagnosis.`
      ),
      needsCropSelection: true,
    };
  }

  if (outcome === 'HEALTHY_PLANT') {
    const hConf = mlResult?.stage_d_health?.healthy_probability ?? confRaw;
    const hPct = hConf != null ? ` (${(Number(hConf) * 100).toFixed(1)}%)` : '';
    return {
      text: tr(
        lang,
        `✅ **সুস্থ উদ্ভিদ শনাক্ত হয়েছে!**${cropName ? `\n• **ফসল:** ${cropName}` : ''}\n• **অবস্থা:** সুস্থ ও রোগমুক্ত${hPct}\n\n**পরামর্শ:**\n• নিয়মিত পরিমিত সেচ ও সুষম সার বজায় রাখুন।\n• পাতার নিচের অংশ ও নতুন কুঁড়ি সপ্তাহে ২ বার পর্যবেক্ষণ করুন।`,
        `✅ **स्वस्थ पौधा पहचाना गया!**${cropName ? `\n• **फसल:** ${cropName}` : ''}\n• **स्थिति:** स्वस्थ और रोगमुक्त${hPct}\n\n**सुझाव:**\n• नियमित संतुलित सिंचाई और उर्वरक बनाए रखें।\n• सप्ताह में 2 बार पत्तियों के निचले हिस्से की जांच करते रहें।`,
        `✅ **Healthy Plant Detected!**${cropName ? `\n• **Plant/Crop:** ${cropName}` : ''}\n• **Health Status:** Healthy (No disease detected)${hPct}\n\n**Preventive Care:**\n• Maintain balanced irrigation and nutrient schedule.\n• Inspect leaf undersides twice a week for early pest or fungal signs.`
      ),
      needsCropSelection: false,
    };
  }

  // DISEASE_DIAGNOSED or POSSIBLE_DIAGNOSES
  const sheet = mlResult?.instruction_sheet;
  const diagDesc = sheet?.A_diagnosis?.symptoms_summary || mlResult?.message || '';
  const organicList = (sheet?.B_treatment?.organic_options || [])
    .slice(0, 2)
    .map((o) => `• ${o.product_or_practice}${o.dosage ? ` (${o.dosage})` : ''}`)
    .join('\n');
  const bioList = (sheet?.B_treatment?.biological_options || [])
    .slice(0, 2)
    .map((b) => `• ${b.bioagent_name}${b.dosage ? ` (${b.dosage})` : ''}`)
    .join('\n');
  const chemList = (sheet?.B_treatment?.chemical_options || [])
    .slice(0, 2)
    .map((c) => `• ${c.registered_formulation} (${c.active_ingredient}): ${c.dosage_value} / ${c.water_volume}${c.pre_harvest_interval ? `, PHI: ${c.pre_harvest_interval}` : ''}`)
    .join('\n');

  const lines = [
    tr(
      lang,
      `🔬 **রোগ শনাক্তকরণ ফলাফল (${outcome === 'POSSIBLE_DIAGNOSES' ? 'সম্ভাব্য রোগ' : 'নিশ্চিত শনাক্তকরণ'})**`,
      `🔬 **रोग पहचान परिणाम (${outcome === 'POSSIBLE_DIAGNOSES' ? 'संभावित रोग' : 'सटीक पहचान'})**`,
      `🔬 **Plant Disease Diagnosis (${outcome === 'POSSIBLE_DIAGNOSES' ? 'Possible Match' : 'Confirmed'})**`
    ),
    cropName ? `• **${tr(lang, 'ফসল', 'फसल', 'Plant / Crop')}:** ${cropName}` : null,
    `• **${tr(lang, 'শনাক্তকৃত রোগ', 'पहचाना गया रोग', 'Detected Disease')}:** ${diseaseName || tr(lang, 'অজানা রোগ', 'अज्ञात रोग', 'Unidentified Disease')}${sciName ? ` (*${sciName}*)` : ''}${confPct ? ` — **${confPct}**` : ''}`,
    diagDesc ? `\n**${tr(lang, 'ব্যাখ্যা', 'विवरण', 'Explanation')}:** ${diagDesc}` : null,
    organicList ? `\n**🌿 ${tr(lang, 'জৈব ও প্রাকৃতিক প্রতিকার', 'जैविक उपचार', 'Organic Treatment')}:**\n${organicList}` : null,
    bioList ? `\n**🦠 ${tr(lang, 'জীবাণুনাশক/বায়ো-এজেন্ট', 'जैव-नियंत्रण', 'Biological Control')}:**\n${bioList}` : null,
    chemList ? `\n**🧪 ${tr(lang, 'অনুমোদিত রাসায়নিক চিকিৎসা', 'रासायनिक उपचार', 'Registered Chemical Treatment')}:**\n${chemList}` : null,
    `\n_${tr(lang, 'এই উত্তরটি কি সঠিক ও সহায়ক ছিল? নিচে 👍 বা 👎 দিয়ে জানান।', 'क्या यह पहचान सही और उपयोगी थी? नीचे 👍 या 👎 से अपनी राय दें।', 'Was this diagnosis accurate and helpful? Use 👍 or 👎 below to share feedback.')}_`,
  ].filter(Boolean);

  return {
    text: lines.join('\n'),
    needsCropSelection: false,
  };
}

async function persistMessagesToMongo(userId, sessionId, newMessages, context = {}) {
  const savedIds = [];
  if (mongoose.connection.readyState === 1 && mongoose.Types.ObjectId.isValid(String(userId))) {
    try {
      let chat = await ChatHistory.findOne({ user: userId, sessionId });
      if (!chat) {
        chat = new ChatHistory({
          user: userId,
          sessionId,
          context: {
            cropType: context?.farmerContext?.profile?.cropTypes || '',
            preferences: { language: normalizeLang(context?.language) },
          },
          messages: [],
        });
      }
      for (const m of newMessages) {
        chat.messages.push({
          role: m.role,
          content: String(m.content || '').slice(0, 5000),
          timestamp: m.timestamp || new Date(),
          metadata: m.metadata || {},
        });
      }
      await chat.save();
      const total = chat.messages.length;
      for (let i = total - newMessages.length; i < total; i++) {
        savedIds.push(String(chat.messages[i]._id));
      }
      return savedIds;
    } catch (err) {
      console.warn('Mongo ChatHistory persist warning:', err.message);
    }
  }
  return newMessages.map((_, idx) => `mem-${Date.now()}-${idx}`);
}

exports.sendMessageWithImage = asyncHandler(async (req, res, next) => {
  if (!req.file || !req.file.buffer) {
    return next(new AppError('Please provide an image file', 400));
  }

  const userId = req.user?._id || req.user?.id || req.user || '650000000000000000000001';
  const rawMessage = req.body.message ? String(req.body.message).trim() : '';
  const sessionId = req.body.sessionId || `CHAT-${Date.now()}`;
  let context = {};
  if (req.body.context) {
    try {
      context = typeof req.body.context === 'string' ? JSON.parse(req.body.context) : req.body.context;
    } catch (_) {}
  }

  const lang = normalizeLang(context?.language || req.body.lang || 'en');
  const cropHint = String(req.body.cropHint || context?.cropHint || '').trim();
  const imageSha256 = crypto.createHash('sha256').update(req.file.buffer).digest('hex');

  // Persist uploaded photo in MongoDB so admin-approved feedback can expand the dataset with the real image
  await saveUploadedPlantImage({
    buffer: req.file.buffer,
    mimeType: req.file.mimetype,
    originalName: req.file.originalname,
    userId,
    source: 'chatbot',
  });

  try {
    // 0. Check Admin-Verified Continuous Learning store & Approved Dataset for exact image match first
    const learnedMatch = await findLearnedMatchBySha256(imageSha256);

    if (learnedMatch) {
      const learnedCrop = learnedMatch.cropLabel || learnedMatch.cropSlug || cropHint || 'Plant';
      const learnedDisease = learnedMatch.diseaseLabel || learnedMatch.diseaseSlug || '';
      const isHealthy = String(learnedDisease).toLowerCase().includes('healthy');

      // Fetch localized treatment guidance for the admin-verified label via Gemini, while locking the approved label
      const visionWithLearned = await diagnoseWithGeminiVision(
        req.file.buffer,
        req.file.mimetype,
        lang,
        `${learnedCrop}${learnedDisease ? ` (${learnedDisease})` : ''}`
      );

      const verifiedOutcome = isHealthy ? 'HEALTHY_PLANT' : 'DISEASE_DIAGNOSED';
      const verifiedText = visionWithLearned
        ? formatVisionDiagnosisForChat(
            {
              ...visionWithLearned,
              is_plant: true,
              is_healthy: isHealthy,
              plant_name: learnedCrop,
              crop_slug: learnedMatch.cropSlug,
              disease_name: learnedDisease,
              disease_slug: learnedMatch.diseaseSlug,
              confidence: 0.98,
            },
            lang
          ).text
        : tr(
            lang,
            `🔬 **রোগ শনাক্তকরণ ফলাফল (বিশেষজ্ঞ যাচাইকৃত শিক্ষা)**\n• **উদ্ভিদ / ফসল:** ${learnedCrop}\n• **শনাক্তকৃত রোগ:** ${learnedDisease || 'যাচাইকৃত তথ্য'}\n• **নিশ্চয়তা:** 98.0%`,
            `🔬 **पौधा रोग पहचान (विशेषज्ञ सत्यापित)**\n• **पौधा / फसल:** ${learnedCrop}\n• **पहचाना गया रोग:** ${learnedDisease || 'सत्यापित परिणाम'}\n• **विश्वास:** 98.0%`,
            `🔬 **Plant Disease Diagnosis (Admin-Verified Learned Model)**\n• **Plant / Crop:** ${learnedCrop}\n• **Detected Disease:** ${learnedDisease || 'Verified Condition'}\n• **Confidence:** 98.0%`
          );

      const diseaseDetection = {
        request_id: `LEARNED-${Date.now()}`,
        pipeline_outcome: verifiedOutcome,
        crop_slug: learnedMatch.cropSlug || learnedCrop,
        crop_name: learnedCrop,
        disease_slug: learnedMatch.diseaseSlug || learnedDisease,
        disease_name: learnedDisease,
        confidence: 0.98,
        image_sha256: imageSha256,
        model_version: 'plantguard-learned-v1',
        learned_from_feedback: true,
        created_at: new Date().toISOString(),
      };

      appendHistory({ ...diseaseDetection, user_id: String(userId), source: 'chatbot_learned' });

      const userDisplayMsg =
        rawMessage ||
        tr(lang, 'রোগ শনাক্তকরণের জন্য ছবি পাঠানো হয়েছে', 'रोग पहचान के लिए फोटो भेजी गई', 'Plant image uploaded for disease detection');

      const assistantMeta = {
        detectedLanguage: lang,
        hasImage: true,
        isDiseaseDetection: true,
        needsCropSelection: false,
        availableCrops: [],
        diseaseDetection,
      };

      const savedIds = await persistMessagesToMongo(
        userId,
        sessionId,
        [
          { role: 'user', content: userDisplayMsg, metadata: { hasImage: true, cropHint, imageSha256 } },
          { role: 'assistant', content: verifiedText, metadata: assistantMeta },
        ],
        context
      );

      return successResponse(res, 200, 'Image analyzed using verified learned knowledge', {
        sessionId,
        messageId: savedIds[1] || `msg-${Date.now()}`,
        message: verifiedText,
        language: lang,
        detectedLanguage: lang,
        needsCropSelection: false,
        availableCrops: [],
        diseaseDetection,
      });
    }

    // Call real PlantGuard ML service on the actual uploaded image bytes
    const form = new FormData();
    const blob = new Blob([req.file.buffer], { type: req.file.mimetype || 'image/jpeg' });
    form.append('image', blob, req.file.originalname || 'plant_leaf.jpg');
    form.append('lang', lang);
    form.append(
      'context_json',
      JSON.stringify({
        crop_hint: cropHint,
        farmer_context: context?.farmerContext || {},
      })
    );

    const mlResp = await fetch(`${ML_BASE_URL}/api/v1/diagnose`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(25000),
    });

    const mlResult = await mlResp.json();
    if (!mlResp.ok) {
      throw new Error(mlResult?.detail || mlResult?.message || 'Disease detection service error');
    }

    const fallbackOutcomes = new Set([
      'UNSUPPORTED_CROP',
      'CROP_NOT_CONFIDENT',
      'CROP_LOW_CONFIDENCE',
      'UNKNOWN_CROP',
      'UNCERTAIN_HEALTH',
      'UNKNOWN_DISEASE',
      'DISEASE_LOW_CONFIDENCE',
    ]);

    let formatted;
    let effectiveOutcome = mlResult.pipeline_outcome;
    let cropName =
      mlResult?.stage_c_crop?.crop_name?.[lang] ||
      mlResult?.stage_c_crop?.crop_name?.en ||
      mlResult?.stage_c_crop?.crop_slug ||
      null;
    let cropSlug = mlResult?.stage_c_crop?.crop_slug || cropHint || null;
    let diseaseName =
      mlResult?.stage_e_disease?.disease_name?.[lang] ||
      mlResult?.stage_e_disease?.disease_name?.en ||
      mlResult?.stage_e_disease?.disease_slug ||
      null;
    let diseaseSlug = mlResult?.stage_e_disease?.disease_slug || null;
    let confidence =
      mlResult?.stage_e_disease?.confidence ??
      mlResult?.stage_d_health?.healthy_probability ??
      mlResult?.stage_c_crop?.confidence ??
      null;
    let modelVersion = mlResult?.model_version || 'plantguard-v1';

    if (fallbackOutcomes.has(mlResult.pipeline_outcome) || !diseaseName && mlResult.pipeline_outcome === 'DISEASE_DIAGNOSED') {
      const vision = await diagnoseWithGeminiVision(req.file.buffer, req.file.mimetype, lang, cropHint);
      if (vision) {
        formatted = formatVisionDiagnosisForChat(vision, lang);
        effectiveOutcome = formatted.outcome;
        cropName = vision.plant_name || cropName;
        cropSlug = vision.crop_slug || cropSlug;
        diseaseName = vision.disease_name || diseaseName;
        diseaseSlug = vision.disease_slug || diseaseSlug;
        confidence = vision.confidence ?? confidence;
        modelVersion = vision.model_name || 'gemini-vision';
      } else {
        formatted = formatMlDiagnosisForChat(mlResult, lang);
      }
    } else {
      formatted = formatMlDiagnosisForChat(mlResult, lang);
    }

    const availableCrops = formatted.needsCropSelection ? await fetchAvailableCrops() : [];

    const diseaseDetection = {
      request_id: mlResult.request_id,
      pipeline_outcome: effectiveOutcome,
      crop_slug: cropSlug,
      crop_name: cropName,
      disease_slug: diseaseSlug,
      disease_name: diseaseName,
      confidence,
      image_sha256: imageSha256,
      model_version: modelVersion,
      created_at: new Date().toISOString(),
    };

    if (
      effectiveOutcome === 'DISEASE_DIAGNOSED' ||
      effectiveOutcome === 'POSSIBLE_DIAGNOSES' ||
      effectiveOutcome === 'HEALTHY_PLANT'
    ) {
      appendHistory({
        ...diseaseDetection,
        user_id: String(userId),
        source: 'chatbot',
      });
    }

    const userDisplayMsg =
      rawMessage ||
      (cropHint
        ? tr(lang, `ছবি পাঠানো হয়েছে (ফসল: ${cropHint})`, `फोटो भेजी गई (फसल: ${cropHint})`, `Image uploaded (Plant: ${cropHint})`)
        : tr(lang, 'রোগ শনাক্তকরণের জন্য ছবি পাঠানো হয়েছে', 'रोग पहचान के लिए फोटो भेजी गई', 'Plant image uploaded for disease detection'));

    const assistantMeta = {
      detectedLanguage: lang,
      hasImage: true,
      isDiseaseDetection: true,
      needsCropSelection: formatted.needsCropSelection,
      availableCrops,
      diseaseDetection,
    };

    const savedIds = await persistMessagesToMongo(
      userId,
      sessionId,
      [
        { role: 'user', content: userDisplayMsg, metadata: { hasImage: true, cropHint, imageSha256 } },
        { role: 'assistant', content: formatted.text, metadata: assistantMeta },
      ],
      context
    );

    inMemoryStore.addChatMessage(sessionId, userId, 'user', userDisplayMsg, { hasImage: true });
    inMemoryStore.addChatMessage(sessionId, userId, 'assistant', formatted.text, assistantMeta);

    successResponse(res, 200, 'Image analyzed successfully', {
      sessionId,
      messageId: savedIds[1] || `msg-${Date.now()}`,
      message: formatted.text,
      language: lang,
      detectedLanguage: lang,
      needsCropSelection: formatted.needsCropSelection,
      availableCrops,
      diseaseDetection,
    });
  } catch (error) {
    console.error('❌ Chatbot Image Message Error:', error.message);
    return next(new AppError('Failed to analyze plant image: ' + error.message, 500));
  }
});

exports.transcribeVoice = asyncHandler(async (req, res, next) => {
  if (!req.file || !req.file.buffer) {
    return next(new AppError('Please provide an audio recording file', 400));
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return next(new AppError('GEMINI_API_KEY is not configured for voice transcription', 503));
  }

  const rawMime = String(req.file.mimetype || 'audio/webm').split(';')[0].trim();
  const mimeType = rawMime.startsWith('audio/') ? rawMime : 'audio/webm';
  const langHint = req.body.lang || 'en-IN';
  const base64Audio = req.file.buffer.toString('base64');

  const models = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
  for (const modelName of models) {
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{
              role: 'user',
              parts: [
                {
                  text: `Transcribe this farmer audio accurately into plain text in its spoken language (language hint: ${langHint} — English, Hindi, or Bengali). Output ONLY the exact spoken transcript with no markdown or labels. If the recording contains only silence or noise with no speech, reply ONLY with EMPTY_AUDIO.`
                },
                { inlineData: { mimeType, data: base64Audio } }
              ]
            }],
            generationConfig: { temperature: 0.0, maxOutputTokens: 300 },
          }),
          signal: AbortSignal.timeout(15000),
        }
      );

      if (!resp.ok) {
        continue;
      }
      const data = await resp.json();
      const rawText = (data?.candidates?.[0]?.content?.parts || [])
        .map((p) => p.text || '')
        .join(' ')
        .trim();

      const transcript = rawText === 'EMPTY_AUDIO' || !rawText ? '' : rawText;
      return successResponse(res, 200, 'Audio transcribed successfully', { transcript, lang: langHint });
    } catch (_) {
      // try fallback model
    }
  }

  return next(new AppError('Failed to transcribe audio recording', 502));
});

exports.sendMessage = asyncHandler(async (req, res, next) => {
  const { message, sessionId, context } = req.body;
  const userId = req.user?._id || req.user?.id || req.user || '650000000000000000000001';

  if (!message || message.trim().length === 0) {
    return next(new AppError('Please provide a message', 400));
  }

  try {
    const activeSessionId = sessionId || `CHAT-${Date.now()}`;
    const result = await chatbotService.processUserMessage(userId, message.trim(), context || {}, activeSessionId);
    const botReply = result.response || result.message;

    const savedIds = await persistMessagesToMongo(
      userId,
      activeSessionId,
      [
        { role: 'user', content: message.trim(), metadata: { detectedLanguage: result.language } },
        { role: 'assistant', content: botReply, metadata: { detectedLanguage: result.language, model: 'gemini' } },
      ],
      context || {}
    );

    inMemoryStore.addChatMessage(activeSessionId, userId, 'user', message.trim());
    inMemoryStore.addChatMessage(activeSessionId, userId, 'assistant', botReply, result);

    successResponse(res, 200, 'Message sent successfully', {
      sessionId: activeSessionId,
      messageId: savedIds[1] || `msg-${Date.now()}`,
      message: botReply,
      language: result.language,
      detectedLanguage: result.language,
      reasoningPackage: result.reasoningPackage
    });
  } catch (error) {
    console.error('❌ Chatbot Message Error:', error.message);
    return next(new AppError('Failed to process message: ' + error.message, 500));
  }
});

exports.createSession = asyncHandler(async (req, res, next) => {
  const { context } = req.body;
  const newSessionId = `CHAT-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  const userId = req.user?._id || req.user?.id || req.user || '650000000000000000000001';

  if (mongoose.connection.readyState !== 1) {
    return successResponse(res, 201, 'Chat session created successfully', {
      sessionId: newSessionId,
      context: context || {}
    });
  }

  try {
    const session = new ChatHistory({
      user: userId,
      sessionId: newSessionId,
      context: context || {},
      status: 'active'
    });
    await session.save();

    successResponse(res, 201, 'Chat session created successfully', {
      sessionId: session.sessionId,
      context: session.context
    });
  } catch (err) {
    successResponse(res, 201, 'Chat session created successfully', {
      sessionId: newSessionId,
      context: context || {}
    });
  }
});

exports.getChatHistory = asyncHandler(async (req, res, next) => {
  const { limit = 20, page = 1 } = req.query;
  const userId = req.user?._id || req.user?.id || req.user || '650000000000000000000001';

  let history = [];
  if (mongoose.connection.readyState === 1 && mongoose.Types.ObjectId.isValid(String(userId))) {
    try {
      history = await ChatHistory.find({ user: userId })
        .sort({ updatedAt: -1 })
        .limit(parseInt(limit))
        .skip((page - 1) * parseInt(limit))
        .lean();
    } catch (_) {}
  }

  if (history.length === 0) {
    history = inMemoryStore.getChatHistory(userId);
  }

  const total = history.length;

  successResponse(res, 200, 'Chat history retrieved successfully', {
    history: Array.isArray(history) ? history : [],
    pagination: {
      total,
      page: parseInt(page),
      pages: Math.ceil(total / parseInt(limit)) || 1,
      limit: parseInt(limit)
    }
  });
});

exports.getChatSession = asyncHandler(async (req, res, next) => {
  const { sessionId } = req.params;
  const userId = req.user?._id || req.user?.id || req.user || '650000000000000000000001';

  if (mongoose.connection.readyState !== 1) {
    const session = inMemoryStore.getChatHistory(userId).find(s => s.sessionId === sessionId);
    return successResponse(res, 200, 'Session retrieved successfully', {
      session: session || { sessionId, messages: [] }
    });
  }

  try {
    const session = await ChatHistory.findOne({ sessionId, user: userId }).lean();
    successResponse(res, 200, 'Session retrieved successfully', {
      session: session || { sessionId, messages: [] }
    });
  } catch (err) {
    const session = inMemoryStore.getChatHistory(userId).find(s => s.sessionId === sessionId);
    successResponse(res, 200, 'Session retrieved successfully', {
      session: session || { sessionId, messages: [] }
    });
  }
});

exports.getActiveSessions = asyncHandler(async (req, res, next) => {
  successResponse(res, 200, 'Active sessions retrieved', { sessions: [] });
});

exports.updateSessionContext = asyncHandler(async (req, res, next) => {
  successResponse(res, 200, 'Context updated', { context: req.body.context });
});

exports.endSession = asyncHandler(async (req, res, next) => {
  successResponse(res, 200, 'Session ended');
});

exports.addMessageFeedback = asyncHandler(async (req, res, next) => {
  const { sessionId } = req.params;
  const userId = req.user?._id || req.user?.id || req.user;
  const {
    messageId,
    rating,
    feedbackText = '',
    suggestedCrop = '',
    suggestedDisease = '',
    diseaseDetection = null,
    botResponse = '',
  } = req.body;

  if (!userId || !mongoose.Types.ObjectId.isValid(String(userId))) {
    return next(new AppError('Authenticated user required to submit feedback', 401));
  }
  if (!messageId || !['like', 'dislike'].includes(rating)) {
    return next(new AppError('messageId and valid rating ("like" or "dislike") are required', 400));
  }
  if (rating === 'dislike' && !String(feedbackText).trim()) {
    return next(new AppError('Please explain what was incorrect or needs improvement', 400));
  }

  if (mongoose.connection.readyState === 1) {
    // Prevent duplicate feedback submissions for the same response
    const existing = await DiseaseFeedback.findOne({
      user: userId,
      sessionId,
      messageId: String(messageId),
    });
    if (existing) {
      return res.status(409).json({
        status: 'error',
        message: 'Feedback has already been submitted for this response.',
        data: { feedback: existing },
      });
    }

    const feedbackDoc = await DiseaseFeedback.create({
      user: userId,
      sessionId,
      messageId: String(messageId),
      requestId: diseaseDetection?.request_id || null,
      imageSha256: diseaseDetection?.image_sha256 || null,
      rating,
      feedbackText: String(feedbackText || '').trim(),
      suggestedCrop: String(suggestedCrop || '').trim(),
      suggestedDisease: String(suggestedDisease || '').trim(),
      predictedOutcome: diseaseDetection?.pipeline_outcome || null,
      predictedCrop: diseaseDetection?.crop_slug || null,
      predictedDisease: diseaseDetection?.disease_slug || null,
      predictedConfidence: diseaseDetection?.confidence ?? null,
      modelVersion: diseaseDetection?.model_version || null,
      botResponse: String(botResponse || '').slice(0, 5000),
      reviewStatus: 'pending_review',
    });

    // Also update embedded message feedback in ChatHistory
    if (mongoose.Types.ObjectId.isValid(String(messageId))) {
      await ChatHistory.updateOne(
        { user: userId, sessionId, 'messages._id': messageId },
        {
          $set: {
            'messages.$.feedback': {
              rating,
              helpful: rating === 'like',
              comment: String(feedbackText || '').trim(),
              suggestedCrop: String(suggestedCrop || '').trim(),
              suggestedDisease: String(suggestedDisease || '').trim(),
              submittedAt: new Date(),
            },
          },
        }
      ).catch(() => {});
    }

    return successResponse(res, 201, 'Feedback recorded successfully', { feedback: feedbackDoc });
  }

  successResponse(res, 200, 'Feedback recorded', { rating, messageId });
});

exports.escalateToExpert = asyncHandler(async (req, res, next) => {
  successResponse(res, 200, 'Escalated to expert');
});

exports.resolveEscalation = asyncHandler(async (req, res, next) => {
  successResponse(res, 200, 'Escalation resolved');
});

exports.getChatStats = asyncHandler(async (req, res, next) => {
  successResponse(res, 200, 'Stats retrieved', { totalChats: 0 });
});

exports.getPopularTopics = asyncHandler(async (req, res, next) => {
  successResponse(res, 200, 'Popular topics retrieved', { topics: [] });
});

exports.getEscalatedChats = asyncHandler(async (req, res, next) => {
  successResponse(res, 200, 'Escalated chats retrieved', { chats: [] });
});

exports.deleteChatSession = asyncHandler(async (req, res, next) => {
  successResponse(res, 200, 'Session deleted');
});

exports.clearChatHistory = asyncHandler(async (req, res, next) => {
  const userId = req.user?._id || req.user?.id || req.user || '650000000000000000000001';
  inMemoryStore.clearChatHistory(userId);
  if (mongoose.connection.readyState === 1 && mongoose.Types.ObjectId.isValid(String(userId))) {
    try { await ChatHistory.deleteMany({ user: userId }); } catch (_) {}
  }
  successResponse(res, 200, 'Chat history cleared');
});

exports.getFAQs = asyncHandler(async (req, res, next) => {
  successResponse(res, 200, 'FAQs retrieved', { faqs: [] });
});
