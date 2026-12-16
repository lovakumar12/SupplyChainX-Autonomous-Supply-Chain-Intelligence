import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJsonServer, readJsonBody, requestJson, sendJson } from '../../shared/http-utils.js';
import { buildInitialState, GENERATED_DIR } from '../../data/seed.js';
import { FLOW_STAGES, generateProductCatalog, getProductJourney } from '../../data/catalog-generator.js';
import { generateFullDemandForecast } from './engines/forecasting.js';
import { analyzeInventoryAndProcurement, evaluateSuppliers } from './engines/shortage-optimizer.js';
import { SupplyChainRagEngine } from './engines/rag.js';
import { runMultiAgentWorkflow } from './engines/multi-agent.js';

const PORT = Number(process.env.BACKEND_PORT || process.env.PORT || 4000);
const HOST = process.env.HOST || '0.0.0.0';
const MANUFACTURING_URL = process.env.MANUFACTURING_URL || 'http://localhost:4001';
const LOGISTICS_URL = process.env.LOGISTICS_URL || 'http://localhost:4002';
const STORE_PATH = path.join(GENERATED_DIR, 'backend-store.json');

const ragEngine = new SupplyChainRagEngine();

function loadStore() {
  if (!fs.existsSync(STORE_PATH)) {
    return resetStore();
  }
  return JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
}

function saveStore(store) {
  fs.mkdirSync(GENERATED_DIR, { recursive: true });
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf8');
}

function resetStore() {
  const seed = buildInitialState();
  const store = {
    meta: seed.meta,
    evModels: seed.evModels,
    suppliers: seed.suppliers,
    demandHistory: seed.demandHistory,
    purchaseOrders: seed.purchaseOrders,
    externalSignals: seed.externalSignals,
    surgeMultiplier: 1.0,
    lastAgentRun: null,
    eventLogs: seed.eventLogs
  };
  saveStore(store);
  return store;
}

let store = loadStore();
let productCatalog = generateProductCatalog(3200);

