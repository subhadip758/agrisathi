/**
 * Context Relevance Selector for AgriSathi V3
 * Filters farm context to send ONLY question-relevant evidence to the AI reasoning engine.
 */
class ContextRelevanceSelector {
  selectRelevantContext(fullContext, intent = 'general', question = '') {
    const q = (question || '').toLowerCase();

    // Determine Intent Category
    let category = intent;
    if (q.includes('water') || q.includes('irrigate') || q.includes('jol') || q.includes('paani') || q.includes('sinchai') || q.includes('sech')) {
      category = 'irrigation';
    } else if (q.includes('yield') || q.includes('harvest') || q.includes('production') || q.includes('fashol')) {
      category = 'yield';
    } else if (q.includes('soil') || q.includes('ph') || q.includes('npk') || q.includes('nitrogen') || q.includes('mati') || q.includes('mitti')) {
      category = 'soil';
    }

    const filtered = {
      category,
      relevantEvidence: [],
      missingData: []
    };

    switch (category) {
      case 'irrigation':
        if (fullContext.soil.hasData && fullContext.soil.soilMoisture) {
          filtered.relevantEvidence.push(`Soil Moisture: ${fullContext.soil.soilMoisture.value}% (${fullContext.soil.soilMoisture.source})`);
        } else {
          filtered.missingData.push('soilMoisture');
        }
        if (fullContext.weather.hasData) {
          filtered.relevantEvidence.push(`7-Day Forecast Rainfall: ${fullContext.weather.rainfallForecast.value}mm`);
          filtered.relevantEvidence.push(`Avg Temp: ${fullContext.weather.temperature.value}°C, Humidity: ${fullContext.weather.humidity.value}%`);
        } else {
          filtered.missingData.push('weatherForecast');
        }
        if (fullContext.irrigation.hasData) {
          filtered.relevantEvidence.push(`Irrigation Method: ${fullContext.irrigation.method}`);
        }
        break;

      case 'yield':
        if (fullContext.yield.hasData) {
          filtered.relevantEvidence.push(`Predicted Yield (${fullContext.yield.predictionMode}): ${fullContext.yield.predictedYield.value} ${fullContext.yield.predictedYield.unit}`);
        } else {
          filtered.missingData.push('yieldPrediction');
        }
        if (fullContext.soil.hasData) {
          filtered.relevantEvidence.push(`Soil Health: ${fullContext.soil.healthClass}`);
        }
        break;

      case 'soil':
        if (fullContext.soil.hasData) {
          if (fullContext.soil.pH) filtered.relevantEvidence.push(`Soil pH: ${fullContext.soil.pH.value}`);
          if (fullContext.soil.nitrogen) filtered.relevantEvidence.push(`Nitrogen Level: ${fullContext.soil.nitrogen.value}`);
          if (fullContext.soil.phosphorus) filtered.relevantEvidence.push(`Phosphorus Level: ${fullContext.soil.phosphorus.value}`);
          if (fullContext.soil.potassium) filtered.relevantEvidence.push(`Potassium Level: ${fullContext.soil.potassium.value}`);
        } else {
          filtered.missingData.push('soilAnalysisRecord');
        }
        break;

      default:
        // General query — include high-level summary if available
        if (fullContext.soil.hasData && fullContext.soil.pH) {
          filtered.relevantEvidence.push(`Soil pH: ${fullContext.soil.pH.value}`);
        }
        if (fullContext.weather.hasData) {
          filtered.relevantEvidence.push(`Local Weather: ${fullContext.weather.temperature.value}°C, ${fullContext.weather.humidity.value}% Humidity`);
        }
        break;
    }

    return filtered;
  }
}

module.exports = new ContextRelevanceSelector();
