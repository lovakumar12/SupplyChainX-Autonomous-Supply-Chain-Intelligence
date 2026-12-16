// Distance scaling: 1 map grid unit ≈ 12 km across regional EV corridor
const KM_PER_UNIT = 12;
const AVG_SPEED_KMH = 68;
const FUEL_COST_PER_KM = 1.45;

export function euclideanDistanceKm(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.round(Math.sqrt(dx * dx + dy * dy) * KM_PER_UNIT * 10) / 10;
}

export function routeDistanceKm(depot, stops) {
  if (!stops || stops.length === 0) return 0;
  let total = euclideanDistanceKm(depot, stops[0]);
  for (let i = 0; i < stops.length - 1; i++) {
    total += euclideanDistanceKm(stops[i], stops[i + 1]);
  }
  total += euclideanDistanceKm(stops[stops.length - 1], depot);
  return Math.round(total * 10) / 10;
}

function twoOptOptimize(depot, routeStops) {
  if (routeStops.length < 3) return [...routeStops];
  let best = [...routeStops];
  let bestDist = routeDistanceKm(depot, best);
  let improved = true;
  let guard = 0;

  while (improved && guard < 100) {
    improved = false;
    guard++;
    for (let i = 0; i < best.length - 1; i++) {
      for (let k = i + 1; k < best.length; k++) {
        const candidate = [
          ...best.slice(0, i),
          ...best.slice(i, k + 1).reverse(),
          ...best.slice(k + 1)
        ];
        const dist = routeDistanceKm(depot, candidate);
        if (dist + 0.05 < bestDist) {
          best = candidate;
          bestDist = dist;
          improved = true;
        }
      }
    }
  }
  return best;
}

function splitIntoCapacityBatches(stops, truckCapacity = 8) {
  const batches = [];
  let current = [];
  let load = 0;

  for (const stop of stops) {
    const qty = Math.max(1, stop.quantity || 1);
    if (load + qty > truckCapacity && current.length > 0) {
      batches.push(current);
      current = [];
      load = 0;
    }
    current.push(stop);
    load += qty;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

/**
 * Solves a Capacitated Vehicle Routing Problem (CVRP) comparing naive arrival order
 * against Nearest-Neighbor + 2-opt optimization.
 */
export function optimizeDeliveryRoutes({
  depot,
  stops,
  truckCapacity = 8,
  trafficDelayFactor = 1.0,
  weatherStormSeverity = 0.0
}) {
  if (!stops || stops.length === 0) {
    return {
      stopCount: 0,
      naive: { totalDistanceKm: 0, estimatedHours: 0, fuelCostUsd: 0, trips: [] },
      optimized: { totalDistanceKm: 0, estimatedHours: 0, fuelCostUsd: 0, trips: [] },
      savings: { distanceKm: 0, distancePct: 0, fuelCostUsd: 0 }
    };
  }

  const speedPenalty = trafficDelayFactor * (1 + weatherStormSeverity * 0.45);
  const effectiveSpeed = Math.max(25, AVG_SPEED_KMH / speedPenalty);

  // 1. Naive arrival-order batches
  const naiveBatches = splitIntoCapacityBatches(stops, truckCapacity);
  const naiveTrips = naiveBatches.map((batch, idx) => {
    const distanceKm = routeDistanceKm(depot, batch);
    return {
      tripId: `NAIVE-TRIP-${idx + 1}`,
      loadUnits: batch.reduce((sum, s) => sum + (s.quantity || 1), 0),
      distanceKm,
      estimatedHours: Math.round((distanceKm / effectiveSpeed) * 10) / 10,
      stops: batch
    };
  });

  // 2. Nearest-neighbor clustering + 2-opt per capacity batch
  const remaining = [...stops];
  const orderedGreedy = [];
  let cursor = depot;
  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = euclideanDistanceKm(cursor, remaining[i]);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const [chosen] = remaining.splice(bestIdx, 1);
    orderedGreedy.push(chosen);
    cursor = chosen;
  }

  const optBatches = splitIntoCapacityBatches(orderedGreedy, truckCapacity);
  const optimizedTrips = optBatches.map((batch, idx) => {
    const polished = twoOptOptimize(depot, batch);
    const distanceKm = routeDistanceKm(depot, polished);
    return {
      tripId: `OPT-TRIP-${idx + 1}`,
      loadUnits: polished.reduce((sum, s) => sum + (s.quantity || 1), 0),
      distanceKm,
      estimatedHours: Math.round((distanceKm / effectiveSpeed) * 10) / 10,
      stops: polished
    };
  });

  const naiveDist = Math.round(naiveTrips.reduce((s, t) => s + t.distanceKm, 0) * 10) / 10;
  const optDist = Math.round(optimizedTrips.reduce((s, t) => s + t.distanceKm, 0) * 10) / 10;
  const savedKm = Math.max(0, Math.round((naiveDist - optDist) * 10) / 10);
  const savedPct = naiveDist > 0 ? Math.round((savedKm / naiveDist) * 1000) / 10 : 0;

  return {
    stopCount: stops.length,
    truckCapacity,
    effectiveSpeedKmh: Math.round(effectiveSpeed * 10) / 10,
    naive: {
      totalDistanceKm: naiveDist,
      estimatedHours: Math.round((naiveDist / effectiveSpeed) * 10) / 10,
      fuelCostUsd: Math.round(naiveDist * FUEL_COST_PER_KM),
      trips: naiveTrips
    },
    optimized: {
      totalDistanceKm: optDist,
      estimatedHours: Math.round((optDist / effectiveSpeed) * 10) / 10,
      fuelCostUsd: Math.round(optDist * FUEL_COST_PER_KM),
      trips: optimizedTrips
    },
    savings: {
      distanceKm: savedKm,
      distancePct: savedPct,
      fuelCostUsd: Math.round(savedKm * FUEL_COST_PER_KM)
    }
  };
}
