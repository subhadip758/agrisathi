const mongoose = require('mongoose');
const ChatHistory = require('../models/ChatHistory');
const farmContextOrchestrator = require('./farmContextOrchestrator');
const contextRelevanceSelector = require('./contextRelevanceSelector');
const agriculturalReasoningEngine = require('./agriculturalReasoningEngine');
const languageService = require('./languageService');
const chatbotTools = require('./chatbotTools');
const toolDeclarations = require('./toolDeclarations');

const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'];
const ML_BASE_URL = (process.env.ML_SERVICE_URL || 'http://localhost:8000').replace(/\/$/, '');

class ChatbotService {
  detectLanguage(message, contextLang = null) {
    return languageService.detectLanguage(message, contextLang);
  }

  stripEmojis(text) {
    if (!text) return '';
    return text.replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F1E0}-\u{1F1FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F900}-\u{1F9FF}\u{1F6D0}-\u{1F6FF}\u{200D}\u{FE0F}]/gu, '').trim();
  }

  async _fetchPlantGuardContext(userMessage, lang, cropSlugHint = null) {
    const lower = (userMessage || '').toLowerCase();
    const cropKeywords = {
      tomato: ['tomato', 'টমেটো', 'टमाटर'],
      potato: ['potato', 'আলু', 'आलू'],
      rice: ['rice', 'paddy', 'ধান', 'धान', 'चावल'],
      chilli_pepper: ['chilli', 'chili', 'pepper', 'লঙ্কা', 'मिर्च'],
      brinjal: ['brinjal', 'eggplant', 'বেগুন', 'बैंगन'],
      mango: ['mango', 'আম', 'आम'],
      maize: ['maize', 'corn', 'ভুট্টা', 'मक्का'],
      apple: ['apple', 'আপেল', 'सेब'],
      grape: ['grape', 'আঙুর', 'अंगूर'],
    };
    const matched =
      cropSlugHint && cropKeywords[cropSlugHint]
        ? cropSlugHint
        : Object.keys(cropKeywords).find((slug) => cropKeywords[slug].some((kw) => lower.includes(kw)));
    if (!matched) return '';

    try {
      const r = await fetch(`${ML_BASE_URL}/api/v1/kb/diseases/${matched}?lang=${lang}`, {
        signal: AbortSignal.timeout(3000),
      });
      if (!r.ok) return '';
      const data = await r.json();
      const lines = (data.diseases || []).slice(0, 6).map((d) => {
        const sheet = d.instruction_sheet;
        if (!sheet) return '';
        const chems = (sheet.B_treatment?.chemical_options || [])
          .map((c) => `${c.registered_formulation} (${c.active_ingredient}): ${c.dosage_value} in ${c.water_volume}, PHI: ${c.pre_harvest_interval}`)
          .join('; ');
        const orgs = (sheet.B_treatment?.organic_options || [])
          .map((o) => `${o.product_or_practice}${o.dosage ? ` (${o.dosage})` : ''}`)
          .join('; ');
        const bios = (sheet.B_treatment?.biological_options || [])
          .map((b) => `${b.bioagent_name}${b.dosage ? ` (${b.dosage})` : ''}`)
          .join('; ');
        return `- ${sheet.A_diagnosis?.disease_identified} (${sheet.A_diagnosis?.disease_scientific_name}): Organic=[${orgs || 'None'}]; Biological=[${bios || 'None'}]; Verified CIB&RC Chemical=[${chems || 'Verified chemical recommendation unavailable.'}]`;
      }).filter(Boolean);
      return lines.length > 0 ? `\nVERIFIED PLANTGUARD KB (${matched.toUpperCase()}):\n${lines.join('\n')}` : '';
    } catch (_) {
      return '';
    }
  }

  _buildConnectedPageSummary(ctx) {
    const lines = [];
    if (ctx.profile?.hasData) {
      const p = ctx.profile;
      const parts = [
        p.name ? `Name=${p.name}` : null,
        p.address ? `Location=${p.address}` : null,
        p.landSize ? `Land=${p.landSize}` : null,
        p.cropTypes ? `Crops=${Array.isArray(p.cropTypes) ? p.cropTypes.join(', ') : p.cropTypes}` : null,
        p.soilType ? `SoilType=${p.soilType}` : null,
        p.irrigationType ? `Irrigation=${p.irrigationType}` : null,
      ].filter(Boolean);
      if (parts.length) lines.push(`[Profile Page]: ${parts.join(' | ')}`);
    }
    if (ctx.weather?.hasData) {
      const w = ctx.weather;
      const wParts = [
        w.locationName ? `Location=${w.locationName}` : null,
        w.temperature?.value != null ? `Temp=${w.temperature.value}°C` : null,
        w.humidity?.value != null ? `Humidity=${w.humidity.value}%` : null,
        w.rainfallCurrent?.value != null ? `CurrentRain=${w.rainfallCurrent.value}mm` : null,
        w.rainfallForecast?.value != null ? `7DayRain=${w.rainfallForecast.value}mm` : null,
        w.condition ? `Condition=${w.condition}` : null,
      ].filter(Boolean);
      if (wParts.length) lines.push(`[Weather Page / Live Weather]: ${wParts.join(' | ')}`);
    }
    if (ctx.soil?.hasData) {
      const s = ctx.soil;
      const sParts = [
        s.pH?.value != null ? `pH=${s.pH.value}` : null,
        s.nitrogen?.value != null ? `N=${s.nitrogen.value}` : null,
        s.phosphorus?.value != null ? `P=${s.phosphorus.value}` : null,
        s.potassium?.value != null ? `K=${s.potassium.value}` : null,
        s.texture ? `Texture=${s.texture}` : null,
        s.soilMoisture?.value != null ? `Moisture=${s.soilMoisture.value}%` : null,
        s.healthClass ? `Health=${s.healthClass}` : null,
      ].filter(Boolean);
      if (sParts.length) lines.push(`[Soil Analysis Page]: ${sParts.join(' | ')}`);
    }
    if (ctx.water?.hasData) {
      const wt = ctx.water;
      const wtParts = [
        wt.sourceType?.value ? `Source=${wt.sourceType.value}` : null,
        wt.totalSources ? `SourcesCount=${wt.totalSources}` : null,
        wt.pH?.value != null ? `Water_pH=${wt.pH.value}` : null,
        wt.tds?.value != null ? `TDS=${wt.tds.value}ppm` : null,
        wt.salinityRisk ? `SalinityRisk=${wt.salinityRisk}` : null,
      ].filter(Boolean);
      if (wtParts.length) lines.push(`[Water Analytics Page]: ${wtParts.join(' | ')}`);
    }
    if (ctx.irrigation?.hasData) {
      const ir = ctx.irrigation;
      const irParts = [
        ir.cropType ? `Crop=${ir.cropType}` : null,
        ir.method ? `Method=${ir.method}` : null,
        ir.decision ? `Decision=${ir.decision}` : null,
        ir.waterAmount ? `Water=${ir.waterAmount}` : null,
        ir.statusText ? `Status=${ir.statusText}` : null,
      ].filter(Boolean);
      if (irParts.length) lines.push(`[Irrigation Page]: ${irParts.join(' | ')}`);
    }
    if (ctx.yield?.hasData) {
      const y = ctx.yield;
      lines.push(`[Yield Page]: Crop=${y.cropType || 'Unspecified'} | PredictedYield=${y.predictedYield?.value} ${y.predictedYield?.unit || ''}`);
    }
    if (ctx.plantDoctor?.hasData) {
      const pd = ctx.plantDoctor;
      lines.push(`[Plant Doctor Latest Scan]: Crop=${pd.crop || pd.cropSlug} | Outcome=${pd.outcome} | Disease=${pd.disease || 'None'} | Confidence=${pd.confidence ?? 'N/A'}`);
    }
    return lines.join('\n');
  }

  _extractDefaultsFromContext(fullFarmerContext, queryContext) {
    const locStr = fullFarmerContext.weather?.locationName || fullFarmerContext.profile?.address || 'Barasat';
    const city = String(locStr).split(',')[0].trim() || 'Barasat';
    const district = String(locStr).split(',')[1]?.trim() || city;
    const lat = fullFarmerContext.weather?.coordinates?.lat || queryContext?.latitude || 22.73;
    const lon = fullFarmerContext.weather?.coordinates?.lon || queryContext?.longitude || 88.50;

    let defaultCrop = 'Rice';
    const pCrops = fullFarmerContext.profile?.cropTypes;
    if (Array.isArray(pCrops) && pCrops.length > 0) defaultCrop = pCrops[0];
    else if (typeof pCrops === 'string' && pCrops.trim()) defaultCrop = pCrops.split(',')[0].trim();

    const soilPh = fullFarmerContext.soil?.pH?.value || 6.5;
    const soilType = fullFarmerContext.soil?.texture || fullFarmerContext.profile?.soilType || 'Loamy';
    const landAcres = parseFloat(fullFarmerContext.profile?.landSize) || 2.0;

    return { city, district, lat, lon, defaultCrop, soilPh, soilType, landAcres };
  }

  async _executeToolCall(fnName, args = {}, userId = null, queryContext = {}, fullFarmerContext = {}, lang = 'en') {
    try {
      const fn = chatbotTools[fnName];
      if (typeof fn !== 'function') {
        return { success: false, message: `Unknown tool: ${fnName}` };
      }
      const d = this._extractDefaultsFromContext(fullFarmerContext, queryContext);

      switch (fnName) {
        case 'getCurrentLocation':
          return await fn(args.queryText || d.city, userId, queryContext);
        case 'getFarmerProfile':
          return await fn(userId, queryContext);
        case 'getWeather':
          return await fn(args.locationName || d.city, d.lat, d.lon);
        case 'getWeatherForecast':
          return await fn(args.locationName || d.city, d.lat, d.lon, args.days || 7);
        case 'getSoilAnalysis':
          return await fn(userId, queryContext);
        case 'getSoilMoisture':
          return await fn(userId, d.lat, d.lon);
        case 'getIrrigationStatus':
          return await fn(userId, args.cropType || d.defaultCrop);
        case 'getCropInformation':
          return await fn(args.cropType || d.defaultCrop);
        case 'getCropRecommendation':
          return await fn(userId, d.soilPh, d.soilType, args.district || d.district);
        case 'getYieldPrediction':
          return await fn(userId, args.cropType || d.defaultCrop, d.landAcres);
        case 'getMarketListings':
        case 'getFreshMarketListings':
        case 'getColdStorageListings':
          return await fn(args.district || d.district, args.cropType || null);
        case 'getGovernmentSchemes':
          return await fn(args.category || null, args.cropType || null);
        case 'checkSchemeEligibility':
          return await fn(userId, args.schemeTitle || null);
        case 'getCommunityInformation':
          return await fn(args.query || args.queryText || '', args.district || d.district);
        case 'getNotifications':
          return await fn(userId);
        case 'webSearch':
          return await fn(args.query || args.queryText || '');
        case 'getLiveAgriNews':
          return await fn(args.lang || lang);
        case 'getPlantDiseaseHistory':
          return await fn(userId, queryContext?.farmerContext || {});
        default:
          return await fn(userId, args);
      }
    } catch (err) {
      return { success: false, error: err.message };
    }
  }

  async _callGeminiWithTools(contents, apiKey, userId, queryContext, fullFarmerContext, lang) {
    const cleanTools = [{ functionDeclarations: toolDeclarations }];
    for (const modelName of GEMINI_MODELS) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;
      let convo = [...contents];
      for (let hop = 0; hop < 4; hop++) {
        try {
          const resp = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: convo,
              tools: cleanTools,
              generationConfig: { temperature: 0.2, maxOutputTokens: 1024 },
            }),
            signal: AbortSignal.timeout(15000),
          });
          if (!resp.ok) {
            const errTxt = await resp.text();
            console.warn(`⚠️ Gemini ${modelName} HTTP ${resp.status}:`, errTxt.slice(0, 180));
            break;
          }
          const data = await resp.json();
          const candidate = data?.candidates?.[0];
          const parts = candidate?.content?.parts || [];
          const fnCallParts = parts.filter((p) => p.functionCall);
          if (fnCallParts.length > 0) {
            const toolResponses = [];
            for (const fcPart of fnCallParts) {
              const { name, args } = fcPart.functionCall;
              const toolResult = await this._executeToolCall(
                name, args || {}, userId, queryContext, fullFarmerContext, lang
              );
              toolResponses.push({ functionResponse: { name, response: { result: toolResult } } });
            }
            convo.push({ role: 'model', parts: fnCallParts });
            convo.push({ role: 'user', parts: toolResponses });
            continue;
          }
          const textOut = parts.map((p) => p.text || '').join('\n').trim();
          if (textOut) return textOut;
          break;
        } catch (err) {
          console.warn(`⚠️ Gemini ${modelName} call error:`, err.message);
          break;
        }
      }
    }
    return null;
  }

  _buildDeterministicFallback(lang, connectedSummary, kbText) {
    const info = [connectedSummary, kbText].filter(Boolean).join('\n');
    if (info) return info;
    if (lang === 'bn') return 'লাইভ কৃষি বিশ্লেষণ পরিষেবা সাময়িকভাবে অনুপলব্ধ। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।';
    if (lang === 'hi') return 'लाइव कृषि विश्लेषण सेवा अस्थायी रूप से अनुपलब्ध है। कृपया थोड़ी देर बाद पुनः प्रयास करें।';
    return 'Live agricultural advisory service is temporarily unavailable. Please try again shortly.';
  }

  async processUserMessage(userId, userMessage, queryContext = {}, sessionId = null) {
    const langObj = languageService.detectLanguage(userMessage, queryContext.language);
    const langInstruction = languageService.getSystemPromptLanguageInstruction(langObj);
    const activeSessionId = sessionId || `CHAT-${Date.now()}`;

    const fullFarmerContext = await farmContextOrchestrator.getFarmerContext(userId, queryContext);
    const selectedContext = contextRelevanceSelector.selectRelevantContext(fullFarmerContext, 'general', userMessage);
    const reasoningPackage = agriculturalReasoningEngine.buildReasoningPackage(userMessage, fullFarmerContext, selectedContext, langObj);
    const cropSlugHint = fullFarmerContext.plantDoctor?.cropSlug || null;
    const kbText = await this._fetchPlantGuardContext(userMessage, langObj.language, cropSlugHint);
    const connectedPagesSummary = this._buildConnectedPageSummary(fullFarmerContext);

    let conversationHistory = [];
    if (userId && mongoose.connection.readyState === 1) {
      try {
        const sessionDoc = await ChatHistory.findOne({ user: userId, sessionId: activeSessionId }).lean();
        const msgs = sessionDoc?.messages || [];
        conversationHistory = msgs.slice(-6).map((m) => ({
          role: m.role === 'user' ? 'user' : 'model',
          parts: [{ text: m.content }],
        }));
      } catch (_) {}
    }

    const nowDateStr = new Date().toLocaleDateString('en-IN', {
      day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata'
    });

    const systemContextPrompt = `You are AgriSathi AI, an authentic Indian agricultural scientist and advisor. Current date: ${nowDateStr}.
${langInstruction}

CONNECTED FARMER PAGES LIVE DATA:
${connectedPagesSummary || 'No local page snapshots saved yet.'}
${kbText}

STRICT RESPONSE RULES:
1. Give REAL, AUTHENTIC, TO-THE-POINT agricultural answers covering crops, sowing by current weather/season, PlantGuard diseases, fertilizers, pesticides/insecticides/fungicides, water/irrigation, yield, market rates, live agriculture news, and government schemes.
2. Answer ONLY what the user asked — NO greetings, NO filler intro, NO unsolicited extra sections, and NEVER ask follow-up questions at the end.
3. Example: If the farmer asks "What should I plant in the current weather?", reply ONLY with the exact suitable crop/plant names and crisp climate/soil fit based on their live Weather, Soil, and Profile data above — nothing else and no questions back.
4. Use connected page data above and call tools (getWeather, getWeatherForecast, getSoilAnalysis, getCropRecommendation, getLiveAgriNews, getGovernmentSchemes, getMarketListings, getPlantDiseaseHistory, webSearch) whenever real-time data is needed to answer accurately.
5. Never fabricate pesticide dosages, waiting periods (PHI), or lab readings; cite verified PlantGuard KB numbers when provided above, or state clearly if a chemical dosage is unverified.`;

    const contents = [
      ...conversationHistory,
      { role: 'user', parts: [{ text: `${systemContextPrompt}\n\nFarmer Question: ${userMessage}` }] },
    ];

    const apiKey = process.env.GEMINI_API_KEY;
    let responseText = apiKey
      ? await this._callGeminiWithTools(contents, apiKey, userId, queryContext, fullFarmerContext, langObj.language)
      : null;

    if (!responseText) {
      responseText = this._buildDeterministicFallback(langObj.language, connectedPagesSummary, kbText);
    } else {
      responseText = this.stripEmojis(responseText);
    }

    if (userId && mongoose.connection.readyState === 1) {
      try {
        await ChatHistory.findOneAndUpdate(
          { user: userId, sessionId: activeSessionId },
          {
            $setOnInsert: { user: userId, sessionId: activeSessionId, status: 'active' },
            $push: {
              messages: {
                $each: [
                  { role: 'user', content: userMessage, timestamp: new Date() },
                  { role: 'assistant', content: responseText, timestamp: new Date(), metadata: { detectedLanguage: langObj.language } },
                ],
              },
            },
          },
          { upsert: true, new: true }
        );
      } catch (_) {}
    }

    return {
      success: true,
      response: responseText,
      language: langObj.language,
      sessionId: activeSessionId,
      reasoningPackage,
    };
  }
}

module.exports = new ChatbotService();
