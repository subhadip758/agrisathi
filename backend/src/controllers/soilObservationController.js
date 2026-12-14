const mongoose = require('mongoose');
const { analyzeSoilFromObservations } = require('../services/soilRules');
const SoilAnalysis = require('../models/SoilAnalysis');
const jsonFileStore = require('../utils/jsonFileStore');

/**
 * Normalize either legacy backend observation keys (leafColor, handFeel, waterDrainage, cropYield)
 * or the 5-step frontend SoilAnalysisForm keys + crossPageContext into soilRules inputs.
 */
function normalizeSoilObservationPayload(raw = {}) {
  if (raw.leafColor && raw.handFeel && raw.waterDrainage && raw.cropYield) {
    return { normalized: raw, isQuestionnaire: false };
  }

  const s = (v) => String(v || '').toLowerCase();

  let leafColor = 'light_green';
  if (s(raw.yellowingLeaves).includes('young')) leafColor = 'yellow';
  else if (s(raw.yellowingLeaves).includes('old') || s(raw.yellowingLeaves).includes('lower')) leafColor = 'yellow_green';
  else if (s(raw.yellowingLeaves).includes('no yellowing')) leafColor = 'dark_green';

  let handFeel = 'soft_crumbly';
  if (s(raw.soilType).includes('sandy')) handFeel = 'gritty_loose';
  else if (s(raw.soilType).includes('clay') || s(raw.soilType).includes('black')) handFeel = 'sticky_smooth';

  let waterDrainage = 'normal';
  if (s(raw.drainage).includes('good') || s(raw.drainage).includes('quickly')) waterDrainage = 'fast';
  else if (s(raw.drainage).includes('poor') || s(raw.drainage).includes('stagnates')) waterDrainage = 'slow';

  let cropYield = 'average';
  if (s(raw.cropYield).includes('good') || s(raw.cropYield).includes('higher')) cropYield = 'excellent';
  else if (s(raw.cropYield).includes('poor') || s(raw.cropYield).includes('lower')) cropYield = 'poor';

  let soilColor = 'light_brown';
  if (s(raw.soilColor).includes('black')) soilColor = 'dark_brown';
  else if (s(raw.soilColor).includes('red')) soilColor = 'red';
  else if (s(raw.soilColor).includes('yellow')) soilColor = 'yellow';

  let floweringFruiting = 'normal';
  if (s(raw.flowering).includes('good')) floweringFruiting = 'abundant';
  else if (s(raw.flowering).includes('poor')) floweringFruiting = 'poor';

  let stemStrength = 'strong';
  if (s(raw.stemGrowth).includes('weak')) stemStrength = 'weak';
  else if (s(raw.stemGrowth).includes('strong')) stemStrength = 'very_strong';

  let crustingBehavior = 'none';
  if (s(raw.soilHardness).includes('very hard')) crustingBehavior = 'hard_crust';
  else if (s(raw.soilHardness).includes('slightly')) crustingBehavior = 'moderate';

  const plantGrowth = s(raw.stemGrowth).includes('strong')
    ? 'fast'
    : s(raw.stemGrowth).includes('weak')
      ? 'slow'
      : 'normal';

  const oldLeafColor = s(raw.flowering).includes('poor') ? 'purple_tint' : 'dark_green';
  const leafEdges = s(raw.stemGrowth).includes('weak') ? 'brown_edges' : 'healthy_green';
  const crackingPattern = (s(raw.soilType).includes('clay') || s(raw.soilType).includes('black') || s(raw.soilHardness).includes('very hard'))
    ? 'deep_cracks'
    : 'none';

  const normalized = {
    leafColor,
    oldLeafColor,
    leafEdges,
    plantGrowth,
    stemStrength,
    rootDevelopment: s(raw.flowering).includes('poor') ? 'weak' : s(raw.flowering).includes('good') ? 'good' : 'normal',
    floweringFruiting,
    cropYield,
    diseaseResistance: s(raw.crossPageContext?.plantDoctor?.status).includes('diseased') ? 'low' : 'medium',
    droughtTolerance: s(raw.irrigationType).includes('drip') ? 'high' : 'medium',
    soilColor,
    handFeel,
    crackingPattern,
    waterDrainage,
    crustingBehavior,
    weedTypes: s(raw.waterSalinity).includes('visible') ? 'salt_tolerant' : 'mixed',
    additionalNotes: JSON.stringify({
      questionnaire: raw,
      syncedFrom: raw.crossPageContext?.sourcesUsed || []
    })
  };

  return { normalized, isQuestionnaire: true };
}

