import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJsonServer, readJsonBody, requestJson, sendJson } from '../../shared/http-utils.js';
import { buildInitialState, GENERATED_DIR } from '../../data/seed.js';
import { euclideanDistanceKm, optimizeDeliveryRoutes } from './vrp.js';

const PORT = Number(process.env.LOGISTICS_PORT || process.env.PORT || 4002);
const HOST = process.env.HOST || '0.0.0.0';
const MANUFACTURING_URL = process.env.MANUFACTURING_URL || 'http://localhost:4001';
const STORE_PATH = path.join(GENERATED_DIR, 'logistics-store.json');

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
    orders: seed.orders,
    dealers: seed.dealers,
    warehouses: seed.warehouses,
    suppliers: seed.suppliers,
    fleet: seed.fleet,
    evModels: seed.evModels,
    trafficDelayFactor: seed.externalSignals.trafficDelayFactor,
    weatherStormSeverity: seed.externalSignals.weatherStormSeverity,
    logisticsLogs: [
      {
        id: 'LOG-1',
        timestamp: new Date().toISOString(),
        truckId: 'SYSTEM',
        level: 'INFO',
        message: 'VoltDrive Orders & Fleet Logistics Service initialized.'
      }
    ]
  };
  saveStore(store);
  return store;
}

let store = loadStore();

