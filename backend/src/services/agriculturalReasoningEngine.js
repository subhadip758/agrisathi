/**
 * Agricultural Reasoning Engine for AgriSathi V3
 * Combines evidence from FarmContextOrchestrator and LanguageService.
 * Strictly distinguishes: Observed Facts, Model Inferences, Recommendations, and Missing Data.
 */
class AgriculturalReasoningEngine {
  buildReasoningPackage(question, farmerContext, selectedContext, langObj) {
    const observations = [];
    const inferences = [];
    const recommendations = [];
    const missingData = selectedContext.missingData || [];

    // Process Soil Evidence
    if (farmerContext.soil.hasData && farmerContext.soil.pH) {
      const ph = farmerContext.soil.pH.value;
      observations.push(`Observed Soil pH is ${ph} (${farmerContext.soil.pH.source}).`);
      if (ph < 5.5) {
        inferences.push('Soil is acidic, which may limit phosphorus and magnesium availability to crops.');
        recommendations.push('Apply agricultural lime (calcium carbonate) according to soil test recommendations.');
      } else if (ph > 7.5) {
        inferences.push('Soil is alkaline, which may reduce availability of iron, zinc, and manganese.');
        recommendations.push('Apply agricultural gypsum or elemental sulfur to gradually lower soil pH.');
      } else {
        inferences.push('Soil pH is optimal (6.0 - 7.2) for most agricultural crops.');
      }
    }

    // Process Weather & Irrigation Evidence
    if (farmerContext.weather.hasData) {
      const temp = farmerContext.weather.temperature.value;
      const humidity = farmerContext.weather.humidity.value;
      const rain = farmerContext.weather.rainfallForecast.value;
      observations.push(`Current local weather: Temperature ${temp}°C, Humidity ${humidity}%, Forecast 7-day Rainfall ${rain}mm.`);

      if (rain > 20) {
        inferences.push('Significant rainfall is forecasted in the next 7 days.');
        recommendations.push('Delay unnecessary irrigation to prevent waterlogging and nitrogen leaching.');
      } else if (humidity > 80 && temp >= 22 && temp <= 30) {
        inferences.push('High atmospheric humidity combined with warm temperatures creates favorable conditions for fungal foliar pathogens.');
        recommendations.push('Avoid overhead sprinkler irrigation; ensure adequate field drainage.');
      }
    }

    const isAnswerable = true;

    return {
      question,
      language: langObj.language,
      isAnswerable,
      observations,
      inferences,
      recommendations,
      missingData,
      confidence: missingData.length > 0 ? 0.82 : 0.94
    };
  }
}

module.exports = new AgriculturalReasoningEngine();
