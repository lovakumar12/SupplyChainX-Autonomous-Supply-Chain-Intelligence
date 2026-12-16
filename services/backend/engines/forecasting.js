/**
 * Holt-Winters inspired Seasonal Double Exponential Smoothing + Day-of-Week Multiplicative Forecast
 * with BOM component demand explosion.
 */

function mean(arr) {
  if (!arr.length) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function stdDev(arr) {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  const variance = arr.reduce((sum, v) => sum + (v - m) ** 2, 0) / (arr.length - 1);
  return Math.sqrt(variance);
}

function computeSeasonalFactors(series, dates) {
  const buckets = Array.from({ length: 7 }, () => []);
  const overall = mean(series) || 1;
  for (let i = 0; i < series.length; i++) {
    const dow = new Date(`${dates[i]}T00:00:00Z`).getUTCDay();
    buckets[dow].push(series[i] / overall);
  }
  return buckets.map((b) => (b.length ? mean(b) : 1.0));
}

function fitHolt(deseasonalized, alpha = 0.28, beta = 0.08) {
  if (deseasonalized.length === 0) return { level: 0, trend: 0, fitted: [] };
  let level = deseasonalized[0];
  let trend = deseasonalized.length > 1 ? deseasonalized[1] - deseasonalized[0] : 0;
  const fitted = [level];

  for (let i = 1; i < deseasonalized.length; i++) {
    const prevLevel = level;
    level = alpha * deseasonalized[i] + (1 - alpha) * (level + trend);
    trend = beta * (level - prevLevel) + (1 - beta) * trend;
    fitted.push(level + trend);
  }
  return { level, trend, fitted };
}

export function forecastEvModel(demandHistory, modelSku, horizonDays = 14) {
  const dates = demandHistory.map((d) => d.date);
  const series = demandHistory.map((d) => Number(d[modelSku] || 0));
  const seasonalFactors = computeSeasonalFactors(series, dates);

  const deseasonalized = series.map((val, i) => {
    const dow = new Date(`${dates[i]}T00:00:00Z`).getUTCDay();
    return val / (seasonalFactors[dow] || 1);
  });

  // 14-day holdout backtest for MAPE
  const splitIdx = Math.max(30, series.length - 14);
  const trainHolt = fitHolt(deseasonalized.slice(0, splitIdx));
  const residuals = [];
  let mapeSum = 0;
  let mapeCount = 0;

  for (let i = splitIdx; i < series.length; i++) {
    const step = i - splitIdx + 1;
    const dow = new Date(`${dates[i]}T00:00:00Z`).getUTCDay();
    const pred = Math.max(0.5, (trainHolt.level + step * trainHolt.trend) * seasonalFactors[dow]);
    const actual = series[i];
    residuals.push(actual - pred);
    if (actual > 0) {
      mapeSum += Math.abs(actual - pred) / actual;
      mapeCount++;
    }
  }

  const fullHolt = fitHolt(deseasonalized);
  const errStd = Math.max(0.8, stdDev(residuals));
  const lastDate = new Date(`${dates[dates.length - 1]}T00:00:00Z`);

  const predictions = [];
  for (let h = 1; h <= horizonDays; h++) {
    const dt = new Date(lastDate.getTime() + h * 86400000);
    const dow = dt.getUTCDay();
    const point = Math.max(1, (fullHolt.level + h * fullHolt.trend) * seasonalFactors[dow]);
    const ciWidth = 1.645 * errStd * Math.sqrt(1 + h * 0.04);
    predictions.push({
      date: dt.toISOString().slice(0, 10),
      predicted: Math.round(point * 10) / 10,
      lower90: Math.max(0, Math.round((point - ciWidth) * 10) / 10),
      upper90: Math.round((point + ciWidth) * 10) / 10
    });
  }

  const avgDaily = mean(predictions.map((p) => p.predicted));
  return {
    modelSku,
    mapePct: mapeCount ? Math.round((mapeSum / mapeCount) * 1000) / 10 : 12.0,
    avgDailyForecast: Math.round(avgDaily * 10) / 10,
    totalHorizonForecast: Math.round(predictions.reduce((s, p) => s + p.predicted, 0)),
    residualStd: Math.round(errStd * 100) / 100,
    recentHistory: demandHistory.slice(-21).map((d) => ({ date: d.date, actual: d[modelSku] })),
    predictions
  };
}

export function generateFullDemandForecast({ demandHistory, evModels, horizonDays = 14, surgeMultiplier = 1.0 }) {
  const modelForecasts = {};
  for (const model of evModels) {
    const fc = forecastEvModel(demandHistory, model.sku, horizonDays);
    if (surgeMultiplier !== 1.0) {
      fc.avgDailyForecast = Math.round(fc.avgDailyForecast * surgeMultiplier * 10) / 10;
      fc.totalHorizonForecast = Math.round(fc.totalHorizonForecast * surgeMultiplier);
      fc.predictions = fc.predictions.map((p) => ({
        ...p,
        predicted: Math.round(p.predicted * surgeMultiplier * 10) / 10,
        lower90: Math.round(p.lower90 * surgeMultiplier * 10) / 10,
        upper90: Math.round(p.upper90 * surgeMultiplier * 10) / 10
      }));
    }
    modelForecasts[model.sku] = fc;
  }

  // Explode EV demand through each vehicle's BOM into component daily burn rates
  const componentDemand = {};
  for (const model of evModels) {
    const fc = modelForecasts[model.sku];
    for (const [compSku, qtyPerVehicle] of Object.entries(model.bom)) {
      if (!componentDemand[compSku]) {
        componentDemand[compSku] = { dailyBurn: 0, dailyVariance: 0 };
      }
      componentDemand[compSku].dailyBurn += fc.avgDailyForecast * qtyPerVehicle;
      componentDemand[compSku].dailyVariance += (fc.residualStd * qtyPerVehicle) ** 2;
    }
  }

  for (const sku of Object.keys(componentDemand)) {
    componentDemand[sku].dailyBurn = Math.round(componentDemand[sku].dailyBurn * 10) / 10;
    componentDemand[sku].dailyStd = Math.round(Math.sqrt(componentDemand[sku].dailyVariance) * 10) / 10;
  }

  return {
    horizonDays,
    surgeMultiplier,
    modelForecasts,
    componentDemand
  };
}