function logEvent(truckId, level, message) {
  store.logisticsLogs.unshift({
    id: `LOG-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: new Date().toISOString(),
    truckId,
    level,
    message
  });
  store.logisticsLogs = store.logisticsLogs.slice(0, 50);
}

function findNodeCoords(nodeId) {
  return (
    store.warehouses.find((w) => w.id === nodeId) ||
    store.dealers.find((d) => d.id === nodeId) ||
    store.suppliers.find((s) => s.id === nodeId) ||
    { id: nodeId, x: 48, y: 50, name: nodeId }
  );
}

function buildReadyRouteInputs() {
  const depot = store.warehouses.find((w) => w.id === 'WH-GIGA-01') || { id: 'WH-GIGA-01', x: 48, y: 50 };
  const readyOrders = store.orders.filter((o) => o.status === 'READY_FOR_DISPATCH');
  const stops = readyOrders.map((o) => {
    const dealer = store.dealers.find((d) => d.id === o.dealerId) || { id: o.dealerId, x: 80, y: 50, name: o.customerName };
    return {
      orderId: o.id,
      dealerId: dealer.id,
      name: dealer.name,
      city: dealer.city,
      modelSku: o.modelSku,
      quantity: o.quantity,
      x: dealer.x,
      y: dealer.y
    };
  });
  return { depot, stops };
}

async function notifyManufacturingReceipt(items) {
  try {
    await requestJson(`${MANUFACTURING_URL}/api/manufacturing/receive-materials`, {
      method: 'POST',
      body: JSON.stringify({ items })
    });
  } catch {
    // Non-fatal in standalone test mode
  }
}

export async function runLogisticsTick() {
  const deliveriesCompleted = [];
  const inboundArrivals = [];

  const speedStepPct = Math.max(15, Math.round(35 / (store.trafficDelayFactor * (1 + store.weatherStormSeverity * 0.4))));

  for (const truck of store.fleet) {
    if (truck.status !== 'IN_TRANSIT') continue;

    truck.progressPct = Math.min(100, truck.progressPct + speedStepPct);
    const originNode = findNodeCoords(truck.routeStops[truck.currentStopIndex] || truck.originId);
    const nextStopId = truck.routeStops[truck.currentStopIndex + 1] || truck.destinationId;
    const destNode = findNodeCoords(nextStopId);

    const ratio = truck.progressPct / 100;
    truck.x = Math.round((originNode.x + (destNode.x - originNode.x) * ratio) * 10) / 10;
    truck.y = Math.round((originNode.y + (destNode.y - originNode.y) * ratio) * 10) / 10;
    truck.etaHours = Math.max(0, Math.round((1 - ratio) * (euclideanDistanceKm(originNode, destNode) / 60) * 10) / 10);

    if (truck.progressPct >= 100) {
      truck.currentStopIndex += 1;
      const reachedId = truck.routeStops[truck.currentStopIndex] || truck.destinationId;

      if (truck.direction === 'INBOUND' && reachedId === 'WH-GIGA-01') {
        await notifyManufacturingReceipt(truck.cargoItems);
        inboundArrivals.push({ truckId: truck.id, poId: truck.poId, items: truck.cargoItems });
        logEvent(truck.id, 'SUCCESS', `${truck.name} arrived at WH-GIGA-01 with ${truck.cargoSummary}.`);
        truck.status = 'IDLE';
        truck.cargoItems = [];
        truck.cargoSummary = 'Standby at Giga Plant';
        truck.progressPct = 0;
        truck.etaHours = 0;
        truck.routeStops = ['WH-GIGA-01'];
        truck.currentStopIndex = 0;
      } else if (truck.direction === 'OUTBOUND') {
        // Deliver any orders matching this dealership stop
        for (const item of truck.cargoItems) {
          if (item.dealerId === reachedId) {
            const ord = store.orders.find((o) => o.id === item.orderId);
            if (ord && ord.status !== 'DELIVERED') {
              ord.status = 'DELIVERED';
              deliveriesCompleted.push(ord.id);
              logEvent(truck.id, 'SUCCESS', `Delivered ${ord.id} (${ord.quantity}x ${ord.modelSku}) to ${reachedId}.`);
            }
          }
        }

        if (truck.currentStopIndex >= truck.routeStops.length - 1) {
          // Route complete, return to idle at Giga Plant
          const depot = findNodeCoords('WH-GIGA-01');
          truck.status = 'IDLE';
          truck.x = depot.x;
          truck.y = depot.y;
          truck.cargoItems = [];
          truck.cargoSummary = 'Returned to Giga Plant (Standby)';
          truck.progressPct = 0;
          truck.etaHours = 0;
          truck.routeStops = ['WH-GIGA-01'];
          truck.currentStopIndex = 0;
        } else {
          truck.progressPct = 0;
          truck.destinationId = truck.routeStops[truck.currentStopIndex + 1];
        }
      }
    }
  }

  saveStore(store);
  return {
    fleet: store.fleet,
    deliveriesCompleted,
    inboundArrivals
  };
}

export function createLogisticsApp() {
  return createJsonServer(async (req, res, url) => {
    const { pathname, searchParams } = url;

    if (req.method === 'GET' && pathname === '/health') {
      return sendJson(res, 200, { service: 'logistics', status: 'ok', port: PORT });
    }

    if (req.method === 'GET' && pathname === '/api/logistics/overview') {
      const { depot, stops } = buildReadyRouteInputs();
      const routeOptimization = optimizeDeliveryRoutes({
        depot,
        stops,
        truckCapacity: 8,
        trafficDelayFactor: store.trafficDelayFactor,
        weatherStormSeverity: store.weatherStormSeverity
      });
      return sendJson(res, 200, {
        orders: store.orders,
        dealers: store.dealers,
        warehouses: store.warehouses,
        suppliers: store.suppliers,
        fleet: store.fleet,
        routeOptimization,
        logisticsLogs: store.logisticsLogs
      });
    }

    if (req.method === 'GET' && pathname === '/api/logistics/orders') {
      const statusFilter = searchParams.get('status');
      const filtered = statusFilter ? store.orders.filter((o) => o.status === statusFilter) : store.orders;
      return sendJson(res, 200, { orders: filtered });
    }

    if (req.method === 'POST' && pathname === '/api/logistics/orders') {
      const body = await readJsonBody(req);
      const dealer = store.dealers.find((d) => d.id === body.dealerId) || store.dealers[0];
      const model = store.evModels.find((m) => m.sku === body.modelSku) || store.evModels[0];
      const nextNum = 1001 + store.orders.length;
      const newOrder = {
        id: `ORD-${nextNum}`,
        channel: body.channel || 'B2B_DEALER',
        customerName: body.customerName || dealer.name,
        dealerId: dealer.id,
        modelSku: model.sku,
        quantity: Math.max(1, Math.min(8, Number(body.quantity) || 2)),
        priority: body.priority || 'NORMAL',
        status: 'PENDING_BUILD',
        createdAt: new Date().toISOString(),
        dueDate: body.dueDate || '2026-12-22'
      };
      store.orders.unshift(newOrder);
      logEvent('ORDER-PORTAL', 'INFO', `New order ${newOrder.id}: ${newOrder.quantity}x ${newOrder.modelSku} from ${newOrder.customerName}.`);
      saveStore(store);
      return sendJson(res, 201, { order: newOrder });
    }

    if (req.method === 'PATCH' && pathname.startsWith('/api/logistics/orders/')) {
      const orderId = pathname.split('/').pop();
      const body = await readJsonBody(req);
      const order = store.orders.find((o) => o.id === orderId);
      if (!order) return sendJson(res, 404, { error: `Order ${orderId} not found` });
      if (body.status) order.status = body.status;
      saveStore(store);
      return sendJson(res, 200, { order });
    }

    if (req.method === 'POST' && pathname === '/api/logistics/simulate-order') {
      const channels = ['B2B_DEALER', 'D2C_ONLINE', 'FLEET_COMMERCIAL'];
      const dealer = store.dealers[Math.floor(Math.random() * store.dealers.length)];
      const model = store.evModels[Math.floor(Math.random() * store.evModels.length)];
      const nextNum = 1001 + store.orders.length;
      const newOrder = {
        id: `ORD-${nextNum}`,
        channel: channels[Math.floor(Math.random() * channels.length)],
        customerName: dealer.name,
        dealerId: dealer.id,
        modelSku: model.sku,
        quantity: 1 + Math.floor(Math.random() * 4),
        priority: Math.random() > 0.65 ? 'HIGH' : 'NORMAL',
        status: 'PENDING_BUILD',
        createdAt: new Date().toISOString(),
        dueDate: '2026-12-22'
      };
      store.orders.unshift(newOrder);
      logEvent('ORDER-PORTAL', 'INFO', `Simulated incoming order ${newOrder.id}: ${newOrder.quantity}x ${newOrder.modelSku}.`);
      saveStore(store);
      return sendJson(res, 201, { order: newOrder });
    }

    if (req.method === 'POST' && pathname === '/api/logistics/dispatch-inbound') {
      const body = await readJsonBody(req);
      const supplier = findNodeCoords(body.supplierId);
      const depot = findNodeCoords('WH-GIGA-01');
      let truck = store.fleet.find((t) => t.direction === 'INBOUND' && t.status === 'IDLE');
      if (!truck) {
        truck = {
          id: `TRK-IN-${String(store.fleet.length + 1).padStart(2, '0')}`,
          name: `Inbound Supplier Carrier #${store.fleet.length + 1}`,
          direction: 'INBOUND',
          status: 'IDLE',
          capacity: 250
        };
        store.fleet.push(truck);
      }
      truck.status = 'IN_TRANSIT';
      truck.originId = supplier.id;
      truck.destinationId = 'WH-GIGA-01';
      truck.routeStops = [supplier.id, 'WH-GIGA-01'];
      truck.currentStopIndex = 0;
      truck.progressPct = 15;
      truck.x = supplier.x;
      truck.y = supplier.y;
      truck.poId = body.poId || null;
      truck.cargoItems = [{ sku: body.sku, qty: Number(body.qty) || 20 }];
      truck.cargoSummary = `${body.qty}x ${body.sku} (${body.poId || 'Direct'})`;
      truck.distanceKm = euclideanDistanceKm(supplier, depot);
      truck.etaHours = Math.round((truck.distanceKm / 65) * 10) / 10;

      logEvent(truck.id, 'INFO', `Dispatched ${truck.name} from ${supplier.name || supplier.id} with ${truck.cargoSummary}.`);
      saveStore(store);
      return sendJson(res, 200, { truck });
    }

    if (req.method === 'POST' && pathname === '/api/logistics/dispatch-outbound') {
      const { depot, stops } = buildReadyRouteInputs();
      if (stops.length === 0) {
        return sendJson(res, 200, { dispatched: [], message: 'No READY_FOR_DISPATCH orders awaiting pickup.' });
      }
      const plan = optimizeDeliveryRoutes({
        depot,
        stops,
        truckCapacity: 8,
        trafficDelayFactor: store.trafficDelayFactor,
        weatherStormSeverity: store.weatherStormSeverity
      });

      const dispatched = [];
      for (const trip of plan.optimized.trips) {
        let truck = store.fleet.find((t) => t.direction === 'OUTBOUND' && t.status === 'IDLE');
        if (!truck) {
          truck = {
            id: `TRK-OUT-${String(store.fleet.length + 1).padStart(2, '0')}`,
            name: `Car Carrier #${store.fleet.length + 1}`,
            direction: 'OUTBOUND',
            status: 'IDLE',
            capacity: 8
          };
          store.fleet.push(truck);
        }
        const stopDealerIds = trip.stops.map((s) => s.dealerId);
        truck.status = 'IN_TRANSIT';
        truck.originId = depot.id;
        truck.destinationId = stopDealerIds[0];
        truck.routeStops = [depot.id, ...stopDealerIds];
        truck.currentStopIndex = 0;
        truck.progressPct = 10;
        truck.x = depot.x;
        truck.y = depot.y;
        truck.distanceKm = trip.distanceKm;
        truck.etaHours = trip.estimatedHours;
        truck.cargoItems = trip.stops.map((s) => ({
          orderId: s.orderId,
          sku: s.modelSku,
          qty: s.quantity,
          dealerId: s.dealerId
        }));
        truck.cargoSummary = `${trip.loadUnits} EVs (${trip.stops.map((s) => s.orderId).join(', ')})`;

        for (const s of trip.stops) {
          const ord = store.orders.find((o) => o.id === s.orderId);
          if (ord) ord.status = 'IN_TRANSIT';
        }
        logEvent(truck.id, 'INFO', `Dispatched optimized outbound route (${trip.distanceKm} km): ${truck.cargoSummary}.`);
        dispatched.push(truck);
      }

      saveStore(store);
      return sendJson(res, 200, { dispatched, plan });
    }

    if (req.method === 'POST' && pathname === '/api/logistics/optimize-routes') {
      const body = await readJsonBody(req);
      const { depot, stops } = buildReadyRouteInputs();
      const effectiveStops = stops.length > 0
        ? stops
        : store.dealers.slice(0, 4).map((d, idx) => ({
            orderId: `SIM-STOP-${idx + 1}`,
            dealerId: d.id,
            name: d.name,
            city: d.city,
            modelSku: 'VD-S1',
            quantity: 2,
            x: d.x,
            y: d.y
          }));
      const result = optimizeDeliveryRoutes({
        depot,
        stops: effectiveStops,
        truckCapacity: body.truckCapacity || 8,
        trafficDelayFactor: body.trafficDelayFactor ?? store.trafficDelayFactor,
        weatherStormSeverity: body.weatherStormSeverity ?? store.weatherStormSeverity
      });
      return sendJson(res, 200, result);
    }

    if (req.method === 'POST' && pathname === '/api/logistics/conditions') {
      const body = await readJsonBody(req);
      if (typeof body.trafficDelayFactor === 'number') store.trafficDelayFactor = body.trafficDelayFactor;
      if (typeof body.weatherStormSeverity === 'number') store.weatherStormSeverity = body.weatherStormSeverity;
      saveStore(store);
      return sendJson(res, 200, {
        trafficDelayFactor: store.trafficDelayFactor,
        weatherStormSeverity: store.weatherStormSeverity
      });
    }

    if (req.method === 'POST' && pathname === '/api/logistics/tick') {
      const result = await runLogisticsTick();
      return sendJson(res, 200, result);
    }

    if (req.method === 'POST' && pathname === '/api/logistics/reset') {
      store = resetStore();
      return sendJson(res, 200, { ok: true, status: 'reset' });
    }

    return sendJson(res, 404, { error: 'Not Found' });
  });
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
  const server = createLogisticsApp();
  server.listen(PORT, HOST, () => {
    console.log(`[Logistics Service] VoltDrive Fleet & Orders listening on http://${HOST}:${PORT}`);
  });
}
