const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const SoilAnalysis = require('../models/SoilAnalysis');
const WaterSource = require('../models/WaterSource');
const IrrigationSchedule = require('../models/IrrigationSchedule');
const YieldPrediction = require('../models/YieldPrediction');
const weatherService = require('./weatherService');
const jsonFileStore = require('../utils/jsonFileStore');

function parseCityFromProfile(profile) {
  if (!profile) return null;
  const loc = profile.farmLocation || profile.address || '';
  const first = String(loc).split(',')[0].trim();
  return first || null;
}

/**
 * Central Farm Context Orchestrator for AgriSathi V3
 * Merges live frontend page context (Profile, Weather, Soil, Water, Irrigation, Yield, Plant Doctor)
 * with MongoDB, local JSON stores, and live Weather APIs.
 */
class FarmContextOrchestrator {
  async getFarmerContext(userId, queryOptions = {}) {
    const isDbConnected = mongoose.connection.readyState === 1;
    const farmerIdStr = userId ? String(userId) : null;
    const clientCtx = queryOptions.farmerContext || {};
    const profileCtx = clientCtx.profile || null;

    const context = {
      farmer: {
        id: farmerIdStr,
        isAuthenticated: Boolean(userId),
      },
      profile: profileCtx
        ? {
            hasData: true,
            name: profileCtx.name,
            address: profileCtx.address || profileCtx.farmLocation,
            farmName: profileCtx.farmName,
            landSize: profileCtx.landSize ? `${profileCtx.landSize} ${profileCtx.landUnit || 'acres'}` : null,
            cropTypes: profileCtx.cropTypes,
            soilType: profileCtx.soilType,
            irrigationType: profileCtx.irrigationType,
          }
        : { hasData: false },
      soil: { hasData: false, status: 'unavailable', missingData: ['pH', 'nitrogen', 'phosphorus', 'potassium', 'moisture'] },
      water: { hasData: false, status: 'unavailable', missingData: ['sourceType', 'pH', 'tds', 'salinity'] },
      irrigation: { hasData: false, status: 'unavailable', missingData: ['method', 'lastIrrigation', 'schedule'] },
      weather: { hasData: false, status: 'unavailable', missingData: ['temperature', 'humidity', 'rainfall'] },
      yield: { hasData: false, status: 'unavailable', missingData: ['predictedYield'] },
      plantDoctor: { hasData: false, status: 'unavailable' },
    };

    // 1. LIVE WEATHER CONTEXT (prefer live Weather page snapshot -> Profile city -> coords -> default)
    const weatherClient = clientCtx.weather;
    try {
      const lat = weatherClient?.coordinates?.lat || queryOptions.latitude || queryOptions.lat || 22.73;
      const lon = weatherClient?.coordinates?.lon || queryOptions.longitude || queryOptions.lon || 88.50;
      const cityHint = parseCityFromProfile(profileCtx) || (weatherClient?.location ? String(weatherClient.location).split(',')[0].trim() : null);

      if (weatherClient?.current && (weatherClient.current.temperature != null || weatherClient.current.humidity != null)) {
        const cur = weatherClient.current;
        const rainSum = Array.isArray(weatherClient.forecast)
          ? weatherClient.forecast.reduce((acc, d) => acc + Number(d.rainfallMm || d.precipitation || 0), 0)
          : 0;
        context.weather = {
          hasData: true,
          status: 'available',
          locationName: weatherClient.location || cityHint || 'Barasat',
          coordinates: weatherClient.coordinates || { lat, lon },
          temperature: { value: cur.temperature ?? cur.temp, unit: '°C', source: 'weather_page_live', type: 'OBSERVED', timestamp: new Date() },
          humidity: { value: cur.humidity ?? null, unit: '%', source: 'weather_page_live', type: 'OBSERVED', timestamp: new Date() },
          rainfallCurrent: { value: cur.rainfall ?? cur.precipitation ?? 0, unit: 'mm', source: 'weather_page_live', type: 'OBSERVED' },
          rainfallForecast: { value: Number(rainSum.toFixed(1)), unit: 'mm', source: 'weather_page_live', type: 'CALCULATED', timestamp: new Date() },
          condition: cur.weather || cur.condition || null,
          windSpeed: cur.windSpeed ?? null,
          forecastSummary: (weatherClient.forecast || []).slice(0, 5),
        };
      } else {
        let weatherData = null;
        if (cityHint && typeof weatherService.getCurrentWeatherByCity === 'function') {
          try {
            const byCity = await weatherService.getCurrentWeatherByCity(cityHint);
            weatherData = byCity?.data || null;
          } catch (_) {}
        }
        if (weatherData?.current) {
          const cur = weatherData.current;
          const ins = weatherData.agriculturalInsights || {};
          context.weather = {
            hasData: true,
            status: 'available',
            locationName: weatherData.location?.formattedName || cityHint,
            coordinates: weatherData.location?.coordinates || { lat, lon },
            temperature: { value: cur.temperature ?? ins.tempAvg7Day ?? null, unit: '°C', source: 'live_open_meteo', type: 'OBSERVED', timestamp: new Date() },
            humidity: { value: cur.humidity ?? ins.humidityAvg7Day ?? null, unit: '%', source: 'live_open_meteo', type: 'OBSERVED', timestamp: new Date() },
            rainfallCurrent: { value: cur.rainfall ?? 0, unit: 'mm', source: 'live_open_meteo', type: 'OBSERVED' },
            rainfallForecast: { value: ins.forecast7DayRain || 0, unit: 'mm', source: 'live_open_meteo', type: 'CALCULATED', timestamp: new Date() },
            condition: cur.weather || null,
            windSpeed: cur.windSpeed ?? null,
            forecastSummary: (weatherData.forecast || []).slice(0, 5),
          };
        } else {
          const weatherAnalysis = await weatherService.getWeatherAnalysis(lat, lon, queryOptions.cropType || 'Wheat');
          if (weatherAnalysis?.insights) {
            context.weather = {
              hasData: true,
              status: 'available',
              locationName: cityHint || 'Local Farm',
              coordinates: { lat, lon },
              temperature: { value: weatherAnalysis.insights.tempAvg7Day || null, unit: '°C', source: 'weather_api', type: 'OBSERVED', timestamp: new Date() },
              humidity: { value: weatherAnalysis.insights.humidityAvg7Day || null, unit: '%', source: 'weather_api', type: 'OBSERVED', timestamp: new Date() },
              rainfallForecast: { value: weatherAnalysis.insights.forecast7DayRain || 0, unit: 'mm', source: 'weather_api', type: 'CALCULATED', timestamp: new Date() },
            };
          }
        }
      }
    } catch (_) {}

    // 2. SOIL CONTEXT (live Soil page snapshot -> MongoDB -> jsonFileStore)
    try {
      const soilClient = clientCtx.soil;
      let soilDoc = null;
      if (isDbConnected && userId) {
        soilDoc = await SoilAnalysis.findOne({ userId }).sort({ createdAt: -1 }).lean();
      }
      if (!soilDoc && farmerIdStr) {
        soilDoc = jsonFileStore.getLatestSoil(farmerIdStr);
      }

      if (soilClient && (soilClient.ph || soilClient.nitrogen || soilClient.soilType)) {
        context.soil = {
          hasData: true,
          status: 'available',
          pH: soilClient.ph ? { value: parseFloat(soilClient.ph), unit: 'pH', source: 'soil_page', type: 'OBSERVED' } : null,
          nitrogen: soilClient.nitrogen != null ? { value: soilClient.nitrogen, unit: 'score_or_kg_ha', source: 'soil_page', type: 'OBSERVED' } : null,
          phosphorus: soilClient.phosphorus != null ? { value: soilClient.phosphorus, unit: 'score_or_kg_ha', source: 'soil_page', type: 'OBSERVED' } : null,
          potassium: soilClient.potassium != null ? { value: soilClient.potassium, unit: 'score_or_kg_ha', source: 'soil_page', type: 'OBSERVED' } : null,
          texture: soilClient.soilType || profileCtx?.soilType || null,
          healthClass: soilDoc?.healthClass || soilDoc?.results?.healthClass || 'RECORDED',
        };
      } else if (soilDoc) {
        const phVal = soilDoc.soilProperties?.ph?.value || soilDoc.results?.phValue || null;
        const moistVal = soilDoc.soilProperties?.moisture?.value || null;
        const nVal = soilDoc.nutrientLevels?.nitrogen?.level || null;
        const pVal = soilDoc.nutrientLevels?.phosphorus?.level || null;
        const kVal = soilDoc.nutrientLevels?.potassium?.level || null;
        context.soil = {
          hasData: true,
          status: 'available',
          pH: phVal ? { value: parseFloat(phVal), unit: 'pH', source: 'soil_analysis_record', type: 'OBSERVED' } : null,
          soilMoisture: moistVal ? { value: parseFloat(moistVal), unit: '%', source: 'soil_sensor_record', type: 'OBSERVED' } : null,
          nitrogen: nVal ? { value: nVal, unit: 'level', source: 'soil_test', type: 'OBSERVED' } : null,
          phosphorus: pVal ? { value: pVal, unit: 'level', source: 'soil_test', type: 'OBSERVED' } : null,
          potassium: kVal ? { value: kVal, unit: 'level', source: 'soil_test', type: 'OBSERVED' } : null,
          texture: soilDoc.soilProperties?.texture || soilDoc.results?.texture || null,
          healthClass: soilDoc.healthClass || soilDoc.results?.healthClass || 'OPTIMAL',
        };
      }
    } catch (_) {}

    // 3. WATER CONTEXT (live Water page -> MongoDB -> jsonFileStore)
    try {
      const waterClient = clientCtx.water;
      if (waterClient && Array.isArray(waterClient.sources) && waterClient.sources.length > 0) {
        const s0 = waterClient.sources[0];
        context.water = {
          hasData: true,
          status: 'available',
          sourceType: { value: s0.sourceType || s0.name || 'well', source: 'water_page', type: 'OBSERVED' },
          totalSources: waterClient.sources.length,
          stats: waterClient.stats || {},
          recommendation: waterClient.recommendation || {},
        };
      } else {
        let waterDoc = null;
        if (isDbConnected && userId) {
          waterDoc = await WaterSource.findOne({ userId }).sort({ createdAt: -1 }).lean();
        }
        if (!waterDoc && farmerIdStr) {
          waterDoc = jsonFileStore.getLatestWater(farmerIdStr);
        }
        if (waterDoc) {
          context.water = {
            hasData: true,
            status: 'available',
            sourceType: { value: waterDoc.sourceType || 'groundwater', source: 'water_source_record', type: 'OBSERVED' },
            pH: waterDoc.pH ? { value: parseFloat(waterDoc.pH), unit: 'pH', source: 'water_test', type: 'OBSERVED' } : null,
            tds: waterDoc.tds ? { value: parseFloat(waterDoc.tds), unit: 'ppm', source: 'water_test', type: 'OBSERVED' } : null,
            salinityRisk: waterDoc.salinityRisk || 'low',
          };
        }
      }
    } catch (_) {}

    // 4. IRRIGATION CONTEXT (live Irrigation page -> MongoDB -> jsonFileStore)
    try {
      const irrClient = clientCtx.irrigation;
      if (irrClient && (irrClient.cropType || irrClient.method || irrClient.decision || irrClient.mlPrediction || irrClient.waterAmount)) {
        context.irrigation = {
          hasData: true,
          status: 'available',
          cropType: irrClient.cropType || null,
          method: irrClient.method || profileCtx?.irrigationType || 'drip',
          decision: irrClient.decision || irrClient.urgency || null,
          waterAmount: irrClient.waterAmount || irrClient.recommendedWater || null,
          statusText: irrClient.status || 'Active',
        };
      } else {
        let irrDoc = null;
        if (isDbConnected && userId) {
          irrDoc = await IrrigationSchedule.findOne({ userId }).sort({ createdAt: -1 }).lean();
        }
        if (!irrDoc && farmerIdStr) {
          irrDoc = jsonFileStore.getLatestIrrigation(farmerIdStr);
        }
        if (irrDoc) {
          context.irrigation = {
            hasData: true,
            status: 'available',
            method: irrDoc.method || 'drip',
            lastIrrigation: irrDoc.lastIrrigationDate ? { value: irrDoc.lastIrrigationDate, source: 'irrigation_log', type: 'OBSERVED' } : null,
            statusText: irrDoc.status || 'Active',
          };
        }
      }
    } catch (_) {}

    // 5. YIELD CONTEXT (live Yield page -> MongoDB)
    try {
      const yieldClient = clientCtx.yield?.predictionResult;
      if (yieldClient && (yieldClient.predictedYield || yieldClient.prediction)) {
        const predObj = yieldClient.predictedYield || yieldClient.prediction?.predictedYield || {};
        context.yield = {
          hasData: true,
          status: 'available',
          cropType: yieldClient.cropType || yieldClient.input?.cropType || null,
          predictionMode: clientCtx.yield.mode || 'page_prediction',
          predictedYield: {
            value: predObj.value ?? predObj,
            unit: predObj.unit || 'kg/ha',
            source: 'yield_page',
            type: 'MODEL_PREDICTED',
          },
        };
      } else {
        let yieldDoc = null;
        if (isDbConnected && userId) {
          yieldDoc = await YieldPrediction.findOne({ user: userId }).sort({ createdAt: -1 }).lean();
        }
        if (yieldDoc && yieldDoc.prediction) {
          context.yield = {
            hasData: true,
            status: 'available',
            cropType: yieldDoc.cropType || null,
            predictionMode: yieldDoc.predictionMode || 'rule_based_estimate',
            predictedYield: {
              value: yieldDoc.prediction.predictedYield?.value || null,
              unit: yieldDoc.prediction.predictedYield?.unit || 'kg per hectare',
              source: yieldDoc.predictionMode === 'ml' ? 'ml_model' : 'agronomic_rule_engine',
              type: yieldDoc.predictionMode === 'ml' ? 'MODEL_PREDICTED' : 'CALCULATED',
            },
          };
        }
      }
    } catch (_) {}

    // 6. PLANT DOCTOR / PLANTGUARD DIAGNOSIS CONTEXT (live page + history file)
    try {
      const pdClient = clientCtx.plantDoctor;
      let latestHist = null;
      const histFile = path.join(__dirname, '../../data/plant_disease_history.json');
      if (fs.existsSync(histFile)) {
        const parsed = JSON.parse(fs.readFileSync(histFile, 'utf8'));
        if (Array.isArray(parsed) && parsed.length > 0) latestHist = parsed[0];
      }
      if (pdClient && pdClient.outcome) {
        context.plantDoctor = {
          hasData: true,
          status: 'available',
          ...pdClient,
        };
      } else if (latestHist) {
        context.plantDoctor = {
          hasData: true,
          status: 'available',
          outcome: latestHist.pipeline_outcome,
          cropSlug: latestHist.crop_slug,
          disease: latestHist.disease_slug,
          confidence: latestHist.confidence,
          createdAt: latestHist.created_at,
        };
      }
    } catch (_) {}

    return context;
  }
}

module.exports = new FarmContextOrchestrator();
