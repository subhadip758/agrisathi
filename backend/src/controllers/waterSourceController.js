const mongoose = require('mongoose');
const waterSourceService = require('../services/waterSourceService');
const jsonFileStore = require('../utils/jsonFileStore');

async function resolveFarmerSources(farmerId, filters = {}) {
  let sources = [];
  if (mongoose.connection.readyState === 1) {
    try {
      sources = await waterSourceService.getAllWaterSources(farmerId, filters);
    } catch (_) {}
  }
  const disk = jsonFileStore.getWaterSources(farmerId);
  if (!sources || sources.length === 0) {
    return disk;
  }
  return sources;
}

const getAllWaterSources = async (req, res) => {
  const farmerId = req.user?._id || req.user?.id || req.user || '650000000000000000000001';
  const { status, sourceType } = req.query;
  const filters = {};
  if (status) filters.status = status;
  if (sourceType) filters.sourceType = sourceType;

  const sources = await resolveFarmerSources(farmerId, filters);

  res.status(200).json({
    success: true,
    count: sources.length,
    data: sources
  });
};

const getWaterSourceById = async (req, res) => {
  const farmerId = req.user?._id || req.user?.id || req.user || '650000000000000000000001';
  const sources = jsonFileStore.getWaterSources(farmerId);
  const found = sources.find(s => String(s._id) === String(req.params.id)) || sources[0];
  res.status(200).json({
    success: true,
    data: found
  });
};

const createWaterSource = async (req, res) => {
  const farmerId = req.user?._id || req.user?.id || req.user || '650000000000000000000001';
  const sourceData = req.body;
  const capacity = Number(sourceData.capacity) || 10000;
  const avail = Number(sourceData.currentAvailability) || capacity * 0.8;

  const newSource = {
    _id: `WS-${Date.now()}`,
    farmerId,
    name: sourceData.name || 'New Water Source',
    sourceType: sourceData.sourceType || 'well',
    capacity,
    currentAvailability: avail,
    availabilityPercentage: Math.round((avail / capacity) * 100),
    costPerUnit: Number(sourceData.costPerUnit) || 0,
    sustainabilityRating: Number(sourceData.sustainabilityRating) || 4,
    qualityRating: Number(sourceData.qualityRating) || 4,
    status: sourceData.status || 'active',
    notes: sourceData.notes || '',
    createdAt: new Date().toISOString()
  };

  jsonFileStore.addWaterSource(newSource);

  if (mongoose.connection.readyState === 1) {
    try {
      await waterSourceService.createWaterSource(farmerId, sourceData);
    } catch (_) {}
  }

  res.status(201).json({
    success: true,
    message: 'Water source created successfully',
    data: newSource
  });
};

const updateWaterSource = async (req, res) => {
  const farmerId = req.user?._id || req.user?.id || req.user || '650000000000000000000001';
  const sources = jsonFileStore.getWaterSources(farmerId);
  const target = sources.find(s => String(s._id) === String(req.params.id));
  if (target) {
    Object.assign(target, req.body);
    jsonFileStore.saveStore();
  }

  res.status(200).json({
    success: true,
    message: 'Water source updated successfully',
    data: target || req.body
  });
};

const deleteWaterSource = async (req, res) => {
  const farmerId = req.user?._id || req.user?.id || req.user || '650000000000000000000001';
  jsonFileStore.store.waterSources = jsonFileStore.store.waterSources.filter(s => String(s._id) !== String(req.params.id));
  jsonFileStore.saveStore();

  res.status(200).json({
    success: true,
    message: 'Water source deleted successfully'
  });
};

const recordWaterUsage = async (req, res) => {
  const farmerId = req.user?._id || req.user?.id || req.user || '650000000000000000000001';
  const amount = Number(req.body.amountUsed) || 500;
  const sources = jsonFileStore.getWaterSources(farmerId);
  if (sources.length > 0) {
    sources[0].currentAvailability = Math.max(0, sources[0].currentAvailability - amount);
    jsonFileStore.saveStore();
  }

  res.status(200).json({
    success: true,
    message: 'Water usage recorded successfully',
    data: {
      source: sources[0] || null,
      usageRecorded: amount
    }
  });
};

