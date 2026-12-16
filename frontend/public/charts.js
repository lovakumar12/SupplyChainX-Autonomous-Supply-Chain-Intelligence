export function renderForecastChartSvg(modelForecast) {
  if (!modelForecast) return '';
  const history = modelForecast.recentHistory.slice(-14);
  const preds = modelForecast.predictions.slice(0, 14);

  const allValues = [
    ...history.map((h) => h.actual),
    ...preds.map((p) => p.upper90)
  ];
  const maxVal = Math.max(10, ...allValues) * 1.12;
  const w = 540;
  const h = 190;
  const padL = 34;
  const padR = 14;
  const padT = 14;
  const padB = 26;
  const totalPts = history.length + preds.length;
  const xStep = (w - padL - padR) / Math.max(1, totalPts - 1);
  const toX = (i) => padL + i * xStep;
  const toY = (v) => padT + (1 - v / maxVal) * (h - padT - padB);

  const histPath = history
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(pt.actual).toFixed(1)}`)
    .join(' ');

  const startIdx = history.length - 1;
  const lastHist = history[history.length - 1];
  const predPoints = [{ predicted: lastHist.actual }, ...preds];
  const predPath = predPoints
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${toX(startIdx + i).toFixed(1)} ${toY(pt.predicted).toFixed(1)}`)
    .join(' ');

  const upperPts = preds.map((p, i) => `${toX(history.length + i).toFixed(1)},${toY(p.upper90).toFixed(1)}`);
  const lowerPts = [...preds]
    .reverse()
    .map((p, i) => `${toX(history.length + preds.length - 1 - i).toFixed(1)},${toY(p.lower90).toFixed(1)}`);
  const bandPoly = [...upperPts, ...lowerPts].join(' ');

  const splitX = toX(history.length - 1).toFixed(1);

  return `
    <svg viewBox="0 0 ${w} ${h}" style="width:100%; height:190px; background:#0b111e; border-radius:8px; border:1px solid #22304c;">
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${h - padB}" stroke="#22304c" />
      <line x1="${padL}" y1="${h - padB}" x2="${w - padR}" y2="${h - padB}" stroke="#22304c" />
      <line x1="${splitX}" y1="${padT}" x2="${splitX}" y2="${h - padB}" stroke="#64748b" stroke-dasharray="4 3" />
      <polygon points="${bandPoly}" fill="rgba(56, 189, 248, 0.16)" />
      <path d="${histPath}" fill="none" stroke="#94a3b8" stroke-width="2" />
      <path d="${predPath}" fill="none" stroke="#38bdf8" stroke-width="2.4" />
      <text x="${padL + 6}" y="${padT + 10}" fill="#94a3b8" font-size="10">Historical (14d)</text>
      <text x="${Number(splitX) + 6}" y="${padT + 10}" fill="#38bdf8" font-size="10">ML Forecast + 90% CI</text>
      <text x="6" y="${padT + 8}" fill="#64748b" font-size="10">${Math.round(maxVal)}</text>
      <text x="12" y="${h - padB}" fill="#64748b" font-size="10">0</text>
    </svg>
  `;
}

export function renderSupplyChainMapSvg({ suppliers, warehouses, dealers, fleet, routeOptimization }) {
  const sx = (x) => 20 + (x / 100) * 760;
  const sy = (y) => 20 + (y / 100) * 340;

  const trips = routeOptimization?.optimized?.trips || [];
  const routeLines = trips
    .map((trip) => {
      const depot = warehouses.find((w) => w.id === 'WH-GIGA-01') || { x: 48, y: 50 };
      const pts = [depot, ...trip.stops, depot].map((p) => `${sx(p.x)},${sy(p.y)}`).join(' ');
      return `<polyline points="${pts}" fill="none" stroke="rgba(52, 211, 153, 0.55)" stroke-width="2" stroke-dasharray="6 4" />`;
    })
    .join('');

  const truckTrails = fleet
    .filter((t) => t.status === 'IN_TRANSIT')
    .map((t) => {
      const nextId = t.routeStops[t.currentStopIndex + 1] || t.destinationId;
      const target =
        warehouses.find((w) => w.id === nextId) ||
        dealers.find((d) => d.id === nextId) ||
        suppliers.find((s) => s.id === nextId);
      if (!target) return '';
      const color = t.direction === 'INBOUND' ? '#f59e0b' : '#38bdf8';
      return `<line x1="${sx(t.x)}" y1="${sy(t.y)}" x2="${sx(target.x)}" y2="${sy(target.y)}" stroke="${color}" stroke-width="1.8" stroke-dasharray="3 3" />`;
    })
    .join('');

  const supplierNodes = suppliers
    .map(
      (s) => `
      <g>
        <circle cx="${sx(s.x)}" cy="${sy(s.y)}" r="6" fill="#f59e0b" />
        <text x="${sx(s.x) + 9}" y="${sy(s.y) + 4}" fill="#fcd34d" font-size="10">${s.id.replace('SUP-', '')}</text>
      </g>`
    )
    .join('');

  const warehouseNodes = warehouses
    .map(
      (w) => `
      <g>
        <rect x="${sx(w.x) - 8}" y="${sy(w.y) - 8}" width="16" height="16" rx="3" fill="${w.id === 'WH-GIGA-01' ? '#a78bfa' : '#38bdf8'}" />
        <text x="${sx(w.x) - 24}" y="${sy(w.y) - 12}" fill="#e2e8f0" font-size="10.5" font-weight="600">${w.id}</text>
      </g>`
    )
    .join('');

  const dealerNodes = dealers
    .map(
      (d) => `
      <g>
        <circle cx="${sx(d.x)}" cy="${sy(d.y)}" r="6" fill="#34d399" />
        <text x="${sx(d.x) - 18}" y="${sy(d.y) + 16}" fill="#6ee7b7" font-size="10">${d.id}</text>
      </g>`
    )
    .join('');

  const truckNodes = fleet
    .map((t) => {
      const fill = t.status !== 'IN_TRANSIT' ? '#64748b' : t.direction === 'INBOUND' ? '#fbbf24' : '#38bdf8';
      return `
      <g>
        <circle cx="${sx(t.x)}" cy="${sy(t.y)}" r="7.5" fill="${fill}" stroke="#080c14" stroke-width="2" />
        <text x="${sx(t.x) + 10}" y="${sy(t.y) - 4}" fill="#ffffff" font-size="10" font-weight="700">${t.id}</text>
      </g>`;
    })
    .join('');

  return `
    <svg viewBox="0 0 800 380" class="map-svg">
      <text x="16" y="20" fill="#8ea0bf" font-size="11">Amber = Suppliers | Purple = Giga Plant | Cyan = Hubs/Outbound Trucks | Green = Dealerships</text>
      ${routeLines}
      ${truckTrails}
      ${supplierNodes}
      ${warehouseNodes}
      ${dealerNodes}
      ${truckNodes}
    </svg>
  `;
}
