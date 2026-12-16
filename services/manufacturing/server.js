import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJsonServer, readJsonBody, requestJson, sendJson } from '../../shared/http-utils.js';
import { buildInitialState, GENERATED_DIR } from '../../data/seed.js';

const PORT = Number(process.env.MANUFACTURING_PORT || process.env.PORT || 4001);
const HOST = process.env.HOST || '0.0.0.0';
const LOGISTICS_URL = process.env.LOGISTICS_URL || 'http://localhost:4002';
const STORE_PATH = path.join(GENERATED_DIR, 'manufacturing-store.json');

const STAGES = ['CHASSIS', 'POWERTRAIN', 'BATTERY_PACK', 'QA_TEST', 'COMPLETED'];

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
    evModels: seed.evModels,
    components: seed.components,
    warehouses: seed.warehouses,
    assemblyLines: seed.assemblyLines,
    productionLogs: [
      {
        id: 'MFG-1',
        timestamp: new Date().toISOString(),
        lineId: 'SYSTEM',
        level: 'INFO',
        message: 'VoltDrive Giga Plant Manufacturing Service initialized.'
      }
    ]
  };
  saveStore(store);
  return store;
}

let store = loadStore();

function logEvent(lineId, level, message) {
  store.productionLogs.unshift({
    id: `MFG-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: new Date().toISOString(),
    lineId,
    level,
    message
  });
  store.productionLogs = store.productionLogs.slice(0, 50);
}

function checkBomAvailability(bom, qty = 1) {
  const missing = [];
  for (const [sku, requiredPerUnit] of Object.entries(bom)) {
    const comp = store.components.find((c) => c.sku === sku);
    const needed = requiredPerUnit * qty;
    if (!comp || comp.stock < needed) {
      missing.push({
        sku,
        name: comp?.name || sku,
        needed,
        available: comp?.stock || 0
      });
    }
  }
  return missing;
}

function consumeBom(bom, qty = 1) {
  for (const [sku, requiredPerUnit] of Object.entries(bom)) {
    const comp = store.components.find((c) => c.sku === sku);
    if (comp) {
      comp.stock = Math.max(0, comp.stock - requiredPerUnit * qty);
    }
  }
}

function stageForTicksRemaining(totalTicks, remaining) {
  const elapsed = Math.max(0, totalTicks - remaining);
  const ratio = elapsed / Math.max(1, totalTicks);
  if (ratio < 0.25) return 'CHASSIS';
  if (ratio < 0.55) return 'POWERTRAIN';
  if (ratio < 0.85) return 'BATTERY_PACK';
  return 'QA_TEST';
}

async function fetchPendingOrdersSafe() {
  try {
    const data = await requestJson(`${LOGISTICS_URL}/api/logistics/orders?status=PENDING_BUILD`);
    return data.orders || [];
  } catch {
    return [];
  }
}

async function notifyOrderStatusSafe(orderId, status) {
  try {
    await requestJson(`${LOGISTICS_URL}/api/logistics/orders/${orderId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    });
  } catch {
    // Non-fatal if logistics is temporarily offline during standalone testing
  }
}

export async function runManufacturingTick(pendingOrdersOverride = null) {
  const pendingOrders = Array.isArray(pendingOrdersOverride)
    ? pendingOrdersOverride
    : await fetchPendingOrdersSafe();

  const completedOrderIds = [];
  const haltedLines = [];

  for (const line of store.assemblyLines) {
    const model = store.evModels.find((m) => m.sku === line.modelSku);
    if (!model) continue;

    // 1. If line is IDLE or HALTED, try starting or resuming work
    if (line.status === 'HALTED_SHORTAGE') {
      const missing = checkBomAvailability(model.bom, 1);
      if (missing.length === 0) {
        line.status = line.activeOrderId ? 'RUNNING' : 'IDLE';
        line.haltReason = null;
        logEvent(line.id, 'INFO', `${line.name} recovered from material shortage and resumed.`);
      } else {
        haltedLines.push({ lineId: line.id, missing });
        continue;
      }
    }

    if (line.status === 'IDLE') {
      const nextOrder = pendingOrders.find(
        (o) => o.modelSku === line.modelSku && !store.assemblyLines.some((l) => l.activeOrderId === o.id)
      );
      if (!nextOrder) continue;

      const missing = checkBomAvailability(model.bom, 1);
      if (missing.length > 0) {
        line.status = 'HALTED_SHORTAGE';
        line.haltReason = `Missing ${missing.map((m) => `${m.sku} (need ${m.needed}, have ${m.available})`).join(', ')}`;
        haltedLines.push({ lineId: line.id, missing });
        logEvent(line.id, 'ALERT', `${line.name} HALTED before starting ${nextOrder.id}: ${line.haltReason}`);
        continue;
      }

      consumeBom(model.bom, 1);
      line.status = 'RUNNING';
      line.activeOrderId = nextOrder.id;
      line.ticksRemaining = model.buildTicks;
      line.stage = 'CHASSIS';
      await notifyOrderStatusSafe(nextOrder.id, 'IN_PRODUCTION');
      logEvent(line.id, 'INFO', `Started build for ${nextOrder.id} (${nextOrder.quantity}x ${model.sku}).`);
      continue;
    }

    // 2. Advance RUNNING line
    if (line.status === 'RUNNING') {
      line.ticksRemaining = Math.max(0, line.ticksRemaining - 1);
      if (line.ticksRemaining > 0) {
        line.stage = stageForTicksRemaining(model.buildTicks, line.ticksRemaining);
      } else {
        // Vehicle batch completed
        const giga = store.warehouses.find((w) => w.id === 'WH-GIGA-01');
        if (giga) {
          giga.finishedVehicles[model.sku] = (giga.finishedVehicles[model.sku] || 0) + 1;
        }
        line.totalBuilt += 1;
        line.stage = 'COMPLETED';
        const finishedOrderId = line.activeOrderId;
        if (finishedOrderId) {
          completedOrderIds.push(finishedOrderId);
          await notifyOrderStatusSafe(finishedOrderId, 'READY_FOR_DISPATCH');
          logEvent(line.id, 'SUCCESS', `Completed ${finishedOrderId} (${model.sku}). Moved to Finished Goods dispatch.`);
        }
        line.activeOrderId = null;
        line.status = 'IDLE';
        line.stage = 'IDLE';
      }
    }
  }

  saveStore(store);
  return {
    assemblyLines: store.assemblyLines,
    components: store.components,
    completedOrderIds,
    haltedLines
  };
}

