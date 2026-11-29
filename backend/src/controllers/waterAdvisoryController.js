const mongoose = require('mongoose');
const { generateWaterAdvisory } = require('../services/waterAdvisoryRules');
const jsonFileStore = require('../utils/jsonFileStore');

/**
 * Get water advisory based on farmer inputs
 * POST /api/v1/water/advisory
 */
const getWaterAdvisory = async (req, res) => {
  try {
    const validUserId = req.user?._id || req.user?.id || req.user || '650000000000000000000001';

    const {
      cropType,
      cropStage,
      soilTexture,
      waterDrainage,
      soilMoisture,
      temperature,
      rainfall
    } = req.body;

    // Validate required fields
    const requiredFields = [
      'cropType', 'cropStage', 'soilTexture', 
      'waterDrainage', 'soilMoisture', 'temperature', 'rainfall'
    ];

    const missingFields = requiredFields.filter(
      field => req.body[field] === undefined || req.body[field] === null || req.body[field] === ''
    );
    
    if (missingFields.length > 0) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields',
        missingFields,
        message: 'Please provide all farmer inputs'
      });
    }

    // Generate authentic FAO-56 / ICAR rule-based water advisory (without inflating WaterSource inventory)
    const advisory = generateWaterAdvisory(req.body);
    const normalizedPayload = {
      ...advisory,
      decision: advisory.irrigationDecision,
      title: advisory.irrigationDecision,
      recommendation: advisory.farmerMessage,
      nextWatering: advisory.bestTime,
      urgency: advisory.waterQuantity,
    };

    try {
      jsonFileStore.addWaterAdvisory({
        farmerId: validUserId,
        inputs: req.body,
        advisory: normalizedPayload,
      });
    } catch (_) {}

    return res.status(200).json({
      success: true,
      data: normalizedPayload,
      message: 'Water advisory generated successfully'
    });

  } catch (error) {
    console.error('Error in getWaterAdvisory:', error);
    
    return res.status(500).json({
      success: false,
      error: 'Server error',
      message: 'Failed to generate water advisory. Please try again.',
      details: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

const getChartData = async (req, res) => {
  try {
    const {
      cropType,
      cropStage,
      soilMoisture,
      soilTexture,
      temperature
    } = req.query;

    if (!cropType || !cropStage) {
      return res.status(400).json({
        success: false,
        error: 'Missing crop information',
        message: 'Please provide cropType and cropStage'
      });
    }

    const inputs = {
      cropType,
      cropStage,
      soilTexture: soilTexture || 'loam',
      waterDrainage: 'normal',
      soilMoisture: soilMoisture || 'slightly_moist',
      temperature: parseInt(temperature) || 25,
      rainfall: 'none'
    };

    const advisory = generateWaterAdvisory(inputs);

    return res.status(200).json({
      success: true,
      data: {
        charts: advisory.charts
      },
      message: 'Chart data generated successfully'
    });

  } catch (error) {
    console.error('Error in getChartData:', error);
    return res.status(500).json({
      success: false,
      error: 'Server error',
      message: 'Failed to generate chart data'
    });
  }
};

module.exports = {
  getWaterAdvisory,
  getChartData
};