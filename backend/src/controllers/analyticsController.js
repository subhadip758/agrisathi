const mongoose = require('mongoose');
const IrrigationSchedule = require('../models/IrrigationSchedule');
const SoilAnalysis = require('../models/SoilAnalysis');

/**
 * Analytics Controller for AgriSathi V3
 * STRICT ZERO-FAKE-DATA POLICY: Queries real database records only.
 * If no real telemetry/records exist, explicitly returns hasData: false without fabricating Math.random() values.
 */

const getWaterUsageAnalytics = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    const userId = req.user.id || req.user._id;

    if (!startDate || !endDate) {
      return res.status(400).json({
        success: false,
        message: 'Start date and end date are required'
      });
    }

    const start = new Date(startDate);
    const end = new Date(endDate);

    let records = [];
    if (mongoose.connection.readyState === 1) {
      records = await IrrigationSchedule.find({
        userId,
        createdAt: { $gte: start, $lte: end }
      }).lean();
    }

    if (!records || records.length === 0) {
      return res.json({
        success: true,
        hasData: false,
        status: 'INSUFFICIENT_DATA',
        message: 'No recorded irrigation water usage data found for the selected period.',
        data: null
      });
    }

    const dailyData = records.map(r => ({
      date: new Date(r.createdAt).toISOString().split('T')[0],
      usage: r.waterAmount || 0,
      crop: r.cropType || 'Crop',
      duration: `${r.duration || 1} hours`
    }));

    const totalUsage = dailyData.reduce((sum, d) => sum + d.usage, 0);
    const days = Math.max(1, dailyData.length);
    const averageDaily = totalUsage / days;

    res.json({
      success: true,
      hasData: true,
      data: {
        totalUsage: parseFloat(totalUsage.toFixed(2)),
        averageDaily: parseFloat(averageDaily.toFixed(2)),
        period: { startDate, endDate, days },
        dailyData
      }
    });
  } catch (error) {
    console.error('Water analytics error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching water usage analytics'
    });
  }
};

const getIrrigationHistory = async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;
    let records = [];
    if (mongoose.connection.readyState === 1) {
      records = await IrrigationSchedule.find({ userId }).sort({ createdAt: -1 }).limit(30).lean();
    }

    if (!records || records.length === 0) {
      return res.json({
        success: true,
        hasData: false,
        status: 'INSUFFICIENT_DATA',
        message: 'No real irrigation history records found.',
        data: []
      });
    }

    const history = records.map(r => ({
      date: new Date(r.createdAt).toISOString(),
      usage: r.waterAmount || 0,
      crop: r.cropType || 'Crop',
      duration: `${r.duration || 1} hours`,
      method: r.method || 'Drip'
    }));

    res.json({
      success: true,
      hasData: true,
      data: history
    });
  } catch (error) {
    console.error('Irrigation history error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching irrigation history'
    });
  }
};

const getSoilMoisture = async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;
    let soilDoc = null;
    if (mongoose.connection.readyState === 1) {
      soilDoc = await SoilAnalysis.findOne({ userId }).sort({ createdAt: -1 }).lean();
    }

    if (!soilDoc || !soilDoc.soilProperties || !soilDoc.soilProperties.moisture) {
      return res.json({
        success: true,
        hasData: false,
        status: 'INSUFFICIENT_DATA',
        message: 'No recorded soil moisture sensor reading available.',
        data: null
      });
    }

    const current = soilDoc.soilProperties.moisture.value;
    res.json({
      success: true,
      hasData: true,
      data: {
        current: parseFloat(current),
        optimal: { min: 40, max: 60 },
        status: current >= 40 && current <= 60 ? 'optimal' : 'attention',
        lastUpdated: soilDoc.createdAt
      }
    });
  } catch (error) {
    console.error('Soil moisture error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching soil moisture data'
    });
  }
};

module.exports = {
  getWaterUsageAnalytics,
  getIrrigationHistory,
  getSoilMoisture
};