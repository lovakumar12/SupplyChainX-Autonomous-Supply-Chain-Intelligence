import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInitialState } from '../data/seed.js';
import { generateFullDemandForecast } from '../services/backend/engines/forecasting.js';
import { analyzeInventoryAndProcurement, evaluateSuppliers } from '../services/backend/engines/shortage-optimizer.js';
import { SupplyChainRagEngine } from '../services/backend/engines/rag.js';
import { runMultiAgentWorkflow } from '../services/backend/engines/multi-agent.js';
import { optimizeDeliveryRoutes } from '../services/logistics/vrp.js';

test('Forecasting ML predicts 14-day EV demand and explodes BOM component burn', () => {
  const seed = buildInitialState();
  const fc = generateFullDemandForecast({
    demandHistory: seed.demandHistory,
    evModels: seed.evModels,
    horizonDays: 14
  });

  assert.equal(Object.keys(fc.modelForecasts).length, 3);
  for (const sku of ['VD-S1', 'VD-X7', 'VD-C2']) {
    const modelFc = fc.modelForecasts[sku];
    assert.equal(modelFc.predictions.length, 14);
    assert.ok(modelFc.avgDailyForecast > 0);
    assert.ok(modelFc.mapePct < 35, `Expected reasonable MAPE, got ${modelFc.mapePct}`);
  }
  // CHIP-ADAS-V3 is used in all 3 EV models (2x S1, 2x X7, 1x C2)
  assert.ok(fc.componentDemand['CHIP-ADAS-V3'].dailyBurn > fc.modelForecasts['VD-S1'].avgDailyForecast);
});

test('Shortage predictor and procurement optimizer trigger dual-source split under chip risk', () => {
  const seed = buildInitialState();
  const fc = generateFullDemandForecast({
    demandHistory: seed.demandHistory,
    evModels: seed.evModels,
    horizonDays: 14
  });
  const riskySignals = { ...seed.externalSignals, semiconductorRiskIndex: 0.85 };
  const suppliers = evaluateSuppliers(seed.suppliers, riskySignals);
  const silicon = suppliers.find((s) => s.id === 'SUP-SILICON');
  assert.ok(silicon.score < 80, `Expected SiliconCore score drop under 85% risk, got ${silicon.score}`);

  const chip = seed.components.find((c) => c.sku === 'CHIP-ADAS-V3');
  chip.stock = 5;

  const analysis = analyzeInventoryAndProcurement({
    components: seed.components,
    componentDemand: fc.componentDemand,
    evaluatedSuppliers: suppliers,
    externalSignals: riskySignals,
    activePurchaseOrders: []
  });

  assert.equal(analysis.serviceLevelZ, 2.33);
  const chipAssess = analysis.assessments.find((a) => a.sku === 'CHIP-ADAS-V3');
  assert.equal(chipAssess.status, 'CRITICAL');
  assert.ok(chipAssess.recommendedSecondaryQty > 0, 'Expected dual-source split to NanoFab');
});

test('RAG engine retrieves contract clauses and Multi-Agent workflow generates PO drafts', () => {
  const seed = buildInitialState();
  const rag = new SupplyChainRagEngine();
  const res = rag.answerQuestion('What is SiliconCore Clause 4.2 penalty?', {
    shortages: [],
    suppliers: evaluateSuppliers(seed.suppliers, seed.externalSignals),
    externalSignals: seed.externalSignals
  });
  assert.ok(res.citations.length > 0);
  assert.ok(res.answer.includes('supplier_contracts.md'));

  const fc = generateFullDemandForecast({
    demandHistory: seed.demandHistory,
    evModels: seed.evModels,
    horizonDays: 14
  });
  const suppliers = evaluateSuppliers(seed.suppliers, seed.externalSignals);
  const inv = analyzeInventoryAndProcurement({
    components: seed.components,
    componentDemand: fc.componentDemand,
    evaluatedSuppliers: suppliers,
    externalSignals: seed.externalSignals,
    activePurchaseOrders: seed.purchaseOrders
  });
  const agentOut = runMultiAgentWorkflow({
    evModels: seed.evModels,
    components: seed.components,
    forecast: fc,
    suppliersEvaluated: suppliers,
    inventoryAnalysis: inv,
    externalSignals: seed.externalSignals,
    existingPurchaseOrders: seed.purchaseOrders,
    ragEngine: rag
  });

  assert.equal(agentOut.trace.length, 5);
  assert.ok(agentOut.generatedDrafts.length > 0);
  assert.equal(agentOut.generatedDrafts[0].status, 'DRAFT_PENDING_APPROVAL');
});

test('VRP 2-Opt route optimizer respects capacity and optimizes distance', () => {
  const depot = { id: 'WH-GIGA-01', x: 48, y: 50 };
  const stops = [
    { orderId: 'O1', dealerId: 'D1', quantity: 2, x: 90, y: 80 },
    { orderId: 'O2', dealerId: 'D2', quantity: 2, x: 20, y: 15 },
    { orderId: 'O3', dealerId: 'D3', quantity: 2, x: 88, y: 76 },
    { orderId: 'O4', dealerId: 'D4', quantity: 2, x: 24, y: 20 },
    { orderId: 'O5', dealerId: 'D5', quantity: 3, x: 75, y: 50 }
  ];
  const result = optimizeDeliveryRoutes({ depot, stops, truckCapacity: 8 });
  assert.ok(result.optimized.trips.length >= 2);
  assert.ok(result.optimized.totalDistanceKm <= result.naive.totalDistanceKm);
  for (const trip of result.optimized.trips) {
    assert.ok(trip.loadUnits <= 8);
  }
});