const analyzeSoilObservation = async (req, res) => {
  try {
    const validUserId = req.user?._id || req.user?.id || req.user || '650000000000000000000001';
    const rawBody = req.body || {};
    const { normalized, isQuestionnaire } = normalizeSoilObservationPayload(rawBody);

    const requiredFields = ['leafColor', 'cropYield', 'handFeel', 'waterDrainage'];
    const missingFields = requiredFields.filter(field => !normalized[field]);

    if (missingFields.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Please provide all required field observations',
        missingFields
      });
    }

    const analysis = analyzeSoilFromObservations(normalized);

    // Refine N/P/K scores cleanly using fertilizer & crop inputs from questionnaire when present
    if (isQuestionnaire) {
      const s = (v) => String(v || '').toLowerCase();
      let nDelta = 0;
      let pDelta = 0;
      let kDelta = 0;
      if (s(rawBody.leguminousCrop).includes('last season')) nDelta += 10;
      if (s(rawBody.organicManure).includes('vermicompost') || s(rawBody.organicManure).includes('compost') || s(rawBody.organicManure).includes('fym')) {
        nDelta += 6; pDelta += 5; kDelta += 5;
      }
      if (s(rawBody.dapUsed).includes('regularly')) pDelta += 10;
      else if (s(rawBody.dapUsed) === 'no') pDelta -= 8;
      if (s(rawBody.mopUsed).includes('regularly')) kDelta += 10;
      else if (s(rawBody.mopUsed) === 'no') kDelta -= 8;
      if (s(rawBody.floodIrrigation).includes('always')) { nDelta -= 8; kDelta -= 6; }

      const clamp = (v) => Math.max(15, Math.min(98, Math.round(v)));
      const level = (sc) => (sc >= 65 ? 'HIGH' : sc >= 40 ? 'MEDIUM' : 'LOW');

      analysis.nutrientLevels.nitrogen.score = clamp(analysis.nutrientLevels.nitrogen.score + nDelta);
      analysis.nutrientLevels.nitrogen.level = level(analysis.nutrientLevels.nitrogen.score);
      analysis.nutrientLevels.phosphorus.score = clamp(analysis.nutrientLevels.phosphorus.score + pDelta);
      analysis.nutrientLevels.phosphorus.level = level(analysis.nutrientLevels.phosphorus.score);
      analysis.nutrientLevels.potassium.score = clamp(analysis.nutrientLevels.potassium.score + kDelta);
      analysis.nutrientLevels.potassium.level = level(analysis.nutrientLevels.potassium.score);

      const avgNpk = (analysis.nutrientLevels.nitrogen.score + analysis.nutrientLevels.phosphorus.score + analysis.nutrientLevels.potassium.score) / 3;
      analysis.healthScore = clamp(avgNpk * 0.8 + (analysis.healthScore || 65) * 0.2);
      analysis.healthClass = analysis.healthScore >= 68 ? 'GOOD' : analysis.healthScore >= 42 ? 'MEDIUM' : 'POOR';
    }

    const analysisId = `SOIL-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const soilAnalysisRecord = {
      _id: analysisId,
      analysisId,
      userId: validUserId,
      analysisType: 'observation-based',
      observations: normalized,
      rawObservations: rawBody,
      crossPageContext: rawBody.crossPageContext || null,
      results: {
        healthScore: analysis.healthScore,
        healthClass: analysis.healthClass,
        nitrogenLevel: analysis.nutrientLevels.nitrogen?.level || 'MEDIUM',
        phosphorusLevel: analysis.nutrientLevels.phosphorus?.level || 'MEDIUM',
        potassiumLevel: analysis.nutrientLevels.potassium?.level || 'MEDIUM',
        phCategory: analysis.soilProperties.ph?.category || 'NEUTRAL',
        phValue: analysis.soilProperties.ph?.value || 6.5,
        texture: analysis.soilProperties.texture || 'LOAM',
        organicMatter: analysis.soilProperties.organicMatter || 'MEDIUM',
        summary: analysis.summary
      },
      recommendations: {
        fertilizers: analysis.fertilizerRecommendations || [],
        crops: analysis.cropRecommendations || {},
        improvementPlan: analysis.improvementPlan || {}
      },
      deficiencies: analysis.deficiencies || [],
      createdAt: new Date().toISOString()
    };

    // Always save to jsonFileStore disk storage
    jsonFileStore.addSoilAnalysis(soilAnalysisRecord);

    if (mongoose.connection.readyState === 1) {
      try {
        const { _id, ...mongoPayload } = soilAnalysisRecord;
        const doc = new SoilAnalysis(mongoPayload);
        await doc.save();
      } catch (dbErr) {
        console.warn('Soil observation DB save warning:', dbErr.message);
      }
    }

    res.status(200).json({
      success: true,
      message: 'Soil analysis completed successfully',
      analysisId,
      data: {
        ...analysis,
        _id: analysisId,
        analysisId,
        rawObservations: rawBody,
        crossPageContext: rawBody.crossPageContext || null,
        savedAt: soilAnalysisRecord.createdAt,
        createdAt: soilAnalysisRecord.createdAt
      }
    });

  } catch (error) {
    console.error('Soil observation analysis error:', error);
    res.status(500).json({
      success: false,
      message: 'Error occurred during analysis. Please try again.'
    });
  }
};

const getSoilAnalysisHistory = async (req, res) => {
  try {
    const validUserId = req.user?._id || req.user?.id || req.user || '650000000000000000000001';
    const { limit = 50 } = req.query;

    const diskAnalyses = jsonFileStore.getSoilAnalyses(validUserId);
    let dbAnalyses = [];
    if (mongoose.connection.readyState === 1) {
      try {
        const filter = { $or: [{ userId: validUserId }, { user: validUserId }] };
        dbAnalyses = await SoilAnalysis.find(filter)
          .sort({ createdAt: -1 })
          .limit(parseInt(limit))
          .lean();
      } catch (_) {}
    }

    // Merge and deduplicate by analysisId || _id so counts never fluctuate
    const seen = new Set();
    const merged = [];
    for (const item of [...diskAnalyses, ...dbAnalyses]) {
      const key = String(item.analysisId || item._id);
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(item);
      }
    }
    merged.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    const analyses = merged.slice(0, parseInt(limit));

    const total = analyses.length;

    res.status(200).json({
      success: true,
      data: analyses,
      pagination: {
        total,
        page: 1,
        pages: 1
      }
    });

  } catch (error) {
    console.error('Get soil history error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching history'
    });
  }
};

const deleteSoilAnalysis = async (req, res) => {
  try {
    const validUserId = req.user?._id || req.user?.id || req.user || '650000000000000000000001';
    const targetId = req.params.id;

    jsonFileStore.deleteSoilAnalysis(targetId);

    if (mongoose.connection.readyState === 1) {
      try {
        const orQuery = [{ analysisId: targetId }];
        if (mongoose.Types.ObjectId.isValid(targetId)) {
          orQuery.push({ _id: targetId });
        }
        await SoilAnalysis.deleteMany({
          $and: [
            { $or: [{ userId: validUserId }, { user: validUserId }] },
            { $or: orQuery }
          ]
        });
      } catch (dbErr) {
        console.warn('Soil delete DB warning:', dbErr.message);
      }
    }

    res.status(200).json({
      success: true,
      message: 'Soil analysis deleted successfully'
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error deleting soil analysis' });
  }
};

const getSoilAnalysisById = async (req, res) => {
  try {
    const validUserId = req.user?._id || req.user?.id || req.user || '650000000000000000000001';
    const analysisId = req.params.id;

    let analysis = null;
    if (mongoose.connection.readyState === 1) {
      try {
        analysis = await SoilAnalysis.findOne({
          _id: analysisId,
          $or: [{ userId: validUserId }, { user: validUserId }]
        });
      } catch (_) {}
    }

    if (!analysis) {
      analysis = jsonFileStore.getSoilAnalyses(validUserId).find(a => String(a._id) === String(analysisId));
    }

    if (!analysis) {
      return res.status(404).json({ success: false, message: 'Analysis not found' });
    }

    res.status(200).json({ success: true, data: analysis });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error fetching analysis' });
  }
};

const getObservationOptions = (req, res) => {
  const options = {
    leafColor: [
      { value: 'dark_green', label: 'Dark Green', emoji: '🟢' },
      { value: 'light_green', label: 'Light Green', emoji: '💚' },
      { value: 'yellow_green', label: 'Yellow-Green', emoji: '💛' },
      { value: 'yellow', label: 'Yellow', emoji: '🟡' },
      { value: 'pale_yellow', label: 'Pale Yellow', emoji: '⚪' }
    ],
    cropYield: [
      { value: 'excellent', label: 'Excellent', emoji: '🏆' },
      { value: 'good', label: 'Good', emoji: '✅' },
      { value: 'average', label: 'Average', emoji: '➖' },
      { value: 'poor', label: 'Poor', emoji: '⚠️' }
    ],
    handFeel: [
      { value: 'gritty_loose', label: 'Gritty/Loose', emoji: '🏖️' },
      { value: 'sticky_smooth', label: 'Sticky/Smooth', emoji: '🧱' },
      { value: 'soft_crumbly', label: 'Soft/Crumbly', emoji: '🌱' }
    ],
    waterDrainage: [
      { value: 'fast', label: 'Fast', emoji: '⚡' },
      { value: 'normal', label: 'Normal', emoji: '➖' },
      { value: 'slow', label: 'Slow', emoji: '🐌' }
    ]
  };

  res.status(200).json({
    success: true,
    data: options,
    instructions: { english: 'Please select information about your field and crops below' }
  });
};

/**
 * Direct Soil Health Card (SHC Lab Test) Evaluation using ICAR / MoA&FW Thresholds
 * Available N (kg/ha): < 280 Low, 280-560 Medium, > 560 High
 * Available P (kg/ha): < 10 Low, 10-25 Medium, > 25 High
 * Available K (kg/ha): < 120 Low, 120-280 Medium, > 280 High
 * Organic Carbon (%): < 0.50 Low, 0.50-0.75 Medium, > 0.75 High
 * pH: < 6.5 Acidic, 6.5-7.5 Neutral, > 7.5 Alkaline (> 8.5 Sodic)
 * Zinc (ppm): < 0.6 Deficient
 */
const analyzeSoilHealthCard = async (req, res) => {
  try {
    const validUserId = req.user?._id || req.user?.id || req.user || '650000000000000000000001';
    const { nitrogenKgHa, phosphorusKgHa, potassiumKgHa, ph, organicCarbonPct, zincPpm, soilTexture, targetCrop } = req.body || {};

    if (
      nitrogenKgHa === undefined || nitrogenKgHa === '' ||
      phosphorusKgHa === undefined || phosphorusKgHa === '' ||
      potassiumKgHa === undefined || potassiumKgHa === '' ||
      ph === undefined || ph === ''
    ) {
      return res.status(400).json({
        success: false,
        message: 'Please enter Available N, P, K (kg/ha) and pH from your Soil Health Card.'
      });
    }

    const nVal = Number(nitrogenKgHa);
    const pVal = Number(phosphorusKgHa);
    const kVal = Number(potassiumKgHa);
    const phVal = Number(ph);
    const ocVal = organicCarbonPct !== undefined && organicCarbonPct !== '' ? Number(organicCarbonPct) : 0.55;
    const znVal = zincPpm !== undefined && zincPpm !== '' ? Number(zincPpm) : null;

    const rateNutrient = (val, lowT, highT) => {
      if (val < lowT) return { level: 'LOW', score: Math.max(20, Math.round((val / lowT) * 40)) };
      if (val <= highT) return { level: 'MEDIUM', score: Math.round(50 + ((val - lowT) / (highT - lowT)) * 24) };
      return { level: 'HIGH', score: Math.min(96, Math.round(78 + ((val - highT) / highT) * 18)) };
    };

    const nitrogen = rateNutrient(nVal, 280, 560);
    const phosphorus = rateNutrient(pVal, 10, 25);
    const potassium = rateNutrient(kVal, 120, 280);

    const phCat = phVal < 5.5 ? 'STRONGLY_ACIDIC' : phVal < 6.5 ? 'SLIGHTLY_ACIDIC' : phVal <= 7.5 ? 'NEUTRAL' : phVal <= 8.5 ? 'ALKALINE' : 'SODIC_ALKALINE';
    const ocRating = ocVal < 0.50 ? 'LOW' : ocVal <= 0.75 ? 'MEDIUM' : 'HIGH';
    const znDeficient = znVal !== null && !Number.isNaN(znVal) && znVal < 0.6;

    const phScore = phVal >= 6.5 && phVal <= 7.5 ? 92 : (phVal >= 5.8 && phVal <= 8.0 ? 70 : 40);
    const ocScore = ocRating === 'HIGH' ? 90 : ocRating === 'MEDIUM' ? 70 : 40;
    const healthScore = Math.max(15, Math.min(98, Math.round(
      nitrogen.score * 0.25 + phosphorus.score * 0.22 + potassium.score * 0.22 + phScore * 0.16 + ocScore * 0.15 - (znDeficient ? 5 : 0)
    )));
    const healthClass = healthScore >= 68 ? 'GOOD' : healthScore >= 42 ? 'MEDIUM' : 'POOR';

    const deficiencies = [];
    if (nitrogen.level === 'LOW') deficiencies.push({ nutrient: 'Nitrogen (N)', severity: 'HIGH', impact: `Available N is ${nVal} kg/ha (< 280 kg/ha ICAR threshold).`, symptoms: ['Pale or yellowing lower leaves', 'Stunted vegetative growth'] });
    if (phosphorus.level === 'LOW') deficiencies.push({ nutrient: 'Phosphorus (P)', severity: 'HIGH', impact: `Available P is ${pVal} kg/ha (< 10 kg/ha ICAR threshold).`, symptoms: ['Weak root establishment', 'Poor flowering and fruit set'] });
    if (potassium.level === 'LOW') deficiencies.push({ nutrient: 'Potassium (K)', severity: 'HIGH', impact: `Available K is ${kVal} kg/ha (< 120 kg/ha ICAR threshold).`, symptoms: ['Leaf margin scorching', 'Weak stalks & low drought tolerance'] });
    if (ocRating === 'LOW') deficiencies.push({ nutrient: 'Organic Carbon (OC)', severity: 'MEDIUM', impact: `OC is ${ocVal}% (< 0.50% ICAR threshold).`, symptoms: ['Low microbial activity & poor water retention'] });
    if (znDeficient) deficiencies.push({ nutrient: 'Zinc (Zn)', severity: 'MEDIUM', impact: `Available Zn is ${znVal} ppm (< 0.6 ppm DTPA threshold).`, symptoms: ['Khaira-like bronzing / interveinal chlorosis in paddy & maize'] });

    const fertilizerRecommendations = [];
    fertilizerRecommendations.push({
      type: 'ICAR Soil Health Card Macro-Nutrient Dose',
      priority: (nitrogen.level === 'LOW' || phosphorus.level === 'LOW' || potassium.level === 'LOW') ? 'HIGH' : 'MEDIUM',
      options: [
        {
          name: 'Urea (46% N)',
          quantity: nitrogen.level === 'LOW' ? '55-65 kg per acre (boosted +25%)' : nitrogen.level === 'MEDIUM' ? '45 kg per acre (standard)' : '30-35 kg per acre (-25% maintenance)',
          timing: 'Split across basal, active vegetative, and pre-flowering stages',
          cost: '₹266 per 45 kg bag'
        },
        {
          name: 'DAP (18-46-0) or SSP',
          quantity: phosphorus.level === 'LOW' ? '50-60 kg DAP per acre' : phosphorus.level === 'MEDIUM' ? '40 kg DAP per acre' : '25 kg DAP per acre',
          timing: 'Full basal dose incorporated during final land preparation',
          cost: '₹1,350 per 50 kg DAP bag'
        },
        {
          name: 'MOP (60% K2O)',
          quantity: potassium.level === 'LOW' ? '30-35 kg per acre' : potassium.level === 'MEDIUM' ? '20-25 kg per acre' : '10-15 kg per acre',
          timing: 'Basal + split at panicle/flowering initiation',
          cost: '₹1,700 per 50 kg bag'
        }
      ]
    });

    const amendmentOptions = [
      {
        name: 'Farmyard Manure (FYM) / Vermicompost',
        quantity: ocRating === 'LOW' ? '4-5 tonnes FYM or 1.5 tonnes vermicompost per acre' : '2-3 tonnes FYM per acre',
        timing: 'Incorporate 2-3 weeks before sowing',
        cost: 'Farm-produced / Low cost'
      }
    ];
    if (phVal < 6.5) {
      amendmentOptions.push({ name: 'Agricultural Lime (CaCO3)', quantity: '150-250 kg per acre (furrow/broadcast)', timing: 'Apply 2-3 weeks before sowing to raise acidic pH', cost: '₹800-1,200 per acre' });
    } else if (phVal > 8.5) {
      amendmentOptions.push({ name: 'Agricultural Gypsum (CaSO4·2H2O)', quantity: '400-800 kg per acre with leaching irrigation', timing: 'Mix into topsoil and leach excess sodium before planting', cost: 'State subsidy / ₹1,500-2,500 per acre' });
    }
    if (znDeficient) {
      amendmentOptions.push({ name: 'Zinc Sulphate Heptahydrate (21% Zn)', quantity: '10 kg per acre soil application (or 0.5% foliar spray)', timing: 'Basal soil mix or foliar spray 25 days after transplanting', cost: '₹650-900 per 10 kg' });
    }
    fertilizerRecommendations.push({
      type: 'Soil Amendments, Organic Carbon & Micronutrients',
      priority: (phVal < 6.0 || phVal > 8.2 || ocRating === 'LOW' || znDeficient) ? 'HIGH' : 'MEDIUM',
      options: amendmentOptions
    });

    const analysisId = `SHC-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const summary = `ICAR Soil Health Card Analysis (${healthClass}, ${healthScore}/100): N=${nVal} kg/ha (${nitrogen.level}), P=${pVal} kg/ha (${phosphorus.level}), K=${kVal} kg/ha (${potassium.level}), pH=${phVal} (${phCat}), OC=${ocVal}% (${ocRating})${znVal !== null ? `, Zn=${znVal} ppm` : ''}.`;

    const cropRecommendations = {
      highlyRecommended: phVal >= 6.0 && phVal <= 7.8
        ? [{ name: targetCrop || 'Rice / Wheat / Vegetables', reason: 'Soil reaction (pH) and Soil Health Card profile are within suitable cultivation bounds.', season: 'Season-dependent' }]
        : [{ name: phVal < 6.0 ? 'Tea / Pineapple / Potato / Acid-tolerant Rice' : 'Barley / Mustard / Salt-tolerant Rice (CSR)', reason: `Tolerant of current lab pH (${phVal}) while amendments adjust soil pH.`, season: 'Rabi / Kharif' }],
      recommended: [{ name: 'Pulses (Moong / Gram / Lentil)', reason: 'Improves Organic Carbon and biological Nitrogen fixation.', season: 'Rabi / Summer' }],
      possibleWithCare: [{ name: 'Horticultural Vegetables (Tomato / Brinjal)', reason: 'Apply full Soil Health Card micronutrient & FYM dose.', season: 'Year-round' }]
    };

    const improvementPlan = {
      immediate: deficiencies.length > 0
        ? deficiencies.map((d) => ({ action: `Correct ${d.nutrient}`, description: d.impact, timeframe: 'Before sowing / Next 7-14 days' }))
        : [{ action: 'Maintain balanced SHC dose', description: 'Apply basal NPK matching crop stage and incorporate FYM.', timeframe: '0-2 weeks' }],
      shortTerm: [{ action: 'Organic Carbon & Micronutrient Enrichment', description: 'Incorporate green manure (Dhaincha) or 2-3 t/ac compost.', timeframe: 'Current cropping cycle', benefit: 'Raises soil OC > 0.50% and nutrient buffer' }],
      longTerm: [{ action: 'Re-test Soil Health Card every 2 years', description: 'Track N/P/K/OC progression under the GoI SHC cycle.', timeframe: 'Every 2 years', benefit: 'Prevents over-fertilization and saves input cost' }]
    };

    const record = {
      _id: analysisId,
      analysisId,
      userId: validUserId,
      analysisType: 'lab-based',
      labValues: { nitrogen: nVal, phosphorus: pVal, potassium: kVal, pH: phVal, organicCarbon: ocVal, zinc: znVal },
      rawObservations: req.body,
      results: {
        healthScore,
        healthClass,
        nitrogenLevel: nitrogen.level,
        phosphorusLevel: phosphorus.level,
        potassiumLevel: potassium.level,
        phCategory: phCat,
        phValue: phVal,
        texture: soilTexture || 'LOAM',
        organicMatter: ocRating,
        summary
      },
      recommendations: { fertilizers: fertilizerRecommendations, crops: cropRecommendations, improvementPlan },
      deficiencies,
      createdAt: new Date().toISOString()
    };

    jsonFileStore.addSoilAnalysis(record);
    if (mongoose.connection.readyState === 1) {
      try {
        const { _id, ...mongoPayload } = record;
        const doc = new SoilAnalysis(mongoPayload);
        await doc.save();
      } catch (dbErr) {
        console.warn('SHC DB save warning:', dbErr.message);
      }
    }

    res.status(200).json({
      success: true,
      message: 'Soil Health Card analysis completed successfully',
      analysisId,
      data: {
        _id: analysisId,
        analysisId,
        analysisType: 'lab-based',
        healthScore,
        healthClass,
        summary,
        sourceReference: 'ICAR & MoA&FW Soil Health Card Threshold Guidelines',
        nutrientLevels: { nitrogen, phosphorus, potassium },
        soilProperties: { ph: { value: phVal, category: phCat }, texture: soilTexture || 'LOAM', organicMatter: ocRating, waterCapacity: 'GOOD' },
        deficiencies,
        fertilizerRecommendations,
        cropRecommendations,
        improvementPlan,
        createdAt: record.createdAt
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message || 'Soil Health Card evaluation failed' });
  }
};