export function createManufacturingApp() {
  return createJsonServer(async (req, res, url) => {
    const { pathname } = url;

    if (req.method === 'GET' && pathname === '/health') {
      return sendJson(res, 200, { service: 'manufacturing', status: 'ok', port: PORT });
    }

    if (req.method === 'GET' && pathname === '/api/manufacturing/status') {
      return sendJson(res, 200, {
        evModels: store.evModels,
        components: store.components,
        warehouses: store.warehouses,
        assemblyLines: store.assemblyLines,
        productionLogs: store.productionLogs
      });
    }

    if (req.method === 'POST' && pathname === '/api/manufacturing/tick') {
      const body = await readJsonBody(req);
      const result = await runManufacturingTick(body.pendingOrders || null);
      return sendJson(res, 200, result);
    }

    if (req.method === 'POST' && pathname === '/api/manufacturing/receive-materials') {
      const body = await readJsonBody(req);
      const items = Array.isArray(body.items) ? body.items : [{ sku: body.sku, qty: body.qty }];
      const updated = [];
      for (const item of items) {
        const comp = store.components.find((c) => c.sku === item.sku);
        if (!comp) continue;
        const addQty = Math.max(0, Number(item.qty) || 0);
        comp.stock = Math.min(comp.maxCapacity, comp.stock + addQty);
        updated.push({ sku: comp.sku, newStock: comp.stock });
        logEvent('WH-GIGA-01', 'INFO', `Received +${addQty} units of ${comp.sku} (now ${comp.stock}).`);
      }

      // Auto-clear halted lines if BOM requirements are now satisfied
      for (const line of store.assemblyLines) {
        if (line.status === 'HALTED_SHORTAGE') {
          const model = store.evModels.find((m) => m.sku === line.modelSku);
          if (model && checkBomAvailability(model.bom, 1).length === 0) {
            line.status = line.activeOrderId ? 'RUNNING' : 'IDLE';
            line.haltReason = null;
            logEvent(line.id, 'SUCCESS', `${line.name} shortage cleared after material receipt.`);
          }
        }
      }

      saveStore(store);
      return sendJson(res, 200, { updated, assemblyLines: store.assemblyLines, components: store.components });
    }

    if (req.method === 'POST' && pathname === '/api/manufacturing/adjust-stock') {
      const body = await readJsonBody(req);
      const comp = store.components.find((c) => c.sku === body.sku);
      if (!comp) return sendJson(res, 404, { error: `Unknown component ${body.sku}` });
      if (typeof body.stock === 'number') {
        comp.stock = Math.max(0, Math.min(comp.maxCapacity, Math.round(body.stock)));
      } else if (typeof body.delta === 'number') {
        comp.stock = Math.max(0, Math.min(comp.maxCapacity, Math.round(comp.stock + body.delta)));
      }
      logEvent('WH-GIGA-01', 'WARN', `Stock adjusted for ${comp.sku} to ${comp.stock} units.`);
      saveStore(store);
      return sendJson(res, 200, { component: comp });
    }

    if (req.method === 'POST' && pathname === '/api/manufacturing/dispatch-vehicle') {
      const body = await readJsonBody(req);
      const giga = store.warehouses.find((w) => w.id === 'WH-GIGA-01');
      if (giga && body.modelSku) {
        const current = giga.finishedVehicles[body.modelSku] || 0;
        giga.finishedVehicles[body.modelSku] = Math.max(0, current - (Number(body.qty) || 1));
      }
      saveStore(store);
      return sendJson(res, 200, { warehouses: store.warehouses });
    }

    if (req.method === 'POST' && pathname === '/api/manufacturing/reset') {
      store = resetStore();
      return sendJson(res, 200, { ok: true, status: 'reset' });
    }

    return sendJson(res, 404, { error: 'Not Found' });
  });
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
  const server = createManufacturingApp();
  server.listen(PORT, HOST, () => {
    console.log(`[Manufacturing Service] VoltDrive Giga Plant listening on http://${HOST}:${PORT}`);
  });
}
