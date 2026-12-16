const ORDERING_COST_USD = 450;

/**
 * Computes supplier performance score (0-100) and dynamic lead time factoring in external risks.
 */
export function evaluateSuppliers(suppliers, externalSignals) {
  const portRisk = externalSignals.portCongestionIndex || 0;
  const chipRisk = externalSignals.semiconductorRiskIndex || 0;

  return suppliers.map((sup) => {
    const onTimeRate = sup.shipmentsTotal > 0 ? sup.shipmentsOnTime / sup.shipmentsTotal : 0.9;
    const defectPenalty = Math.min(1, sup.defectRate / 0.04); // 4% defect -> max penalty
    const variancePenalty = Math.min(1, sup.leadTimeStdDays / 4.0);
    const priceScore = Math.max(0, 1 - (sup.priceMultiplier - 1) * 3);

    let externalPenalty = 0;
    let effectiveLeadTimeDays = sup.leadTimeDays;
    const isSemiconductor = sup.id === 'SUP-SILICON';
    const isPortBound = sup.id === 'SUP-APEX';

    if (isPortBound && portRisk > 0.5) {
      externalPenalty += (portRisk - 0.5) * 28;
      effectiveLeadTimeDays += Math.round(portRisk * 4);
    }
    if (isSemiconductor && chipRisk > 0.55) {
      externalPenalty += (chipRisk - 0.55) * 35;
      effectiveLeadTimeDays += Math.round(chipRisk * 5);
    }

    const rawScore =
      onTimeRate * 50 +
      (1 - defectPenalty) * 25 +
      (1 - variancePenalty) * 15 +
      priceScore * 10 -
      externalPenalty;

    const score = Math.max(25, Math.min(99, Math.round(rawScore)));
    const riskTier = score >= 84 ? 'LOW' : score >= 70 ? 'MEDIUM' : 'HIGH';

    return {
      ...sup,
      onTimePct: Math.round(onTimeRate * 1000) / 10,
      defectPct: Math.round(sup.defectRate * 1000) / 10,
      effectiveLeadTimeDays,
      score,
      riskTier
    };
  });
}

/**
 * Predicts stock shortages and calculates optimal procurement quantities using EOQ,
 * Safety Stock (SOP-03 z-score scaling), MOQ rounding, and dual-source splitting.
 */
export function analyzeInventoryAndProcurement({
  components,
  componentDemand,
  evaluatedSuppliers,
  externalSignals,
  activePurchaseOrders = []
}) {
  const chipRisk = externalSignals.semiconductorRiskIndex || 0;
  const portRisk = externalSignals.portCongestionIndex || 0;
  const serviceZ = chipRisk > 0.65 ? 2.33 : 1.65; // SOP-03 escalation from 95% to 99%

  const supplierMap = new Map(evaluatedSuppliers.map((s) => [s.id, s]));

  const assessments = components.map((comp) => {
    const demand = componentDemand[comp.sku] || { dailyBurn: 4, dailyStd: 1.2 };
    const primary = supplierMap.get(comp.primarySupplierId);
    const secondary = comp.secondarySupplierId ? supplierMap.get(comp.secondarySupplierId) : null;

    const inTransitQty = activePurchaseOrders
      .filter((po) => po.sku === comp.sku && (po.status === 'IN_TRANSIT' || po.status === 'APPROVED'))
      .reduce((sum, po) => sum + po.quantity, 0);

    const effectiveStock = comp.stock + inTransitQty;
    const daysOfCover = demand.dailyBurn > 0 ? Math.round((comp.stock / demand.dailyBurn) * 10) / 10 : 99;
    const effectiveDaysOfCover = demand.dailyBurn > 0 ? Math.round((effectiveStock / demand.dailyBurn) * 10) / 10 : 99;

    const leadTime = primary ? primary.effectiveLeadTimeDays : 7;
    const safetyStock = Math.ceil(serviceZ * demand.dailyStd * Math.sqrt(Math.max(1, leadTime)));
    const reorderPoint = Math.ceil(demand.dailyBurn * leadTime + safetyStock);

    // SOP-01 Critical rule: flag when daysOfCover <= leadTime + 3
    let status = 'HEALTHY';
    if (daysOfCover <= 3.5 || comp.stock < safetyStock) {
      status = 'CRITICAL';
    } else if (effectiveDaysOfCover <= leadTime + 3 || effectiveStock <= reorderPoint) {
      status = 'WARNING';
    }

    // EOQ calculation
    const annualDemand = demand.dailyBurn * 365;
    const annualHolding = Math.max(1, comp.holdingCostPerDay * 365);
    const rawEoq = Math.sqrt((2 * annualDemand * ORDERING_COST_USD) / annualHolding);
    const availableSpace = Math.max(0, Math.floor(comp.maxCapacity * 0.85) - comp.stock);

    // Decide primary vs dual-source split per Contract Clauses 1.4 & 4.2
    let recommendedPrimaryQty = 0;
    let recommendedSecondaryQty = 0;
    let splitReason = 'Primary supplier SLA healthy.';

    if (status !== 'HEALTHY') {
      const targetOrder = Math.max(rawEoq, reorderPoint + demand.dailyBurn * 5 - effectiveStock);
      const cappedOrder = Math.max(primary?.moq || 20, Math.min(availableSpace || 80, Math.round(targetOrder)));
      const moq = primary?.moq || 20;
      const totalRounded = Math.ceil(cappedOrder / 5) * 5;

      const shouldDualSource =
        secondary &&
        primary &&
        (primary.score < 80 ||
          (comp.category === 'Energy Storage' && portRisk > 0.6) ||
          (comp.category === 'Semiconductors' && chipRisk > 0.65));

      if (shouldDualSource) {
        const secShare = primary.riskTier === 'HIGH' ? 0.5 : 0.4;
        recommendedSecondaryQty = Math.max(secondary.moq, Math.round((totalRounded * secShare) / 5) * 5);
        recommendedPrimaryQty = Math.max(0, totalRounded - recommendedSecondaryQty);
        if (recommendedPrimaryQty > 0 && recommendedPrimaryQty < moq) {
          recommendedPrimaryQty = moq;
        }
        splitReason = `Dual-source split triggered (${primary.name} score ${primary.score}/100; risk=${primary.riskTier}). Shifting load to ${secondary.name} (${secondary.effectiveLeadTimeDays}d lead time).`;
      } else {
        recommendedPrimaryQty = Math.max(moq, totalRounded);
      }
    }

    return {
      sku: comp.sku,
      name: comp.name,
      category: comp.category,
      tier: comp.tier,
      stock: comp.stock,
      inTransitQty,
      maxCapacity: comp.maxCapacity,
      dailyBurn: demand.dailyBurn,
      daysOfCover,
      effectiveDaysOfCover,
      safetyStock,
      reorderPoint,
      status,
      primarySupplierId: primary?.id || null,
      primarySupplierName: primary?.name || 'N/A',
      secondarySupplierId: secondary?.id || null,
      secondarySupplierName: secondary?.name || null,
      eoqEstimate: Math.round(rawEoq),
      recommendedPrimaryQty,
      recommendedSecondaryQty,
      splitReason
    };
  });

  const criticalCount = assessments.filter((a) => a.status === 'CRITICAL').length;
  const warningCount = assessments.filter((a) => a.status === 'WARNING').length;

  return {
    serviceLevelZ: serviceZ,
    criticalCount,
    warningCount,
    assessments
  };
}