function addEvent(source, severity, message) {
  store.eventLogs.unshift({
    id: `EVT-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: new Date().toISOString(),
    source,
    severity,
    message
  });
  store.eventLogs = store.eventLogs.slice(0, 60);
}

async function fetchManufacturingSafe() {
  return requestJson(`${MANUFACTURING_URL}/api/manufacturing/status`);
}

async function fetchLogisticsSafe() {
  return requestJson(`${LOGISTICS_URL}/api/logistics/overview`);
}

function computeIntelligenceSnapshot(components, horizonDays = 14) {
  const forecast = generateFullDemandForecast({
    demandHistory: store.demandHistory,
    evModels: store.evModels,
    horizonDays,
    surgeMultiplier: store.surgeMultiplier || 1.0
  });
  const suppliersEvaluated = evaluateSuppliers(store.suppliers, store.externalSignals);
  const inventoryAnalysis = analyzeInventoryAndProcurement({
    components,
    componentDemand: forecast.componentDemand,
    evaluatedSuppliers: suppliersEvaluated,
    externalSignals: store.externalSignals,
    activePurchaseOrders: store.purchaseOrders
  });
  return { forecast, suppliersEvaluated, inventoryAnalysis };
}

export function createBackendApp() {
  return createJsonServer(async (req, res, url) => {
    const { pathname, searchParams } = url;

    if (req.method === 'GET' && pathname === '/health') {
      return sendJson(res, 200, { service: 'supplychainx-backend', status: 'ok', port: PORT });
    }

    if (req.method === 'GET' && pathname === '/api/services/health') {
      const check = async (name, urlTarget) => {
        try {
          const data = await requestJson(`${urlTarget}/health`);
          return { name, ok: data?.status === 'ok', url: urlTarget };
        } catch {
          return { name, ok: false, url: urlTarget };
        }
      };
      const [mfgHealth, logiHealth] = await Promise.all([
        check('Manufacturing :4001', MANUFACTURING_URL),
        check('Logistics :4002', LOGISTICS_URL)
      ]);
      return sendJson(res, 200, {
        services: [
          { name: 'Backend AI :4000', ok: true, url: `http://${HOST}:${PORT}` },
          mfgHealth,
          logiHealth
        ]
      });
    }

    if (req.method === 'GET' && pathname === '/api/dashboard') {
      const horizon = Math.max(7, Math.min(30, Number(searchParams.get('horizon')) || 14));
      const [mfg, logi] = await Promise.all([fetchManufacturingSafe(), fetchLogisticsSafe()]);
      const intel = computeIntelligenceSnapshot(mfg.components, horizon);

      if (!store.lastAgentRun) {
        const agentOut = runMultiAgentWorkflow({
          evModels: store.evModels,
          components: mfg.components,
          forecast: intel.forecast,
          suppliersEvaluated: intel.suppliersEvaluated,
          inventoryAnalysis: intel.inventoryAnalysis,
          externalSignals: store.externalSignals,
          existingPurchaseOrders: store.purchaseOrders,
          ragEngine
        });
        store.lastAgentRun = agentOut;
        if (agentOut.generatedDrafts.length > 0) {
          store.purchaseOrders.unshift(...agentOut.generatedDrafts);
        }
        saveStore(store);
      }

      return sendJson(res, 200, {
        meta: store.meta,
        externalSignals: store.externalSignals,
        surgeMultiplier: store.surgeMultiplier,
        manufacturing: mfg,
        logistics: logi,
        forecast: intel.forecast,
        suppliers: intel.suppliersEvaluated,
        inventoryAnalysis: intel.inventoryAnalysis,
        purchaseOrders: store.purchaseOrders,
        lastAgentRun: store.lastAgentRun,
        eventLogs: store.eventLogs
      });
    }

    if (req.method === 'GET' && pathname === '/api/forecast') {
      const horizon = Math.max(7, Math.min(30, Number(searchParams.get('horizon')) || 14));
      const forecast = generateFullDemandForecast({
        demandHistory: store.demandHistory,
        evModels: store.evModels,
        horizonDays: horizon,
        surgeMultiplier: store.surgeMultiplier || 1.0
      });
      return sendJson(res, 200, forecast);
    }

    if (req.method === 'GET' && pathname === '/api/shortages') {
      const mfg = await fetchManufacturingSafe();
      const intel = computeIntelligenceSnapshot(mfg.components);
      return sendJson(res, 200, intel.inventoryAnalysis);
    }

    if (req.method === 'GET' && pathname === '/api/suppliers') {
      const suppliersEvaluated = evaluateSuppliers(store.suppliers, store.externalSignals);
      return sendJson(res, 200, { suppliers: suppliersEvaluated });
    }

    if (req.method === 'POST' && pathname === '/api/agents/run') {
      const mfg = await fetchManufacturingSafe();
      const intel = computeIntelligenceSnapshot(mfg.components);
      const agentOut = runMultiAgentWorkflow({
        evModels: store.evModels,
        components: mfg.components,
        forecast: intel.forecast,
        suppliersEvaluated: intel.suppliersEvaluated,
        inventoryAnalysis: intel.inventoryAnalysis,
        externalSignals: store.externalSignals,
        existingPurchaseOrders: store.purchaseOrders,
        ragEngine
      });
      store.lastAgentRun = agentOut;
      if (agentOut.generatedDrafts.length > 0) {
        store.purchaseOrders.unshift(...agentOut.generatedDrafts);
        addEvent(
          'MULTI_AGENT_AI',
          'ACTION',
          `Multi-Agent scan generated ${agentOut.generatedDrafts.length} new Purchase Order draft(s).`
        );
      } else {
        addEvent('MULTI_AGENT_AI', 'INFO', 'Multi-Agent scan completed; no duplicate PO drafts needed.');
      }
      saveStore(store);
      return sendJson(res, 200, {
        lastAgentRun: agentOut,
        purchaseOrders: store.purchaseOrders
      });
    }

    if (req.method === 'POST' && pathname === '/api/rag/query') {
      const body = await readJsonBody(req);
      const query = (body.query || '').trim();
      if (!query) return sendJson(res, 400, { error: 'Query text is required' });

      const mfg = await fetchManufacturingSafe();
      const intel = computeIntelligenceSnapshot(mfg.components);
      const result = ragEngine.answerQuestion(query, {
        shortages: intel.inventoryAnalysis.assessments,
        suppliers: intel.suppliersEvaluated,
        externalSignals: store.externalSignals
      });
      return sendJson(res, 200, result);
    }

    if (req.method === 'GET' && pathname === '/api/purchase-orders') {
      return sendJson(res, 200, { purchaseOrders: store.purchaseOrders });
    }

    if (req.method === 'POST' && pathname.match(/^\/api\/purchase-orders\/[^/]+\/approve$/)) {
      const poId = pathname.split('/')[3];
      const body = await readJsonBody(req);
      const po = store.purchaseOrders.find((p) => p.id === poId);
      if (!po) return sendJson(res, 404, { error: `Purchase Order ${poId} not found` });
      if (po.status !== 'DRAFT_PENDING_APPROVAL') {
        return sendJson(res, 400, { error: `PO ${poId} is already ${po.status}` });
      }
      if (typeof body.quantity === 'number' && body.quantity > 0) {
        po.quantity = Math.round(body.quantity);
        po.totalCost = po.quantity * po.unitCost;
      }
      po.status = 'IN_TRANSIT';
      po.approvedAt = new Date().toISOString();

      // Dispatch inbound carrier truck in Logistics service
      const dispatch = await requestJson(`${LOGISTICS_URL}/api/logistics/dispatch-inbound`, {
        method: 'POST',
        body: JSON.stringify({
          poId: po.id,
          supplierId: po.supplierId,
          sku: po.sku,
          qty: po.quantity
        })
      });

      addEvent(
        'PROCUREMENT',
        'SUCCESS',
        `Approved ${po.id} (${po.quantity}x ${po.sku} from ${po.supplierName}). Dispatched ${dispatch.truck?.id}.`
      );
      saveStore(store);
      return sendJson(res, 200, { purchaseOrder: po, truck: dispatch.truck });
    }

    if (req.method === 'POST' && pathname.match(/^\/api\/purchase-orders\/[^/]+\/reject$/)) {
      const poId = pathname.split('/')[3];
      const po = store.purchaseOrders.find((p) => p.id === poId);
      if (!po) return sendJson(res, 404, { error: `Purchase Order ${poId} not found` });
      po.status = 'REJECTED';
      addEvent('PROCUREMENT', 'WARN', `Rejected PO draft ${po.id} (${po.sku}).`);
      saveStore(store);
      return sendJson(res, 200, { purchaseOrder: po });
    }

    if (req.method === 'POST' && pathname === '/api/simulation/tick') {
      store.meta.simulationTick += 1;
      store.meta.lastUpdated = new Date().toISOString();

      // 1. Advance Logistics trucks first (so arriving PO materials enter warehouse!)
      const logiTick = await requestJson(`${LOGISTICS_URL}/api/logistics/tick`, {
        method: 'POST',
        body: JSON.stringify({})
      });

      // Mark any arrived POs as RECEIVED
      for (const arrival of logiTick.inboundArrivals || []) {
        if (arrival.poId) {
          const po = store.purchaseOrders.find((p) => p.id === arrival.poId);
          if (po) po.status = 'RECEIVED';
        }
      }

      // 2. Advance Manufacturing assembly lines
      const mfgTick = await requestJson(`${MANUFACTURING_URL}/api/manufacturing/tick`, {
        method: 'POST',
        body: JSON.stringify({})
      });

      if ((mfgTick.haltedLines || []).length > 0) {
        addEvent(
          'MANUFACTURING',
          'ALERT',
          `Line halt detected: ${mfgTick.haltedLines.map((h) => h.lineId).join(', ')} waiting on critical BOM parts.`
        );
      }
      if ((mfgTick.completedOrderIds || []).length > 0) {
        addEvent(
          'MANUFACTURING',
          'SUCCESS',
          `Completed build for ${mfgTick.completedOrderIds.join(', ')}; ready for fleet dispatch.`
        );
      }

      saveStore(store);
      return sendJson(res, 200, {
        simulationTick: store.meta.simulationTick,
        logistics: logiTick,
        manufacturing: mfgTick
      });
    }

    if (req.method === 'POST' && pathname === '/api/simulation/scenario') {
      const body = await readJsonBody(req);
      const scenario = body.scenario;

      if (scenario === 'CHIP_CRUNCH') {
        store.externalSignals.semiconductorRiskIndex = 0.84;
        await requestJson(`${MANUFACTURING_URL}/api/manufacturing/adjust-stock`, {
          method: 'POST',
          body: JSON.stringify({ sku: 'CHIP-ADAS-V3', stock: 4 })
        });
        addEvent(
          'EXTERNAL_API',
          'ALERT',
          'SCENARIO: Global ADAS Semiconductor Crunch! CHIP-ADAS-V3 dropped to 4 units; Risk Index 84%.'
        );
      } else if (scenario === 'PORT_STORM') {
        store.externalSignals.portCongestionIndex = 0.79;
        store.externalSignals.weatherStormSeverity = 0.78;
        store.externalSignals.trafficDelayFactor = 1.45;
        await requestJson(`${LOGISTICS_URL}/api/logistics/conditions`, {
          method: 'POST',
          body: JSON.stringify({ trafficDelayFactor: 1.45, weatherStormSeverity: 0.78 })
        });
        addEvent(
          'EXTERNAL_API',
          'WARN',
          'SCENARIO: Severe Coastal Port Storm! Port Congestion 79%, Storm Severity 78%, VRP rerouting advised.'
        );
      } else if (scenario === 'DEMAND_SURGE') {
        store.surgeMultiplier = 1.45;
        await requestJson(`${LOGISTICS_URL}/api/logistics/simulate-order`, { method: 'POST', body: '{}' });
        await requestJson(`${LOGISTICS_URL}/api/logistics/simulate-order`, { method: 'POST', body: '{}' });
        addEvent(
          'ORDER_STREAM',
          'WARN',
          'SCENARIO: EV Fleet Demand Surge (+45% forecast multiplier) & 2 new urgent dealer orders received!'
        );
      } else {
        store.externalSignals.portCongestionIndex = 0.34;
        store.externalSignals.semiconductorRiskIndex = 0.42;
        store.externalSignals.weatherStormSeverity = 0.18;
        store.externalSignals.trafficDelayFactor = 1.08;
        store.surgeMultiplier = 1.0;
        await requestJson(`${LOGISTICS_URL}/api/logistics/conditions`, {
          method: 'POST',
          body: JSON.stringify({ trafficDelayFactor: 1.08, weatherStormSeverity: 0.18 })
        });
        addEvent('SYSTEM', 'INFO', 'External risk & demand signals restored to baseline.');
      }

      // Immediately run multi-agent scan so user sees autonomous reaction
      const mfg = await fetchManufacturingSafe();
      const intel = computeIntelligenceSnapshot(mfg.components);
      const agentOut = runMultiAgentWorkflow({
        evModels: store.evModels,
        components: mfg.components,
        forecast: intel.forecast,
        suppliersEvaluated: intel.suppliersEvaluated,
        inventoryAnalysis: intel.inventoryAnalysis,
        externalSignals: store.externalSignals,
        existingPurchaseOrders: store.purchaseOrders,
        ragEngine
      });
      store.lastAgentRun = agentOut;
      if (agentOut.generatedDrafts.length > 0) {
        store.purchaseOrders.unshift(...agentOut.generatedDrafts);
      }
      saveStore(store);

      return sendJson(res, 200, {
        scenario,
        externalSignals: store.externalSignals,
        lastAgentRun: agentOut,
        purchaseOrders: store.purchaseOrders
      });
    }

    if (req.method === 'POST' && pathname === '/api/simulation/reset') {
      await Promise.all([
        requestJson(`${MANUFACTURING_URL}/api/manufacturing/reset`, { method: 'POST', body: '{}' }),
        requestJson(`${LOGISTICS_URL}/api/logistics/reset`, { method: 'POST', body: '{}' })
      ]);
      store = resetStore();
      productCatalog = generateProductCatalog(3200);
      return sendJson(res, 200, { ok: true, status: 'all_services_reset' });
    }

    if (req.method === 'GET' && pathname === '/api/products') {
      const q = (searchParams.get('q') || '').trim().toLowerCase();
      const category = searchParams.get('category') || '';
      const stage = searchParams.get('stage') || '';
      const page = Math.max(1, Number(searchParams.get('page')) || 1);
      const limit = Math.max(12, Math.min(100, Number(searchParams.get('limit')) || 36));

      const filtered = productCatalog.filter((p) => {
        if (category && p.category !== category) return false;
        if (stage && p.stageKey !== stage) return false;
        if (q) {
          const hay = `${p.id} ${p.sku} ${p.name} ${p.currentLocation} ${p.supplierName}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      const stageCounts = {};
      for (const st of FLOW_STAGES) stageCounts[st.key] = 0;
      for (const p of productCatalog) stageCounts[p.stageKey] = (stageCounts[p.stageKey] || 0) + 1;

      const categories = [...new Set(productCatalog.map((p) => p.category))];
      const totalPages = Math.max(1, Math.ceil(filtered.length / limit));
      const safePage = Math.min(page, totalPages);
      const start = (safePage - 1) * limit;
      const items = filtered.slice(start, start + limit);

      return sendJson(res, 200, {
        totalCount: productCatalog.length,
        filteredCount: filtered.length,
        page: safePage,
        limit,
        totalPages,
        categories,
        stages: FLOW_STAGES,
        stageCounts,
        items
      });
    }

    if (req.method === 'GET' && pathname.match(/^\/api\/products\/[^/]+$/)) {
      const id = pathname.split('/').pop();
      const product = productCatalog.find((p) => p.id === id || p.sku === id);
      if (!product) return sendJson(res, 404, { error: `Product ${id} not found` });
      return sendJson(res, 200, {
        product,
        journey: getProductJourney(product)
      });
    }

    if (req.method === 'POST' && pathname.match(/^\/api\/products\/[^/]+\/advance$/)) {
      const id = pathname.split('/')[3];
      const product = productCatalog.find((p) => p.id === id || p.sku === id);
      if (!product) return sendJson(res, 404, { error: `Product ${id} not found` });
      if (product.stageIndex < FLOW_STAGES.length - 1) {
        product.stageIndex += 1;
        const st = FLOW_STAGES[product.stageIndex];
        product.stageKey = st.key;
        product.stageLabel = st.label;
        const journey = getProductJourney(product);
        product.currentLocation = journey[product.stageIndex].location;
        product.nextLocation = journey[Math.min(journey.length - 1, product.stageIndex + 1)].location;
        product.progressPct = Math.round(((product.stageIndex + 1) / FLOW_STAGES.length) * 100);
        addEvent(
          'PRODUCT_FLOW',
          'INFO',
          `${product.sku} advanced to ${product.stageLabel} at ${product.currentLocation}.`
        );
        saveStore(store);
        return sendJson(res, 200, { product, journey });
      }
      return sendJson(res, 200, { product, journey: getProductJourney(product) });
    }

    if (req.method === 'POST' && pathname === '/api/orders') {
      const body = await readJsonBody(req);
      const created = await requestJson(`${LOGISTICS_URL}/api/logistics/orders`, {
        method: 'POST',
        body: JSON.stringify(body)
      });
      addEvent('ORDER_INTAKE', 'INFO', `Received new order ${created.order?.id}: ${created.order?.quantity}x ${created.order?.modelSku}.`);
      saveStore(store);
      return sendJson(res, 201, created);
    }

    if (req.method === 'POST' && pathname === '/api/orders/simulate') {
      const created = await requestJson(`${LOGISTICS_URL}/api/logistics/simulate-order`, {
        method: 'POST',
        body: '{}'
      });
      addEvent('ORDER_INTAKE', 'INFO', `Simulated incoming order ${created.order?.id}: ${created.order?.quantity}x ${created.order?.modelSku}.`);
      saveStore(store);
      return sendJson(res, 201, created);
    }

    if (req.method === 'POST' && pathname === '/api/logistics/dispatch-outbound') {
      const dispatched = await requestJson(`${LOGISTICS_URL}/api/logistics/dispatch-outbound`, {
        method: 'POST',
        body: '{}'
      });
      if ((dispatched.dispatched || []).length > 0) {
        addEvent('LOGISTICS', 'SUCCESS', `Dispatched ${dispatched.dispatched.length} optimized car-carrier route(s).`);
        saveStore(store);
      }
      return sendJson(res, 200, dispatched);
    }

    if (req.method === 'POST' && pathname === '/api/logistics/optimize-routes') {
      const body = await readJsonBody(req);
      const opt = await requestJson(`${LOGISTICS_URL}/api/logistics/optimize-routes`, {
        method: 'POST',
        body: JSON.stringify(body)
      });
      return sendJson(res, 200, opt);
    }

    if (req.method === 'POST' && pathname === '/api/logistics/conditions') {
      const body = await readJsonBody(req);
      if (typeof body.trafficDelayFactor === 'number') {
        store.externalSignals.trafficDelayFactor = body.trafficDelayFactor;
      }
      if (typeof body.weatherStormSeverity === 'number') {
        store.externalSignals.weatherStormSeverity = body.weatherStormSeverity;
      }
      const updated = await requestJson(`${LOGISTICS_URL}/api/logistics/conditions`, {
        method: 'POST',
        body: JSON.stringify(body)
      });
      addEvent(
        'LOGISTICS',
        'INFO',
        `Updated corridor conditions: Traffic ${store.externalSignals.trafficDelayFactor}x, Storm ${Math.round(store.externalSignals.weatherStormSeverity * 100)}%.`
      );
      saveStore(store);
      return sendJson(res, 200, updated);
    }

    if (req.method === 'POST' && pathname === '/api/external/sync-weather') {
      // Optional live Open-Meteo free weather check (Austin TX corridor), graceful offline fallback
      try {
        const resp = await fetch(
          'https://api.open-meteo.com/v1/forecast?latitude=30.2672&longitude=-97.7431&current=precipitation,wind_speed_10m'
        );
        if (!resp.ok) throw new Error('Weather API unavailable');
        const wx = await resp.json();
        const precip = Number(wx?.current?.precipitation || 0);
        const wind = Number(wx?.current?.wind_speed_10m || 0);
        const storm = Math.min(0.95, Math.round((precip * 0.08 + wind / 90) * 100) / 100);
        const traffic = Math.round((1.05 + storm * 0.45) * 100) / 100;
        store.externalSignals.weatherStormSeverity = storm;
        store.externalSignals.trafficDelayFactor = traffic;
        await requestJson(`${LOGISTICS_URL}/api/logistics/conditions`, {
          method: 'POST',
          body: JSON.stringify({ trafficDelayFactor: traffic, weatherStormSeverity: storm })
        });
        addEvent('EXTERNAL_API', 'INFO', `Synced live Open-Meteo weather (wind ${wind} km/h, precip ${precip} mm).`);
        saveStore(store);
        return sendJson(res, 200, { source: 'open-meteo', externalSignals: store.externalSignals });
      } catch {
        return sendJson(res, 200, {
          source: 'simulated-fallback',
          externalSignals: store.externalSignals
        });
      }
    }

    return sendJson(res, 404, { error: 'Not Found' });
  });
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
  const server = createBackendApp();
  server.listen(PORT, HOST, () => {
    console.log(`[SupplyChainX Backend] Intelligence Control Tower listening on http://${HOST}:${PORT}`);
  });
}
