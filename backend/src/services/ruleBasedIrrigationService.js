const mongoose = require('mongoose');
const RuleBasedIrrigation = require('../models/RuleBasedIrrigation');
const jsonFileStore = require('../utils/jsonFileStore');
const {
  getCropInfo,
  calculateStageWaterFactor,
  calculateSoilWaterFactor,
  calculateSeasonWaterFactor,
  calculateMoistureDeficit,
  determineIrrigationUrgency,
  calculateWaterQuantity,
  calculateIrrigationFrequency,
  determineBestIrrigationTimes,
  calculateWeeklyWaterNeed,
  generateNextIrrigationDate
} = require('../utils/cropWaterDatabase');

async function generateRuleBasedSchedule(userId, inputData) {
  try {
    const validUserId = userId || '650000000000000000000001';
    const cropInfo = getCropInfo(inputData.cropType);
    const stageFactor = calculateStageWaterFactor(cropInfo, inputData.cropStage);
    const soilFactor = calculateSoilWaterFactor(inputData.soilType);
    const seasonFactor = calculateSeasonWaterFactor(inputData.season);
    const moistureDeficit = calculateMoistureDeficit(cropInfo.targetSoilMoisture, inputData.currentSoilMoisture);

    const adjustmentFactor = stageFactor * soilFactor * seasonFactor;

    const irrigationNeed = determineIrrigationUrgency(
      moistureDeficit,
      inputData.temperature,
      inputData.humidity,
      adjustmentFactor
    );

    const irrigationAmount = calculateWaterQuantity(
      cropInfo.baseWaterNeed,
      inputData.farmSize,
      adjustmentFactor
    );

    const frequency = calculateIrrigationFrequency(
      inputData.soilType,
      inputData.currentSoilMoisture,
      irrigationNeed.urgency
    );

    const irrigationTimes = determineBestIrrigationTimes(
      inputData.season,
      inputData.temperature
    );

    const weeklyTotal = calculateWeeklyWaterNeed(
      irrigationAmount.waterQuantity,
      frequency
    );

    const nextIrrigationDate = generateNextIrrigationDate(
      irrigationNeed.urgency,
      frequency
    );

    const scheduleId = `IRR-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const scheduleData = {
      _id: scheduleId,
      scheduleId,
      userId: validUserId,
      farmDetails: {
        farmSize: Number(inputData.farmSize),
        cropType: inputData.cropType,
        soilType: inputData.soilType,
        cropStage: inputData.cropStage,
        season: inputData.season
      },
      environmentalConditions: {
        currentSoilMoisture: Number(inputData.currentSoilMoisture),
        targetSoilMoisture: cropInfo.targetSoilMoisture,
        moistureDeficit,
        temperature: Number(inputData.temperature),
        humidity: Number(inputData.humidity)
      },
      irrigationSchedule: {
        urgency: irrigationNeed.urgency,
        recommendedAction: irrigationNeed.action,
        waterQuantity: irrigationAmount.waterQuantity,
        waterUnit: irrigationAmount.unit,
        frequency,
        duration: irrigationAmount.duration,
        durationUnit: 'minutes',
        bestIrrigationTimes: irrigationTimes,
        weeklyWaterNeed: weeklyTotal,
        nextIrrigationDate
      },
      ruleEngineCalculations: {
        baseWaterNeed: cropInfo.baseWaterNeed,
        stageFactor,
        soilFactor,
        seasonFactor,
        adjustmentFactor,
        rawCalculatedNeed: irrigationNeed.rawNeed
      },
      isActive: true,
      createdAt: new Date().toISOString()
    };

    // Save to disk store permanently
    jsonFileStore.addIrrigationSchedule(scheduleData);

    if (mongoose.connection.readyState === 1) {
      try {
        const { _id, ...mongoPayload } = scheduleData;
        const scheduleDoc = new RuleBasedIrrigation(mongoPayload);
        await scheduleDoc.save();
      } catch (dbErr) {
        console.warn('Irrigation DB save warning:', dbErr.message);
      }
    }

    return {
      schedule: scheduleData,
      summary: {
        crop: inputData.cropType,
        stage: inputData.cropStage,
        urgency: irrigationNeed.urgency,
        frequency,
        waterPerSession: `${irrigationAmount.waterQuantity} liters`,
        durationPerSession: `${irrigationAmount.duration} minutes`,
        weeklyTotal: `${weeklyTotal} liters`,
        bestTimes: irrigationTimes.join(', ')
      }
    };

  } catch (error) {
    console.error('Error generating rule-based schedule:', error);
    throw error;
  }
}

function generateIrrigationAdvice(irrigationNeed, cropInfo, stageInfo) {
  let advice = '';
  if (irrigationNeed.urgency === 'Critical') {
    advice = `🚨 URGENT: Immediate irrigation required! Your crop is experiencing severe water stress. `;
  } else if (irrigationNeed.urgency === 'High') {
    advice = `⚠️ Irrigation needed soon. Soil moisture is below optimal levels. `;
  } else if (irrigationNeed.urgency === 'Medium') {
    advice = `💧 Irrigation recommended to maintain optimal moisture. `;
  } else {
    advice = `✅ Soil moisture is adequate. Continue monitoring. `;
  }
  return advice;
}

async function getUserSchedules(userId, filters = {}) {
  const validUserId = userId || '650000000000000000000001';
  const diskSchedules = jsonFileStore.getIrrigationSchedules(validUserId);
  let dbSchedules = [];

  if (mongoose.connection.readyState === 1) {
    try {
      const query = { userId: validUserId, ...filters };
      dbSchedules = await RuleBasedIrrigation.find(query).sort({ createdAt: -1 }).limit(50).lean();
    } catch (_) {}
  }

  // Merge and deduplicate cleanly by scheduleId || _id so schedule count never fluctuates
  const seen = new Set();
  const merged = [];
  for (const item of [...diskSchedules, ...dbSchedules]) {
    if (filters.isActive === true && item.isActive === false) continue;
    if (filters['farmDetails.cropType'] && item.farmDetails?.cropType !== filters['farmDetails.cropType']) continue;
    const key = String(item.scheduleId || item._id);
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(item);
    }
  }
  merged.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  return merged;
}

async function getActiveSchedule(userId) {
  const schedules = await getUserSchedules(userId, { isActive: true });
  return schedules[0] || null;
}

async function deactivateSchedule(scheduleId, userId) {
  const validUserId = userId || '650000000000000000000001';
  jsonFileStore.store.irrigationSchedules = jsonFileStore.store.irrigationSchedules.filter(
    (s) => String(s._id) !== String(scheduleId) && String(s.scheduleId) !== String(scheduleId)
  );
  jsonFileStore.saveStore();

  if (mongoose.connection.readyState === 1) {
    try {
      const orConds = [{ scheduleId: String(scheduleId) }];
      if (mongoose.Types.ObjectId.isValid(scheduleId)) {
        orConds.push({ _id: scheduleId });
      }
      await RuleBasedIrrigation.deleteMany({ userId: validUserId, $or: orConds });
    } catch (_) {}
  }
  return { success: true };
}

async function updateScheduleConditions(scheduleId, userId, newConditions) {
  return { success: true };
}

module.exports = {
  generateRuleBasedSchedule,
  getUserSchedules,
  getActiveSchedule,
  deactivateSchedule,
  updateScheduleConditions
};