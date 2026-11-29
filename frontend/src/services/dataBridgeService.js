import api from './api';
import { saveFarmerSectionInput } from '../utils/farmerContextStore';

const WEATHER_CACHE_TTL_MS = 15000;
let _weatherCache = { key: '', ts: 0, value: null };
let _inflightWeatherPromise = null;

function readJsonLocal(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return fallback;
  }
}

export const dataBridgeService = {
  // ── 0. Profile Snapshot Bridge (used by ALL pages) ─────────────────────────
  getProfileSnapshot: () => {
    const prof = readJsonLocal('agrisathi_profile', null) || {};
    const addr = prof.farmLocation || prof.address || '';
    const parts = String(addr).split(',').map((s) => s.trim()).filter(Boolean);
    const city = parts[0] || 'Barasat';
    const district = parts.length >= 2 ? parts[1].replace(/^District\s+/i, '').trim() : city;
    const state = parts.length >= 3 ? parts[parts.length - 1] : 'West Bengal';
    const cropsRaw = Array.isArray(prof.cropTypes)
      ? prof.cropTypes
      : String(prof.cropTypes || '').split(',').map((s) => s.trim()).filter(Boolean);

    return {
      name: prof.name || '',
      city,
      district,
      state,
      address: addr,
      landSize: Number(prof.landSize) || 1,
      cropTypes: cropsRaw,
      primaryCrop: cropsRaw[0] || '',
      soilType: prof.soilType || '',
      irrigationType: prof.irrigationType || '',
    };
  },

  // ── 1. Soil Test Data Persistence & Bridge ─────────────────────────────────
  saveLatestSoilData: (soilData) => {
    try {
      if (!soilData) return;
      const results = soilData.results || soilData;
      const nutrients = soilData.nutrientLevels || {};
      const props = soilData.soilProperties || {};

      const nVal = nutrients.nitrogen?.score || results.nitrogenLevelScore || (results.nitrogenLevel === 'HIGH' ? 90 : results.nitrogenLevel === 'LOW' ? 30 : 60);
      const pVal = nutrients.phosphorus?.score || results.phosphorusLevelScore || (results.phosphorusLevel === 'HIGH' ? 80 : results.phosphorusLevel === 'LOW' ? 20 : 45);
      const kVal = nutrients.potassium?.score || results.potassiumLevelScore || (results.potassiumLevel === 'HIGH' ? 85 : results.potassiumLevel === 'LOW' ? 25 : 50);
      const phVal = props.ph?.value || results.phValue || 6.5;
      const textureVal = props.texture || results.texture || 'Loam';

      const payload = {
        nitrogen: Number(nVal),
        phosphorus: Number(pVal),
        potassium: Number(kVal),
        ph: Number(phVal),
        soilType: textureVal,
        healthScore: soilData.healthScore ?? results.healthScore ?? null,
        healthClass: soilData.healthClass ?? results.healthClass ?? null,
        timestamp: new Date().toISOString()
      };

      localStorage.setItem('agrisathi_latest_soil_test', JSON.stringify(payload));
      saveFarmerSectionInput('soil', payload);
      return payload;
    } catch (e) {
      console.warn('Failed to save soil test bridge data:', e);
    }
  },

  getLatestSoilData: () => {
    const stored = readJsonLocal('agrisathi_latest_soil_test', null);
    if (stored) return stored;
    const prof = dataBridgeService.getProfileSnapshot();
    return { nitrogen: 60, phosphorus: 45, potassium: 50, ph: 6.5, soilType: prof.soilType || 'Loam' };
  },

  // ── 2. Profile + Live Weather + Soil Cross-Page Bridge ─────────────────────
  getAutoLocationAndWeather: async (forceRefresh = false) => {
    const profile = dataBridgeService.getProfileSnapshot();
    const cacheKey = `${profile.city}|${profile.state}`;
    const now = Date.now();
    if (!forceRefresh && _weatherCache.value && _weatherCache.key === cacheKey && (now - _weatherCache.ts) < WEATHER_CACHE_TTL_MS) {
      return _weatherCache.value;
    }
    if (!forceRefresh && _inflightWeatherPromise) {
      return _inflightWeatherPromise;
    }

    const activeCtx = readJsonLocal('agrisathi_farmer_active_context', {}) || {};
    const cachedWeather = activeCtx.weather || null;

    const baseResult = {
      city: cachedWeather?.location ? String(cachedWeather.location).split(',')[0].trim() : profile.city,
      district: profile.district,
      state: profile.state,
      latitude: cachedWeather?.coordinates?.lat || 22.7243,
      longitude: cachedWeather?.coordinates?.lon || 88.4754,
      temperature: cachedWeather?.current?.temperature ?? 28,
      humidity: cachedWeather?.current?.humidity ?? 70,
      rainfall: cachedWeather?.current?.rainfall ?? 0,
      rainForecast: 0,
      windSpeed: cachedWeather?.current?.windSpeed ?? 8,
      currentSoilMoisture: activeCtx.soil?.soilMoisture ?? 58,
      forecast: cachedWeather?.forecast || [],
      agriculturalInsights: cachedWeather?.insights || null,
      fetchedAt: cachedWeather?.current?.timestamp || null,
      season: new Date().getMonth() >= 5 && new Date().getMonth() <= 9 ? 'Kharif' : new Date().getMonth() >= 10 || new Date().getMonth() <= 2 ? 'Rabi' : 'Summer',
      landSize: profile.landSize,
      profileCrop: profile.primaryCrop,
      profileSoilType: profile.soilType,
      profileIrrigationType: profile.irrigationType,
    };

    const fetchWeatherForCoordsOrCity = async (params) => {
      try {
        const res = await api.get('/weather/context', { params, silent: true });
        if (res.data && (res.data.success || res.data.status === 'success')) {
          const ctx = res.data.data || {};
          const curr = ctx.currentWeather || ctx.current || {};
          const insights = ctx.agriculturalInsights || ctx.insights || {};
          const loc = ctx.location || {};
          const forecastList = (ctx.forecast || ctx.dailyForecast || []).slice(0, 7);
          const merged = {
            ...baseResult,
            city: loc.village || loc.name || loc.formattedName?.split(',')[0]?.trim() || params.city || baseResult.city,
            district: loc.district || baseResult.district,
            state: loc.state || baseResult.state,
            latitude: loc.coordinates?.lat || params.lat || baseResult.latitude,
            longitude: loc.coordinates?.lon || params.lon || baseResult.longitude,
            temperature: curr.temperature ?? baseResult.temperature,
            humidity: curr.humidity ?? baseResult.humidity,
            rainfall: curr.rainfall ?? curr.rainfallMm ?? 0,
            rainForecast: insights.forecast7DayRain ?? 0,
            windSpeed: curr.windSpeed ?? baseResult.windSpeed,
            forecast: forecastList,
            agriculturalInsights: insights,
            fetchedAt: ctx.fetchedAt || curr.timestamp || new Date().toISOString(),
            season: curr.season || baseResult.season,
          };
          saveFarmerSectionInput('weather', {
            location: `${merged.city}, ${merged.district}, ${merged.state}`,
            coordinates: { lat: merged.latitude, lon: merged.longitude },
            current: curr,
            forecast: forecastList,
            insights,
          }, { emitEvent: false });
          return merged;
        }
      } catch (_) {}
      return null;
    };

    _inflightWeatherPromise = new Promise((resolve) => {
      if (!navigator.geolocation) {
        fetchWeatherForCoordsOrCity({ city: profile.city }).then((w) => {
          const finalRes = w || baseResult;
          _weatherCache = { key: cacheKey, ts: Date.now(), value: finalRes };
          resolve(finalRes);
        });
        return;
      }

      navigator.geolocation.getCurrentPosition(
        async (position) => {
          const lat = position.coords.latitude;
          const lon = position.coords.longitude;
          const byCoords = await fetchWeatherForCoordsOrCity({ lat, lon });
          const finalRes = byCoords || { ...baseResult, latitude: lat, longitude: lon };
          _weatherCache = { key: cacheKey, ts: Date.now(), value: finalRes };
          resolve(finalRes);
        },
        async () => {
          // If GPS denied/unavailable, always resolve live weather using farmer's Profile city!
          const byCity = await fetchWeatherForCoordsOrCity({ city: profile.city });
          const finalRes = byCity || baseResult;
          _weatherCache = { key: cacheKey, ts: Date.now(), value: finalRes };
          resolve(finalRes);
        },
        { timeout: 6000, enableHighAccuracy: false }
      );
    }).finally(() => {
      _inflightWeatherPromise = null;
    });

    return _inflightWeatherPromise;
  },

  // ── 3. Cross-Page Aggregator for Soil Analysis ─────────────────────────────
  // Fetches available data from Profile, Weather, Irrigation, Water Management,
  // Yield Prediction, Plant Doctor, and previous Soil tests into SoilAnalysisForm.
  getSoilPrefillFromOtherPages: async () => {
    const activeCtx = readJsonLocal('agrisathi_farmer_active_context', {}) || {};
    let profile = dataBridgeService.getProfileSnapshot();

    // Hydrate profile from backend /auth/me if localStorage profile wasn't saved yet
    if (!profile.soilType && !profile.primaryCrop && !localStorage.getItem('agrisathi_profile')) {
      try {
        const meRes = await api.get('/auth/me', { silent: true });
        const userObj = meRes.data?.data?.user || meRes.data?.user || meRes.data?.data;
        if (userObj) {
          const fd = userObj.farmDetails || {};
          const mergedProf = {
            name: userObj.name || '',
            farmLocation: [fd.location?.city, fd.location?.district, fd.location?.state].filter(Boolean).join(', '),
            landSize: fd.farmSize || 1,
            cropTypes: fd.crops || fd.cropTypes || [],
            soilType: fd.soilType || '',
            irrigationType: fd.irrigationType || ''
          };
          localStorage.setItem('agrisathi_profile', JSON.stringify(mergedProf));
          profile = dataBridgeService.getProfileSnapshot();
        }
      } catch (_) {}
    }

    // Fetch live Weather, Irrigation schedules, Water sources, Yield history & Soil history in parallel
    const [weatherRes, irrigRes, waterSourcesRes, soilHistRes, yieldHistRes] = await Promise.allSettled([
      dataBridgeService.getAutoLocationAndWeather(),
      api.get('/irrigation/rule-based/schedules', { silent: true }),
      api.get('/water-sources', { silent: true }),
      api.get('/soil/history', { silent: true }),
      api.get('/yield/history', { silent: true })
    ]);

    const weather = weatherRes.status === 'fulfilled' ? weatherRes.value : null;

    const irrigList = (irrigRes.status === 'fulfilled' && Array.isArray(irrigRes.value?.data?.data))
      ? irrigRes.value.data.data
      : (readJsonLocal('agrisathi_irrigation_history', []) || []);
    const latestIrrig = irrigList[0] || activeCtx.irrigation || null;

    const waterSources = (waterSourcesRes.status === 'fulfilled' && Array.isArray(waterSourcesRes.value?.data?.data))
      ? waterSourcesRes.value.data.data
      : (activeCtx.water?.sources || []);
    const waterHistoryLocal = readJsonLocal('agrisathi_water_history', []) || [];
    const latestWaterHist = waterHistoryLocal[0] || null;
    const rawWaterNode = activeCtx.waterAdvisory || activeCtx.water || {};
    const waterInputs = rawWaterNode.inputs || latestWaterHist?.inputs || rawWaterNode;
    const waterAdvObj = rawWaterNode.advisory || latestWaterHist?.advisory || rawWaterNode;

    const soilHistory = (soilHistRes.status === 'fulfilled' && Array.isArray(soilHistRes.value?.data?.data))
      ? soilHistRes.value.data.data
      : (readJsonLocal('agrisathi_soil_history', []) || []);
    const latestSoilRec = soilHistory[0] || null;

    const yieldList = (yieldHistRes.status === 'fulfilled' && Array.isArray(yieldHistRes.value?.data?.data))
      ? yieldHistRes.value.data.data
      : [];
    const latestYield = yieldList[0] || activeCtx.yield?.predictionResult || activeCtx.yield || null;

    const plantDoctor = activeCtx.plantDoctor || null;

    // ── Canonical option mappers (matching English keys in soilTranslations.en.form.steps) ──
    const mapSoilType = (raw) => {
      const s = String(raw || '').toLowerCase();
      if (!s) return '';
      if (s.includes('sandy')) return 'Sandy';
      if (s.includes('black')) return 'Black soil';
      if (s.includes('red')) return 'Red soil';
      if (s.includes('clay') && !s.includes('loam')) return 'Clay';
      if (s.includes('loam') || s.includes('silt')) return 'Loamy';
      return '';
    };

    const mapLandSize = (acresRaw) => {
      const n = parseFloat(acresRaw);
      if (Number.isNaN(n) || n <= 0) return '';
      if (n < 1) return 'Less than 1 acre';
      if (n <= 3) return '1–3 acres';
      if (n <= 5) return '3–5 acres';
      return 'More than 5 acres';
    };

    const mapCropOption = (raw) => {
      const s = String(raw || '').toLowerCase();
      if (!s) return '';
      if (s.includes('rice') || s.includes('paddy')) return 'Rice/Paddy';
      if (s.includes('wheat')) return 'Wheat';
      if (s.includes('maize') || s.includes('corn')) return 'Maize/Corn';
      if (s.includes('cotton')) return 'Cotton';
      if (s.includes('sugarcane')) return 'Sugarcane';
      if (s.includes('pulse') || s.includes('dal') || s.includes('gram') || s.includes('moong') || s.includes('soybean') || s.includes('groundnut') || s.includes('legum')) return 'Pulses/Legumes';
      if (s.includes('mustard') || s.includes('oilseed') || s.includes('sesame') || s.includes('sunflower')) return 'Oilseeds';
      if (s.includes('tomato') || s.includes('potato') || s.includes('brinjal') || s.includes('chilli') || s.includes('veg') || s.includes('onion')) return 'Vegetables';
      return 'Other';
    };

    const mapIrrigationType = (raw) => {
      const s = String(raw || '').toLowerCase();
      if (!s) return '';
      if (s.includes('drip') || s.includes('sprinkler')) return 'Drip irrigation';
      if (s.includes('borewell') || s.includes('tubewell') || s.includes('well')) return 'Borewell';
      if (s.includes('canal')) return 'Canal irrigation';
      if (s.includes('rain')) return 'Rainfed (no irrigation)';
      if (s.includes('mix')) return 'Mixed methods';
      return '';
    };

    const mapDrainage = (raw) => {
      const s = String(raw || '').toLowerCase();
      if (!s) return '';
      if (s.includes('good') || s.includes('fast') || s.includes('quick')) return 'Good – water drains quickly';
      if (s.includes('poor') || s.includes('slow') || s.includes('stagnat')) return 'Poor – water stagnates';
      if (s.includes('mod') || s.includes('med') || s.includes('norm')) return 'Moderate – drains in a few hours';
      return '';
    };

    const prefillAnswers = {};
    const fieldSources = {};
    const assign = (key, val, source) => {
      if (val && !prefillAnswers[key]) {
        prefillAnswers[key] = val;
        fieldSources[key] = source;
      }
    };

    // 1. Soil Type: Profile -> Irrigation -> Water Advisory -> Previous Soil
    assign('soilType', mapSoilType(profile.soilType), 'profile');
    assign('soilType', mapSoilType(latestIrrig?.farmDetails?.soilType || latestIrrig?.soilType), 'irrigation');
    assign('soilType', mapSoilType(waterInputs?.soilTexture || waterInputs?.soilType), 'water');
    assign('soilType', mapSoilType(latestSoilRec?.rawObservations?.soilType || latestSoilRec?.results?.texture), 'soilHistory');

    // 2. Land Size: Profile -> Irrigation -> Water Advisory -> Yield
    if (localStorage.getItem('agrisathi_profile') || profile.landSize > 1) {
      assign('landSize', mapLandSize(profile.landSize), 'profile');
    }
    assign('landSize', mapLandSize(latestIrrig?.farmDetails?.farmSize || latestIrrig?.farmSize), 'irrigation');
    assign('landSize', mapLandSize(waterInputs?.landSizeAcres || waterInputs?.farmSizeAcres), 'water');
    assign('landSize', mapLandSize(latestYield?.landSize || latestYield?.farmSize), 'yield');

    // 3. Last Season Crop & Leguminous hint: Profile -> Yield -> Irrigation -> Water -> Plant Doctor
    assign('lastSeasonCrop', mapCropOption(profile.primaryCrop), 'profile');
    assign('lastSeasonCrop', mapCropOption(latestYield?.crop || latestYield?.cropType), 'yield');
    assign('lastSeasonCrop', mapCropOption(latestIrrig?.farmDetails?.cropType || latestIrrig?.cropType), 'irrigation');
    assign('lastSeasonCrop', mapCropOption(waterInputs?.cropType), 'water');
    assign('lastSeasonCrop', mapCropOption(plantDoctor?.crop), 'plantDoctor');

    const allCropsText = [profile.cropTypes?.join(' '), latestYield?.crop, latestIrrig?.farmDetails?.cropType].join(' ').toLowerCase();
    if (/(pulse|dal|gram|moong|soybean|groundnut|lentil)/.test(allCropsText)) {
      assign('leguminousCrop', 'Yes, in last season', 'profile');
    }

    // 4. Irrigation Method & Flood practice: Profile -> Irrigation -> Water Sources -> Water Advisory
    assign('irrigationType', mapIrrigationType(profile.irrigationType), 'profile');
    assign('irrigationType', mapIrrigationType(latestIrrig?.farmDetails?.irrigationMethod || latestIrrig?.irrigationMethod), 'irrigation');
    if (waterSources.length > 0) {
      const types = [...new Set(waterSources.map((w) => String(w.sourceType || '').toLowerCase()).filter(Boolean))];
      if (types.length > 1) assign('irrigationType', 'Mixed methods', 'water');
      else if (types[0]) assign('irrigationType', mapIrrigationType(types[0]), 'water');
    }
    assign('irrigationType', mapIrrigationType(waterInputs?.irrigationMethod), 'water');

    if (prefillAnswers.irrigationType === 'Drip irrigation' || prefillAnswers.irrigationType === 'Rainfed (no irrigation)') {
      assign('floodIrrigation', 'No', fieldSources.irrigationType || 'profile');
    } else if (prefillAnswers.irrigationType === 'Canal irrigation') {
      assign('floodIrrigation', 'Sometimes', fieldSources.irrigationType || 'water');
    }

    // 5. Drainage: Water Advisory -> Weather (heavy rain/high moisture)
    assign('drainage', mapDrainage(waterInputs?.waterDrainage || waterInputs?.drainage), 'water');
    if (weather) {
      if (Number(weather.rainfall) >= 20 || Number(weather.currentSoilMoisture) >= 85) {
        assign('drainage', 'Poor – water stagnates', 'weather');
      } else if (Number(weather.rainfall) > 0 || Number(weather.currentSoilMoisture) >= 60) {
        assign('drainage', 'Moderate – drains in a few hours', 'weather');
      } else {
        assign('drainage', 'Good – water drains quickly', 'weather');
      }
    }

    // 6. Crop Symptoms from Plant Doctor diagnosis
    if (plantDoctor?.healthStatus) {
      const status = String(plantDoctor.healthStatus).toUpperCase();
      const diseaseName = String(plantDoctor.disease || plantDoctor.diagnosis || '').toLowerCase();
      if (status === 'HEALTHY') {
        assign('yellowingLeaves', 'No yellowing observed', 'plantDoctor');
        assign('stemGrowth', 'Strong and healthy', 'plantDoctor');
      } else if (diseaseName.includes('yellow') || diseaseName.includes('chlorosis') || diseaseName.includes('nitrogen') || diseaseName.includes('curl') || diseaseName.includes('blight')) {
        assign('yellowingLeaves', 'Yes, old/lower leaves are yellow', 'plantDoctor');
      }
    }

    // 7. Crop Yield Performance from Yield Prediction
    if (latestYield) {
      const rating = String(latestYield.performance || latestYield.yieldCategory || '').toLowerCase();
      if (rating.includes('high') || rating.includes('good') || rating.includes('above')) {
        assign('cropYield', 'Good – higher than expected', 'yield');
      } else if (rating.includes('low') || rating.includes('poor')) {
        assign('cropYield', 'Poor – much lower than expected', 'yield');
      } else if (latestYield.predictedYield || latestYield.estimatedYield || latestYield.crop) {
        assign('cropYield', 'Average – as expected', 'yield');
      }
    }

    // 8. Carry over unchanging farm/fertilizer baselines from prior Soil Test history when not set
    const prevRaw = latestSoilRec?.rawObservations || {};
    [
      'soilColor', 'yearsOfCultivation', 'cropRotation', 'leguminousCrop',
      'ureaUsed', 'dapUsed', 'mopUsed', 'organicManure',
      'waterSalinity', 'soilHardness', 'flowering', 'stemGrowth', 'yellowingLeaves', 'cropYield'
    ].forEach((k) => {
      if (prevRaw[k] && !prefillAnswers[k]) {
        assign(k, prevRaw[k], 'soilHistory');
      }
    });

    const sourcesUsed = [...new Set(Object.values(fieldSources))];

    return {
      prefillAnswers,
      fieldSources,
      connectedSummary: {
        sourcesUsed,
        profile: {
          name: profile.name || '',
          city: weather?.city || profile.city,
          state: weather?.state || profile.state,
          landSize: profile.landSize,
          soilType: profile.soilType || prefillAnswers.soilType || '',
          primaryCrop: profile.primaryCrop || prefillAnswers.lastSeasonCrop || '',
          irrigationType: profile.irrigationType || prefillAnswers.irrigationType || '',
        },
        weather: weather ? {
          city: weather.city,
          temperature: weather.temperature,
          humidity: weather.humidity,
          rainfall: weather.rainfall,
          season: weather.season,
          soilMoisture: weather.currentSoilMoisture
        } : null,
        irrigation: latestIrrig ? {
          crop: latestIrrig.farmDetails?.cropType || latestIrrig.cropType || '',
          frequency: latestIrrig.irrigationSchedule?.frequency || '',
          waterQuantity: latestIrrig.irrigationSchedule?.waterQuantity || null
        } : null,
        water: {
          sourceCount: waterSources.length,
          sourceTypes: [...new Set(waterSources.map((s) => s.sourceType).filter(Boolean))],
          advisoryDecision: waterAdvObj?.decision || waterAdvObj?.irrigationDecision || ''
        },
        yield: latestYield ? {
          crop: latestYield.crop || latestYield.cropType || '',
          predictedYield: latestYield.predictedYield || latestYield.estimatedYield || ''
        } : null,
        plantDoctor: plantDoctor ? {
          crop: plantDoctor.crop || '',
          healthStatus: plantDoctor.healthStatus || '',
          disease: plantDoctor.disease || ''
        } : null,
        soilHistoryCount: soilHistory.length
      }
    };
  }
};

export default dataBridgeService;
