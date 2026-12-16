import test from 'node:test';
import assert from 'node:assert/strict';
import { createManufacturingApp } from '../services/manufacturing/server.js';
import { createLogisticsApp } from '../services/logistics/server.js';
import { createBackendApp } from '../services/backend/server.js';
import { createFrontendServer } from '../frontend/server.js';
import { requestJson } from '../shared/http-utils.js';

function listenAsync(server, port) {
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}

function closeAsync(server) {
  return new Promise((resolve) => server.close(() => resolve()));
}

test('End-to-End Microservice Flow: Order -> Chip Crunch -> Multi-Agent PO -> Approval -> Delivery', async () => {
  const mfgServer = await listenAsync(createManufacturingApp(), 4001);
  const logiServer = await listenAsync(createLogisticsApp(), 4002);
  const backendServer = await listenAsync(createBackendApp(), 4000);
  const frontendServer = await listenAsync(createFrontendServer(), 5173);

  try {
    // 1. Reset all services cleanly
    await requestJson('http://localhost:4000/api/simulation/reset', { method: 'POST', body: '{}' });

    // 2. Verify frontend serves HTML
    const uiRes = await fetch('http://localhost:5173/');
    assert.equal(uiRes.status, 200);
    const html = await uiRes.text();
    assert.ok(html.includes('SupplyChainX'));

    // 3. Create new customer order via backend -> logistics
    const orderRes = await requestJson('http://localhost:4000/api/orders', {
      method: 'POST',
      body: JSON.stringify({ modelSku: 'VD-S1', dealerId: 'DLR-02', quantity: 2, channel: 'B2B_DEALER' })
    });
    assert.equal(orderRes.order.status, 'PENDING_BUILD');

    // 4. Trigger Chip Crunch scenario -> drops CHIP-ADAS-V3 and generates PO draft
    const scenarioRes = await requestJson('http://localhost:4000/api/simulation/scenario', {
      method: 'POST',
      body: JSON.stringify({ scenario: 'CHIP_CRUNCH' })
    });
    const chipPo = scenarioRes.purchaseOrders.find(
      (p) => p.sku === 'CHIP-ADAS-V3' && p.status === 'DRAFT_PENDING_APPROVAL'
    );
    assert.ok(chipPo, 'Expected Multi-Agent AI to draft a PO for CHIP-ADAS-V3');

    // 5. Approve PO draft -> dispatches inbound truck in logistics
    const approveRes = await requestJson(`http://localhost:4000/api/purchase-orders/${chipPo.id}/approve`, {
      method: 'POST',
      body: '{}'
    });
    assert.equal(approveRes.purchaseOrder.status, 'IN_TRANSIT');
    assert.equal(approveRes.truck.status, 'IN_TRANSIT');

    // 6. Run simulation ticks so inbound truck arrives at Giga Warehouse and replenishes CHIP-ADAS-V3
    for (let i = 0; i < 4; i++) {
      await requestJson('http://localhost:4000/api/simulation/tick', { method: 'POST', body: '{}' });
    }

    const dash = await requestJson('http://localhost:4000/api/dashboard');
    const chipComp = dash.manufacturing.components.find((c) => c.sku === 'CHIP-ADAS-V3');
    assert.ok(chipComp.stock >= 20, `Expected CHIP-ADAS-V3 stock replenished, got ${chipComp.stock}`);

    // 7. Dispatch ready EVs via VRP and verify outbound fleet moves
    const dispRes = await requestJson('http://localhost:4000/api/logistics/dispatch-outbound', {
      method: 'POST',
      body: '{}'
    });
    assert.ok(Array.isArray(dispRes.dispatched));

    // 8. Query RAG Copilot
    const ragRes = await requestJson('http://localhost:4000/api/rag/query', {
      method: 'POST',
      body: JSON.stringify({ query: 'SiliconCore defect rate Clause 4.2' })
    });
    assert.ok(ragRes.answer.includes('SiliconCore') || ragRes.citations.length > 0);

    // 9. Verify frontend reverse proxy (/api/services/health, horizon=30, logistics conditions)
    const healthViaProxy = await requestJson('http://localhost:5173/api/services/health');
    assert.equal(healthViaProxy.services.length, 3);
    assert.ok(healthViaProxy.services.every((s) => s.ok));

    const dash30 = await requestJson('http://localhost:5173/api/dashboard?horizon=30');
    assert.equal(dash30.forecast.horizonDays, 30);
    assert.equal(dash30.forecast.modelForecasts['VD-S1'].predictions.length, 30);

    const condRes = await requestJson('http://localhost:5173/api/logistics/conditions', {
      method: 'POST',
      body: JSON.stringify({ trafficDelayFactor: 1.25, weatherStormSeverity: 0.4 })
    });
    assert.equal(condRes.trafficDelayFactor, 1.25);
  } finally {
    await Promise.all([
      closeAsync(frontendServer),
      closeAsync(backendServer),
      closeAsync(logiServer),
      closeAsync(mfgServer)
    ]);
  }
});

test('Unified Cloud Gateway (server.js) serves UI and proxies /api/* on single public port', async () => {
  const { startCloudGateway } = await import('../server.js');
  const gateway = await startCloudGateway(5180, '127.0.0.1');
  try {
    const health = await requestJson('http://127.0.0.1:5180/health');
    assert.equal(health.status, 'ok');

    const svcHealth = await requestJson('http://127.0.0.1:5180/api/services/health');
    assert.equal(svcHealth.services.length, 3);
    assert.ok(svcHealth.services.every((s) => s.ok));

    const dash = await requestJson('http://127.0.0.1:5180/api/dashboard');
    assert.equal(dash.meta.companyName, 'VoltDrive Motors');

    // Verify 3,200-product catalog, SVG machine image serving, and stage-to-stage advance
    const catalog = await requestJson('http://127.0.0.1:5180/api/products?page=1&limit=36');
    assert.equal(catalog.totalCount, 3200);
    assert.equal(catalog.items.length, 36);

    const prodDetail = await requestJson('http://127.0.0.1:5180/api/products/PRD-0001');
    assert.equal(prodDetail.journey.length, 9);
    const beforeStage = prodDetail.product.stageIndex;

    const svgRes = await fetch(`http://127.0.0.1:5180${prodDetail.product.image}`);
    assert.equal(svgRes.status, 200);
    assert.ok((svgRes.headers.get('content-type') || '').includes('image/svg+xml'));

    if (beforeStage < 8) {
      const advanced = await requestJson('http://127.0.0.1:5180/api/products/PRD-0001/advance', {
        method: 'POST',
        body: '{}'
      });
      assert.equal(advanced.product.stageIndex, beforeStage + 1);
    }
  } finally {
    await gateway.close();
  }
});
