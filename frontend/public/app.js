import { apiGet, apiPost, checkServiceHealth } from './api.js';
import { renderForecastChartSvg, renderSupplyChainMapSvg } from './charts.js';

let currentTab = 'overview';
let forecastHorizon = 14;
let dashboardData = null;
let lastRagResponse = null;
let autoTickTimer = null;

const TAB_TITLES = {
  overview: 'Executive Control Tower',
  manufacturing: 'Giga Plant Manufacturing Lines',
  orders: 'Customer Orders & Demand ML',
  inventory: 'Warehouse Inventory & Stock Shortage AI',
  procurement: 'Supplier Performance & Purchase Order Drafts',
  logistics: 'Fleet Movement & VRP Route Optimization',
  agents: 'Multi-Agent AI Trace & Policy RAG Copilot'
};

function showToast(msg) {
  const el = document.getElementById('toastBanner');
  el.textContent = msg;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 4500);
}

function statusBadge(status) {
  const map = {
    RUNNING: 'badge-ok',
    COMPLETED: 'badge-ok',
    DELIVERED: 'badge-ok',
    RECEIVED: 'badge-ok',
    HEALTHY: 'badge-ok',
    LOW: 'badge-ok',
    IDLE: 'badge-info',
    IN_TRANSIT: 'badge-info',
    IN_PRODUCTION: 'badge-info',
    READY_FOR_DISPATCH: 'badge-info',
    PENDING_BUILD: 'badge-warn',
    WARNING: 'badge-warn',
    MEDIUM: 'badge-warn',
    DRAFT_PENDING_APPROVAL: 'badge-warn',
    ACTION_REQUIRED: 'badge-warn',
    CRITICAL: 'badge-danger',
    HIGH: 'badge-danger',
    ALERT: 'badge-danger',
    HALTED_SHORTAGE: 'badge-danger',
    REJECTED: 'badge-danger'
  };
  return `<span class="badge ${map[status] || 'badge-info'}">${status}</span>`;
}