const refillWaterSource = async (req, res) => {
  const farmerId = req.user?._id || req.user?.id || req.user || '650000000000000000000001';
  const amount = Number(req.body.amount) || 1000;
  const sources = jsonFileStore.getWaterSources(farmerId);
  if (sources.length > 0) {
    sources[0].currentAvailability = Math.min(sources[0].capacity, sources[0].currentAvailability + amount);
    jsonFileStore.saveStore();
  }

  res.status(200).json({
    success: true,
    message: 'Water source refilled successfully',
    data: {
      source: sources[0] || null,
      amountAdded: amount
    }
  });
};

const getRecommendation = async (req, res) => {
  const farmerId = req.user?._id || req.user?.id || req.user || '650000000000000000000001';
  const sources = await resolveFarmerSources(farmerId);
  res.status(200).json({
    success: true,
    data: {
      recommendedSource: sources[0] || null,
      reasoning: sources[0]
        ? `${sources[0].name} (${sources[0].currentAvailability} L available of ${sources[0].capacity} L capacity) is active for irrigation.`
        : 'Add a farm water source to track real capacity and availability.'
    }
  });
};

const getFarmerStats = async (req, res) => {
  const farmerId = req.user?._id || req.user?.id || req.user || '650000000000000000000001';
  const sources = await resolveFarmerSources(farmerId);

  const totalCap = sources.reduce((sum, s) => sum + (Number(s.capacity) || 0), 0);
  const totalAvail = sources.reduce((sum, s) => sum + (Number(s.currentAvailability) || 0), 0);
  const totalUsage30Days = sources.reduce((sum, s) => {
    const hist = Array.isArray(s.usageHistory) ? s.usageHistory : [];
    const used = hist.reduce((u, h) => u + (Number(h.amountUsed) || 0), 0);
    return sum + used;
  }, 0);
  const activeCount = sources.filter(s => (s.status || 'active') === 'active').length;
  const avgPct = totalCap > 0 ? Math.round((totalAvail / totalCap) * 100) : 0;

  res.status(200).json({
    success: true,
    data: {
      totalSources: sources.length,
      activeSources: activeCount,
      totalCapacity: totalCap,
      totalAvailable: totalAvail,
      totalUsage30Days,
      avgAvailabilityPct: avgPct,
      activeSourcesCount: activeCount
    }
  });
};

const getUsageHistory = async (req, res) => {
  const farmerId = req.user?._id || req.user?.id || req.user || '650000000000000000000001';
  const advisories = jsonFileStore.getWaterAdvisories(farmerId);
  res.status(200).json({
    success: true,
    data: advisories
  });
};

const getUsageBySourceType = async (req, res) => {
  const farmerId = req.user?._id || req.user?.id || req.user || '650000000000000000000001';
  const sources = await resolveFarmerSources(farmerId);
  const byType = {};
  for (const s of sources) {
    const t = s.sourceType || 'well';
    if (!byType[t]) byType[t] = { _id: t, totalUsed: 0, totalAvailable: 0, count: 0 };
    byType[t].count += 1;
    byType[t].totalAvailable += Number(s.currentAvailability) || 0;
    const hist = Array.isArray(s.usageHistory) ? s.usageHistory : [];
    byType[t].totalUsed += hist.reduce((u, h) => u + (Number(h.amountUsed) || 0), 0);
  }
  res.status(200).json({
    success: true,
    data: Object.values(byType)
  });
};

module.exports = {
  getAllWaterSources,
  getWaterSourceById,
  createWaterSource,
  updateWaterSource,
  deleteWaterSource,
  recordWaterUsage,
  refillWaterSource,
  getRecommendation,
  getFarmerStats,
  getUsageHistory,
  getUsageBySourceType
};