module.exports = {
  analyzeSoilObservation,
  analyzeSoilHealthCard,
  getSoilAnalysisHistory,
  getSoilAnalysisById,
  getObservationOptions,
  deleteSoilAnalysis
};


module.exports.extractShcFromImage = async (req, res) => {
  try {
    if (!req.file?.buffer) {
      return res.status(400).json({ success: false, message: 'Soil Health Card image is required.' });
    }
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(503).json({ success: false, message: 'GEMINI_API_KEY not configured for OCR.' });
    }
    const base64 = req.file.buffer.toString('base64');
    const prompt = `You are a strict OCR validator for Government Soil Health Cards (SHC) and laboratory soil test reports.
First, verify if this image is actually a printed or digital Government Soil Health Card (SHC) or a laboratory soil test report containing soil test parameters.
If it is NOT a Soil Health Card or soil lab report (e.g., it is a photo of bare soil/dirt, a plant, a person, a random object, or an unrelated document), DO NOT estimate or guess any values. Return strictly:
{
  "isSoilHealthCard": false,
  "reason": "short 5-10 word description of what the image is"
}

Only if it IS a Soil Health Card or soil lab report, extract the printed values and return strictly valid JSON (no markdown):
{
  "isSoilHealthCard": true,
  "nitrogenKgHa": number or null,
  "phosphorusKgHa": number or null,
  "potassiumKgHa": number or null,
  "ph": number or null,
  "organicCarbonPct": number or null,
  "zincPpm": number or null
}`;
    for (const modelName of ['gemini-2.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.8-flash']) {
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: req.file.mimetype || 'image/jpeg', data: base64 } }] }],
              generationConfig: { temperature: 0.1, maxOutputTokens: 300 },
            }),
            signal: AbortSignal.timeout(20000),
          }
        );
        if (!resp.ok) continue;
        const data = await resp.json();
        const raw = (data?.candidates?.[0]?.content?.parts?.[0]?.text || '').replace(/```json|```/gi, '').trim();
        const jsonMatch = raw.match(/\{[\s\S]*\}/);
        const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw);
        const hasAnyValue = ['nitrogenKgHa', 'phosphorusKgHa', 'potassiumKgHa', 'ph', 'organicCarbonPct', 'zincPpm']
          .some((k) => parsed[k] !== null && parsed[k] !== undefined && !Number.isNaN(Number(parsed[k])));
        if (parsed.isSoilHealthCard === false || !hasAnyValue) {
          return res.status(400).json({
            success: false,
            isSoilHealthCard: false,
            message: 'Please upload a valid Government Soil Health Card (SHC) or soil lab report image. Other photos cannot be used to calculate NPK.',
          });
        }
        return res.json({ success: true, extracted: parsed });
      } catch (_) {
        continue;
      }
    }
    return res.status(422).json({ success: false, message: 'Could not read values from image. Please enter manually.' });
  } catch (err) {
    return res.status(422).json({ success: false, message: 'Could not read values from image. Please enter manually.' });
  }
};