function renderOverview(d) {
  const haltedCount = d.manufacturing.assemblyLines.filter((l) => l.status === 'HALTED_SHORTAGE').length;
  const activeTrucks = d.logistics.fleet.filter((t) => t.status === 'IN_TRANSIT').length;
  const pendingDrafts = d.purchaseOrders.filter((p) => p.status === 'DRAFT_PENDING_APPROVAL').length;
  const openOrders = d.logistics.orders.filter((o) => o.status !== 'DELIVERED').length;

  return `
    <div class="grid-4">
      <div class="card">
        <div class="kpi-label">Active Customer / Dealer Orders</div>
        <div class="kpi-value">${openOrders}</div>
        <div class="kpi-sub">${d.logistics.orders.filter((o) => o.status === 'READY_FOR_DISPATCH').length} ready for car-carrier dispatch</div>
      </div>
      <div class="card">
        <div class="kpi-label">Giga Plant Lines</div>
        <div class="kpi-value" style="color:${haltedCount ? 'var(--danger)' : 'var(--accent)'}">
          ${d.manufacturing.assemblyLines.length - haltedCount}/${d.manufacturing.assemblyLines.length} Active
        </div>
        <div class="kpi-sub">${haltedCount ? `${haltedCount} halted due to BOM shortage` : 'All active lines nominal'}</div>
      </div>
      <div class="card">
        <div class="kpi-label">Shortage Risks Predicted</div>
        <div class="kpi-value" style="color:${d.inventoryAnalysis.criticalCount ? 'var(--danger)' : 'var(--warn)'}">
          ${d.inventoryAnalysis.criticalCount} Critical / ${d.inventoryAnalysis.warningCount} Warn
        </div>
        <div class="kpi-sub">Service Level Z = ${d.inventoryAnalysis.serviceLevelZ}</div>
      </div>
      <div class="card">
        <div class="kpi-label">AI PO Drafts &amp; Active Fleet</div>
        <div class="kpi-value">${pendingDrafts} Drafts / ${activeTrucks} Trucks</div>
        <div class="kpi-sub">Port Risk ${Math.round(d.externalSignals.portCongestionIndex * 100)}% | Chip Risk ${Math.round(d.externalSignals.semiconductorRiskIndex * 100)}%</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div class="card-title">Live VoltDrive Supply Chain Network &amp; Fleet Telemetry</div>
        <button class="btn btn-primary btn-sm" data-action="dispatch-outbound">Dispatch Ready EVs (VRP)</button>
      </div>
      ${renderSupplyChainMapSvg({
        suppliers: d.suppliers,
        warehouses: d.manufacturing.warehouses,
        dealers: d.logistics.dealers,
        fleet: d.logistics.fleet,
        routeOptimization: d.logistics.routeOptimization
      })}
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <div class="card-title">Assembly Lines Snapshot</div>
          <button class="btn btn-secondary btn-sm" data-goto="manufacturing">Open Plant</button>
        </div>
        <table>
          <thead><tr><th>Line</th><th>Model</th><th>Stage</th><th>Status</th></tr></thead>
          <tbody>
            ${d.manufacturing.assemblyLines
              .map(
                (l) => `<tr>
                  <td><strong>${l.id}</strong></td>
                  <td>${l.modelSku}</td>
                  <td>${l.stage} ${l.activeOrderId ? `(${l.activeOrderId})` : ''}</td>
                  <td>${statusBadge(l.status)}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title">Autonomous Event Stream</div>
        </div>
        <div class="log-list">
          ${d.eventLogs
            .slice(0, 10)
            .map(
              (e) => `<div class="log-item ${e.severity}">
                <strong>[${e.source}]</strong> ${e.message}
              </div>`
            )
            .join('')}
        </div>
      </div>
    </div>
  `;
}

function renderManufacturing(d) {
  return `
    <div class="grid-3 card">
      <div class="card-header">
        <div class="card-title">Giga Plant Assembly Lines (Service :4001)</div>
        <button class="btn btn-primary btn-sm" data-action="tick">Advance Production Tick</button>
      </div>
      <table>
        <thead>
          <tr><th>Line ID</th><th>EV Model</th><th>Status</th><th>Current Order</th><th>Stage</th><th>Ticks Left</th><th>Total Built</th></tr>
        </thead>
        <tbody>
          ${d.manufacturing.assemblyLines
            .map(
              (l) => `<tr>
                <td><strong>${l.id}</strong><br/><small style="color:var(--muted)">${l.name}</small></td>
                <td>${l.modelSku}</td>
                <td>${statusBadge(l.status)}${l.haltReason ? `<div style="color:#fda4af;font-size:11px;margin-top:4px">${l.haltReason}</div>` : ''}</td>
                <td>${l.activeOrderId || '—'}</td>
                <td>${l.stage}</td>
                <td>${l.ticksRemaining}</td>
                <td>${l.totalBuilt}</td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header"><div class="card-title">Finished EV Inventory Across Hubs</div></div>
        <table>
          <thead><tr><th>Facility</th><th>Type</th><th>VD-S1</th><th>VD-X7</th><th>VD-C2</th></tr></thead>
          <tbody>
            ${d.manufacturing.warehouses
              .map(
                (w) => `<tr>
                  <td><strong>${w.name}</strong><br/><small style="color:var(--muted)">${w.city}</small></td>
                  <td>${w.type}</td>
                  <td>${w.finishedVehicles['VD-S1'] || 0}</td>
                  <td>${w.finishedVehicles['VD-X7'] || 0}</td>
                  <td>${w.finishedVehicles['VD-C2'] || 0}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>

      <div class="card">
        <div class="card-header"><div class="card-title">Manufacturing Plant Logs</div></div>
        <div class="log-list">
          ${d.manufacturing.productionLogs
            .slice(0, 12)
            .map((l) => `<div class="log-item ${l.level}"><strong>[${l.lineId}]</strong> ${l.message}</div>`)
            .join('')}
        </div>
      </div>
    </div>
  `;
}

function renderOrdersAndForecast(d) {
  const models = d.manufacturing.evModels;
  return `
    <div class="card">
      <div class="card-header">
        <div class="card-title">Create New Dealer / Customer EV Order (Logistics Service :4002)</div>
      </div>
      <form id="newOrderForm" class="form-row">
        <div class="field">
          <label>EV Model</label>
          <select name="modelSku">
            ${models.map((m) => `<option value="${m.sku}">${m.name} (${m.sku})</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Dealership / Fleet Buyer</label>
          <select name="dealerId">
            ${d.logistics.dealers.map((dl) => `<option value="${dl.id}">${dl.name} (${dl.city})</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Quantity (1-8)</label>
          <input type="number" name="quantity" min="1" max="8" value="2" style="width:90px" />
        </div>
        <div class="field">
          <label>Channel</label>
          <select name="channel">
            <option value="B2B_DEALER">B2B_DEALER</option>
            <option value="D2C_ONLINE">D2C_ONLINE</option>
            <option value="FLEET_COMMERCIAL">FLEET_COMMERCIAL</option>
          </select>
        </div>
        <button class="btn btn-primary" type="submit">Submit Order</button>
      </form>
    </div>

    <div class="card">
      <div class="card-header">
        <div class="card-title">Demand Forecast Horizon &amp; BOM Explosion</div>
        <div style="display:flex;gap:8px;align-items:center">
          <span style="font-size:12px;color:var(--muted)">Forecast Window:</span>
          ${[7, 14, 30]
            .map(
              (h) =>
                `<button class="btn btn-sm ${forecastHorizon === h ? 'btn-primary' : 'btn-secondary'}" data-horizon="${h}">${h} Days</button>`
            )
            .join('')}
        </div>
      </div>
      <div class="kpi-sub">Showing ${forecastHorizon}-day ML demand predictions exploded across ${Object.keys(d.forecast.componentDemand).length} BOM components.</div>
    </div>

    <div class="grid-2">
      ${models
        .map((m) => {
          const fc = d.forecast.modelForecasts[m.sku];
          return `
          <div class="card">
            <div class="card-header">
              <div class="card-title">${m.name} (${m.sku}) — Demand Forecast ML</div>
              <span class="badge badge-info">MAPE ${fc.mapePct}%</span>
            </div>
            ${renderForecastChartSvg(fc)}
            <div class="kpi-sub" style="margin-top:8px">
              Projected Daily Avg: <strong>${fc.avgDailyForecast} EVs/day</strong> | ${forecastHorizon}-Day Total: <strong>${fc.totalHorizonForecast} EVs</strong> (Multiplier ${d.surgeMultiplier}x)
            </div>
          </div>`;
        })
        .join('')}
    </div>

    <div class="card">
      <div class="card-header"><div class="card-title">Live Order Book</div></div>
      <table>
        <thead><tr><th>Order ID</th><th>Channel</th><th>Customer</th><th>Model</th><th>Qty</th><th>Status</th><th>Due Date</th></tr></thead>
        <tbody>
          ${d.logistics.orders
            .map(
              (o) => `<tr>
                <td><strong>${o.id}</strong></td>
                <td>${o.channel}</td>
                <td>${o.customerName}</td>
                <td>${o.modelSku}</td>
                <td>${o.quantity}</td>
                <td>${statusBadge(o.status)}</td>
                <td>${o.dueDate}</td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderInventory(d) {
  return `
    <div class="card">
      <div class="card-header">
        <div class="card-title">Giga Warehouse BOM Inventory &amp; Shortage Prediction (12 SKUs)</div>
        <span class="badge badge-info">Safety Z = ${d.inventoryAnalysis.serviceLevelZ}</span>
      </div>
      <table>
        <thead>
          <tr><th>SKU</th><th>Component</th><th>Stock</th><th>In-Transit</th><th>Daily Burn</th><th>Days of Cover</th><th>Reorder Pt</th><th>EOQ</th><th>Status</th></tr>
        </thead>
        <tbody>
          ${d.inventoryAnalysis.assessments
            .map((a) => {
              const pct = Math.min(100, Math.round((a.stock / a.maxCapacity) * 100));
              const fillClass = a.status === 'CRITICAL' ? 'danger' : a.status === 'WARNING' ? 'warn' : '';
              return `<tr>
                <td><strong>${a.sku}</strong><br/><small style="color:var(--muted)">${a.tier}</small></td>
                <td>${a.name}</td>
                <td style="min-width:110px">
                  ${a.stock} / ${a.maxCapacity}
                  <div class="progress-bar"><div class="progress-fill ${fillClass}" style="width:${pct}%"></div></div>
                </td>
                <td>${a.inTransitQty}</td>
                <td>${a.dailyBurn}/day</td>
                <td><strong>${a.daysOfCover}d</strong></td>
                <td>${a.reorderPoint}</td>
                <td>${a.eoqEstimate}</td>
                <td>${statusBadge(a.status)}</td>
              </tr>`;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderProcurement(d) {
  return `
    <div class="card">
      <div class="card-header">
        <div class="card-title">AI-Generated Purchase Order Drafts (Human-in-the-Loop)</div>
        <button class="btn btn-accent btn-sm" data-action="agent-scan">Generate New PO Drafts</button>
      </div>
      <table>
        <thead>
          <tr><th>PO ID</th><th>Component</th><th>Supplier</th><th>Qty</th><th>Total Cost</th><th>Status</th><th>AI Rationale &amp; Policy Citation</th><th>Action</th></tr>
        </thead>
        <tbody>
          ${d.purchaseOrders
            .map(
              (po) => `<tr>
                <td><strong>${po.id}</strong></td>
                <td>${po.sku}<br/><small style="color:var(--muted)">${po.componentName}</small></td>
                <td>${po.supplierName}</td>
                <td>${po.quantity}</td>
                <td>$${po.totalCost.toLocaleString()}</td>
                <td>${statusBadge(po.status)}</td>
                <td style="max-width:340px;font-size:12px">
                  ${po.rationale}<br/>
                  <span style="color:var(--primary)">${po.policyCitation}</span>
                </td>
                <td>
                  ${
                    po.status === 'DRAFT_PENDING_APPROVAL'
                      ? `<div style="display:flex;gap:6px;align-items:center">
                          <input type="number" min="1" max="500" value="${po.quantity}" data-po-qty="${po.id}" style="width:70px;padding:4px 6px" title="Edit PO quantity before approving" />
                          <button class="btn btn-accent btn-sm" data-approve-po="${po.id}">Approve</button>
                          <button class="btn btn-danger btn-sm" data-reject-po="${po.id}">Reject</button>
                        </div>`
                      : '—'
                  }
                </td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>

    <div class="card">
      <div class="card-header"><div class="card-title">Supplier Performance Scorecard</div></div>
      <table>
        <thead><tr><th>Supplier</th><th>Region</th><th>On-Time %</th><th>Defect %</th><th>Effective Lead Time</th><th>Score</th><th>Risk Tier</th></tr></thead>
        <tbody>
          ${d.suppliers
            .map(
              (s) => `<tr>
                <td><strong>${s.name}</strong><br/><small style="color:var(--muted)">${s.suppliedSkus.join(', ')}</small></td>
                <td>${s.region}</td>
                <td>${s.onTimePct}%</td>
                <td>${s.defectPct}%</td>
                <td>${s.effectiveLeadTimeDays} days (base ${s.leadTimeDays}d)</td>
                <td><strong>${s.score}/100</strong></td>
                <td>${statusBadge(s.riskTier)}</td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderLogistics(d) {
  const opt = d.logistics.routeOptimization;
  return `
    <div class="grid-4">
      <div class="card">
        <div class="kpi-label">Unoptimized Distance</div>
        <div class="kpi-value">${opt.naive.totalDistanceKm} km</div>
        <div class="kpi-sub">Fuel est. $${opt.naive.fuelCostUsd}</div>
      </div>
      <div class="card">
        <div class="kpi-label">2-Opt VRP Optimized Distance</div>
        <div class="kpi-value" style="color:var(--accent)">${opt.optimized.totalDistanceKm} km</div>
        <div class="kpi-sub">Fuel est. $${opt.optimized.fuelCostUsd}</div>
      </div>
      <div class="card">
        <div class="kpi-label">Route Savings</div>
        <div class="kpi-value" style="color:var(--primary)">-${opt.savings.distanceKm} km (${opt.savings.distancePct}%)</div>
        <div class="kpi-sub">Saved $${opt.savings.fuelCostUsd} fuel</div>
      </div>
      <div class="card">
        <div class="kpi-label">Dispatch Ready Orders</div>
        <div class="kpi-value">${opt.stopCount} stops</div>
        <div class="kpi-sub"><button class="btn btn-primary btn-sm" data-action="dispatch-outbound">Dispatch Optimized Fleet</button></div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div class="card-title">Corridor Conditions &amp; External Weather API</div>
        <button class="btn btn-secondary btn-sm" data-action="sync-weather">Sync Live Open-Meteo Weather</button>
      </div>
      <form id="conditionsForm" class="form-row">
        <div class="field">
          <label>Traffic Delay Factor (${d.externalSignals.trafficDelayFactor}x)</label>
          <input type="range" name="trafficDelayFactor" min="1.0" max="2.0" step="0.05" value="${d.externalSignals.trafficDelayFactor}" />
        </div>
        <div class="field">
          <label>Storm Severity (${Math.round(d.externalSignals.weatherStormSeverity * 100)}%)</label>
          <input type="range" name="weatherStormSeverity" min="0" max="1" step="0.05" value="${d.externalSignals.weatherStormSeverity}" />
        </div>
        <button class="btn btn-primary btn-sm" type="submit">Apply &amp; Re-Optimize VRP</button>
      </form>
    </div>

    <div class="card">
      <div class="card-header"><div class="card-title">Live Fleet Map &amp; Optimized VRP Routes</div></div>
      ${renderSupplyChainMapSvg({
        suppliers: d.suppliers,
        warehouses: d.manufacturing.warehouses,
        dealers: d.logistics.dealers,
        fleet: d.logistics.fleet,
        routeOptimization: opt
      })}
    </div>

    <div class="card">
      <div class="card-header"><div class="card-title">Fleet Trucks Telemetry</div></div>
      <table>
        <thead><tr><th>Truck</th><th>Direction</th><th>Status</th><th>Route Stops</th><th>Cargo</th><th>Progress</th><th>ETA</th></tr></thead>
        <tbody>
          ${d.logistics.fleet
            .map(
              (t) => `<tr>
                <td><strong>${t.id}</strong><br/><small style="color:var(--muted)">${t.name}</small></td>
                <td>${t.direction}</td>
                <td>${statusBadge(t.status)}</td>
                <td>${(t.routeStops || []).join(' → ')}</td>
                <td>${t.cargoSummary}</td>
                <td style="min-width:100px">
                  ${t.progressPct}%
                  <div class="progress-bar"><div class="progress-fill" style="width:${t.progressPct}%"></div></div>
                </td>
                <td>${t.etaHours}h</td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderAgentsAndRag(d) {
  const trace = d.lastAgentRun?.trace || [];
  return `
    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <div class="card-title">Multi-Agent AI Execution Trace</div>
          <button class="btn btn-accent btn-sm" data-action="agent-scan">Re-Run Multi-Agent Cycle</button>
        </div>
        <div class="log-list" style="max-height:420px">
          ${trace
            .map(
              (step) => `<div class="log-item ${step.status === 'ALERT' ? 'ALERT' : ''}">
                <div style="display:flex;justify-content:space-between;margin-bottom:4px">
                  <strong>${step.agent} <small style="color:var(--muted)">(${step.role})</small></strong>
                  ${statusBadge(step.status)}
                </div>
                <div>${step.summary}</div>
              </div>`
            )
            .join('')}
        </div>
      </div>

      <div class="card">
        <div class="card-header"><div class="card-title">RAG Policy &amp; Contract Copilot</div></div>
        <form id="ragForm" class="form-row">
          <input
            type="text"
            name="query"
            placeholder="Ask e.g. 'What is the penalty clause for SiliconCore chip delays?'"
            style="flex:1;min-width:240px"
            value="${lastRagResponse?.query || ''}"
          />
          <button class="btn btn-primary" type="submit">Ask RAG</button>
        </form>
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">
          <button class="chip chip-neutral" data-rag-preset="What happens if SiliconCore delays CHIP-ADAS-V3?">SiliconCore Clause 4.2</button>
          <button class="chip chip-neutral" data-rag-preset="When do we dual-source batteries to VoltCore?">Battery Dual-Source Policy</button>
          <button class="chip chip-neutral" data-rag-preset="What is the approval threshold for purchase orders and VRP truck capacity?">PO &amp; VRP SOPs</button>
        </div>
        ${
          lastRagResponse
            ? `<div class="rag-answer">${lastRagResponse.answer}</div>`
            : `<div class="rag-answer" style="color:var(--muted)">Ask a question to search VoltDrive supplier contracts, SLA penalty clauses, and SOP playbooks combined with live telemetry.</div>`
        }
      </div>
    </div>
  `;
}

function renderActiveView() {
  if (!dashboardData) return;
  document.getElementById('pageTitle').textContent = TAB_TITLES[currentTab] || 'Control Tower';
  document.getElementById('tickBadge').textContent = `Tick #${dashboardData.meta.simulationTick}`;

  const container = document.getElementById('viewContainer');
  if (currentTab === 'overview') container.innerHTML = renderOverview(dashboardData);
  else if (currentTab === 'manufacturing') container.innerHTML = renderManufacturing(dashboardData);
  else if (currentTab === 'orders') container.innerHTML = renderOrdersAndForecast(dashboardData);
  else if (currentTab === 'inventory') container.innerHTML = renderInventory(dashboardData);
  else if (currentTab === 'procurement') container.innerHTML = renderProcurement(dashboardData);
  else if (currentTab === 'logistics') container.innerHTML = renderLogistics(dashboardData);
  else if (currentTab === 'agents') container.innerHTML = renderAgentsAndRag(dashboardData);

  wireDynamicHandlers();
}

async function refreshDashboard() {
  try {
    const [data, health] = await Promise.all([apiGet(`/api/dashboard?horizon=${forecastHorizon}`), checkServiceHealth()]);
    dashboardData = data;
    const healthEl = document.getElementById('serviceHealth');
    healthEl.innerHTML = `
      <h3>Microservices</h3>
      ${health.map((h) => `<div class="health-row"><span class="dot ${h.ok ? 'ok' : 'err'}"></span> ${h.name}</div>`).join('')}
    `;
    renderActiveView();
  } catch (err) {
    document.getElementById('viewContainer').innerHTML = `<div class="card" style="border-color:var(--danger)">Error connecting to SupplyChainX backend: ${err.message}</div>`;
  }
}

function wireDynamicHandlers() {
  document.querySelectorAll('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.goto));
  });

  document.querySelectorAll('[data-action="tick"]').forEach((btn) => {
    btn.addEventListener('click', handleTick);
  });

  document.querySelectorAll('[data-action="agent-scan"]').forEach((btn) => {
    btn.addEventListener('click', handleAgentScan);
  });

  document.querySelectorAll('[data-action="dispatch-outbound"]').forEach((btn) => {
    btn.addEventListener('click', handleDispatchOutbound);
  });

  document.querySelectorAll('[data-approve-po]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.approvePo;
      const qtyInput = document.querySelector(`[data-po-qty="${id}"]`);
      const quantity = qtyInput ? Number(qtyInput.value) : undefined;
      const res = await apiPost(`/api/purchase-orders/${id}/approve`, { quantity });
      showToast(`Approved ${id} (${res.purchaseOrder.quantity} units)! Dispatched ${res.truck?.id}.`);
      await refreshDashboard();
    });
  });

  document.querySelectorAll('[data-horizon]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      forecastHorizon = Number(btn.dataset.horizon);
      await refreshDashboard();
    });
  });

  document.querySelectorAll('[data-action="sync-weather"]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const res = await apiPost('/api/external/sync-weather', {});
      showToast(`Weather synced (${res.source}): Storm ${Math.round(res.externalSignals.weatherStormSeverity * 100)}%, Traffic ${res.externalSignals.trafficDelayFactor}x.`);
      await refreshDashboard();
    });
  });

  const condForm = document.getElementById('conditionsForm');
  if (condForm) {
    condForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(condForm);
      await apiPost('/api/logistics/conditions', {
        trafficDelayFactor: Number(fd.get('trafficDelayFactor')),
        weatherStormSeverity: Number(fd.get('weatherStormSeverity'))
      });
      showToast('Updated corridor traffic & weather conditions; VRP routes recalculated.');
      await refreshDashboard();
    });
  }

  document.querySelectorAll('[data-reject-po]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.rejectPo;
      await apiPost(`/api/purchase-orders/${id}/reject`, {});
      showToast(`Rejected ${id}.`);
      await refreshDashboard();
    });
  });

  const orderForm = document.getElementById('newOrderForm');
  if (orderForm) {
    orderForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(orderForm);
      const res = await apiPost('/api/orders', {
        modelSku: fd.get('modelSku'),
        dealerId: fd.get('dealerId'),
        quantity: Number(fd.get('quantity')),
        channel: fd.get('channel')
      });
      showToast(`Order ${res.order.id} created and queued for Giga Plant manufacturing.`);
      await refreshDashboard();
    });
  }

  const ragForm = document.getElementById('ragForm');
  if (ragForm) {
    ragForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const query = new FormData(ragForm).get('query');
      if (!query) return;
      lastRagResponse = await apiPost('/api/rag/query', { query });
      renderActiveView();
    });
  }

  document.querySelectorAll('[data-rag-preset]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      lastRagResponse = await apiPost('/api/rag/query', { query: btn.dataset.ragPreset });
      renderActiveView();
    });
  });
}

function switchTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.nav-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  renderActiveView();
}

async function handleTick() {
  await apiPost('/api/simulation/tick', {});
  await refreshDashboard();
}

async function handleAgentScan() {
  const res = await apiPost('/api/agents/run', {});
  const count = res.lastAgentRun?.generatedDrafts?.length || 0;
  showToast(`Multi-Agent AI scan complete (${count} new PO draft(s) generated).`);
  await refreshDashboard();
}

async function handleDispatchOutbound() {
  const res = await apiPost('/api/logistics/dispatch-outbound', {});
  const count = res.dispatched?.length || 0;
  showToast(count ? `Dispatched ${count} VRP-optimized car-carrier truck(s)!` : res.message);
  await refreshDashboard();
}

// Static shell handlers
document.querySelectorAll('.nav-btn').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

document.getElementById('btnTick').addEventListener('click', handleTick);
document.getElementById('btnAgentScan').addEventListener('click', handleAgentScan);
document.getElementById('btnSimOrder').addEventListener('click', async () => {
  const res = await apiPost('/api/orders/simulate', {});
  showToast(`Simulated order ${res.order.id}: ${res.order.quantity}x ${res.order.modelSku}`);
  await refreshDashboard();
});

document.getElementById('btnReset').addEventListener('click', async () => {
  await apiPost('/api/simulation/reset', {});
  lastRagResponse = null;
  showToast('All 3 services reset to initial VoltDrive Motors demo state.');
  await refreshDashboard();
});

document.querySelectorAll('[data-scenario]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const scenario = btn.dataset.scenario;
    await apiPost('/api/simulation/scenario', { scenario });
    showToast(`Scenario applied: ${scenario} — Multi-Agent AI re-evaluated risks.`);
    await refreshDashboard();
  });
});

document.getElementById('autoTickToggle').addEventListener('change', (e) => {
  if (e.target.checked) {
    autoTickTimer = setInterval(handleTick, 4000);
    showToast('Auto-tick enabled (advancing every 4 seconds).');
  } else {
    clearInterval(autoTickTimer);
    autoTickTimer = null;
    showToast('Auto-tick paused.');
  }
});

refreshDashboard();
