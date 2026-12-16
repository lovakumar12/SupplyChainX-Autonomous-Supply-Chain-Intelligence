import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const GENERATED_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(__dirname, 'generated');
export const STATE_FILE = path.join(GENERATED_DIR, 'store.json');

// Deterministic pseudo-random generator so dummy data is reproducible
function createRng(seed = 20261216) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function buildInitialState() {
  const rng = createRng(424242);

  const evModels = [
    {
      sku: 'VD-S1',
      name: 'VoltDrive Sedan S1',
      segment: 'Passenger Sedan',
      unitPrice: 38500,
      buildTicks: 3,
      bom: {
        'BAT-LFP-62': 1,
        'MCU-SIC-400': 1,
        'CHIP-ADAS-V3': 2,
        'MTR-PM-220': 1,
        'CHS-ALU-S1': 1,
        'BRK-RGN-B2': 1,
        'DSP-OLED-15': 1,
        'HVAC-HP-EV': 1,
        'CHG-OBC-11': 1,
        'WHL-AERO-19': 1
      }
    },
    {
      sku: 'VD-X7',
      name: 'VoltDrive SUV X7 AWD',
      segment: 'Performance SUV',
      unitPrice: 56000,
      buildTicks: 4,
      bom: {
        'BAT-NMC-88': 1,
        'MCU-SIC-400': 2,
        'CHIP-ADAS-V3': 2,
        'MTR-PM-220': 2,
        'CHS-STL-X7': 1,
        'BRK-RGN-B2': 1,
        'DSP-OLED-15': 1,
        'HVAC-HP-EV': 1,
        'CHG-OBC-11': 1,
        'WHL-AERO-19': 1
      }
    },
    {
      sku: 'VD-C2',
      name: 'VoltDrive Cargo Van C2',
      segment: 'Commercial Fleet',
      unitPrice: 44000,
      buildTicks: 3,
      bom: {
        'BAT-LFP-62': 1,
        'MCU-SIC-400': 1,
        'CHIP-ADAS-V3': 1,
        'MTR-PM-220': 1,
        'CHS-STL-X7': 1,
        'BRK-RGN-B2': 1,
        'HVAC-HP-EV': 1,
        'CHG-OBC-11': 1,
        'WHL-AERO-19': 1
      }
    }
  ];

  const components = [
    {
      sku: 'BAT-LFP-62',
      name: '62 kWh LFP Battery Pack',
      category: 'Energy Storage',
      tier: 'TIER_1',
      unitCost: 6800,
      holdingCostPerDay: 6.5,
      stock: 46,
      maxCapacity: 240,
      primarySupplierId: 'SUP-APEX',
      secondarySupplierId: 'SUP-VOLTCORE'
    },
    {
      sku: 'BAT-NMC-88',
      name: '88 kWh NMC Long-Range Battery',
      category: 'Energy Storage',
      tier: 'TIER_1',
      unitCost: 10200,
      holdingCostPerDay: 9.0,
      stock: 22,
      maxCapacity: 180,
      primarySupplierId: 'SUP-APEX',
      secondarySupplierId: 'SUP-VOLTCORE'
    },
    {
      sku: 'CHIP-ADAS-V3',
      name: 'ADAS Vision Control SoC v3',
      category: 'Semiconductors',
      tier: 'TIER_1',
      unitCost: 620,
      holdingCostPerDay: 1.2,
      stock: 34, // Intentionally tight so AI shortage prediction triggers realistically!
      maxCapacity: 500,
      primarySupplierId: 'SUP-SILICON',
      secondarySupplierId: 'SUP-NANOFAB'
    },
    {
      sku: 'MCU-SIC-400',
      name: '400V SiC Power Inverter',
      category: 'Power Electronics',
      tier: 'TIER_1',
      unitCost: 1150,
      holdingCostPerDay: 1.8,
      stock: 52,
      maxCapacity: 350,
      primarySupplierId: 'SUP-SILICON',
      secondarySupplierId: 'SUP-NANOFAB'
    },
    {
      sku: 'MTR-PM-220',
      name: '220 kW Permanent Magnet Motor',
      category: 'Powertrain',
      tier: 'TIER_1',
      unitCost: 1950,
      holdingCostPerDay: 2.5,
      stock: 74,
      maxCapacity: 300,
      primarySupplierId: 'SUP-MAGNA',
      secondarySupplierId: null
    },
    {
      sku: 'CHS-ALU-S1',
      name: 'Aluminum Unibody Frame (S1)',
      category: 'Body & Chassis',
      tier: 'TIER_2',
      unitCost: 2400,
      holdingCostPerDay: 3.1,
      stock: 60,
      maxCapacity: 180,
      primarySupplierId: 'SUP-AEROCAST',
      secondarySupplierId: null
    },
    {
      sku: 'CHS-STL-X7',
      name: 'Reinforced EV Platform Frame (X7/C2)',
      category: 'Body & Chassis',
      tier: 'TIER_2',
      unitCost: 2900,
      holdingCostPerDay: 3.6,
      stock: 58,
      maxCapacity: 180,
      primarySupplierId: 'SUP-AEROCAST',
      secondarySupplierId: null
    },
    {
      sku: 'BRK-RGN-B2',
      name: 'Regenerative Brake-by-Wire Kit',
      category: 'Powertrain',
      tier: 'TIER_2',
      unitCost: 540,
      holdingCostPerDay: 0.9,
      stock: 96,
      maxCapacity: 320,
      primarySupplierId: 'SUP-MAGNA',
      secondarySupplierId: null
    },
    {
      sku: 'DSP-OLED-15',
      name: '15-inch Cockpit OLED Display',
      category: 'Interior Electronics',
      tier: 'TIER_2',
      unitCost: 480,
      holdingCostPerDay: 0.8,
      stock: 80,
      maxCapacity: 300,
      primarySupplierId: 'SUP-LUMINA',
      secondarySupplierId: null
    },
    {
      sku: 'HVAC-HP-EV',
      name: 'Octovalve Heat Pump HVAC',
      category: 'Thermal',
      tier: 'TIER_2',
      unitCost: 610,
      holdingCostPerDay: 1.0,
      stock: 88,
      maxCapacity: 280,
      primarySupplierId: 'SUP-LUMINA',
      secondarySupplierId: null
    },
    {
      sku: 'CHG-OBC-11',
      name: '11 kW Bi-Directional On-Board Charger',
      category: 'Power Electronics',
      tier: 'TIER_2',
      unitCost: 430,
      holdingCostPerDay: 0.7,
      stock: 92,
      maxCapacity: 320,
      primarySupplierId: 'SUP-LUMINA',
      secondarySupplierId: null
    },
    {
      sku: 'WHL-AERO-19',
      name: '19-inch Aero Alloy Wheel Set (4x)',
      category: 'Body & Chassis',
      tier: 'TIER_2',
      unitCost: 780,
      holdingCostPerDay: 1.4,
      stock: 105,
      maxCapacity: 320,
      primarySupplierId: 'SUP-AEROCAST',
      secondarySupplierId: null
    }
  ];

  const suppliers = [
    {
      id: 'SUP-APEX',
      name: 'ApexCell Energy',
      region: 'Coastal Port Hub',
      x: 12,
      y: 78,
      leadTimeDays: 7,
      leadTimeStdDays: 1.8,
      moq: 20,
      priceMultiplier: 1.0,
      suppliedSkus: ['BAT-LFP-62', 'BAT-NMC-88'],
      shipmentsTotal: 42,
      shipmentsOnTime: 38,
      defectRate: 0.008,
      contractClause: 'Section 1: Penalty Clause 1.4 (2.5% rebate after >3d delay)'
    },
    {
      id: 'SUP-VOLTCORE',
      name: 'VoltCore Battery Works',
      region: 'Midwest Rail Depot',
      x: 24,
      y: 22,
      leadTimeDays: 4,
      leadTimeStdDays: 0.6,
      moq: 15,
      priceMultiplier: 1.06,
      suppliedSkus: ['BAT-LFP-62', 'BAT-NMC-88'],
      shipmentsTotal: 26,
      shipmentsOnTime: 25,
      defectRate: 0.005,
      contractClause: 'Section 1: Approved domestic dual-source backup'
    },
    {
      id: 'SUP-SILICON',
      name: 'SiliconCore Semiconductors',
      region: 'Pacific Tech Corridor',
      x: 8,
      y: 34,
      leadTimeDays: 12,
      leadTimeStdDays: 3.1,
      moq: 50,
      priceMultiplier: 1.0,
      suppliedSkus: ['CHIP-ADAS-V3', 'MCU-SIC-400'],
      shipmentsTotal: 35,
      shipmentsOnTime: 27,
      defectRate: 0.021,
      contractClause: 'Section 2: Penalty Clause 4.2 (dual-source authorized if defect >2% or variance >4d)'
    },
    {
      id: 'SUP-NANOFAB',
      name: 'NanoFab Microelectronics',
      region: 'Domestic Air Hub',
      x: 28,
      y: 62,
      leadTimeDays: 3,
      leadTimeStdDays: 0.5,
      moq: 40,
      priceMultiplier: 1.09,
      suppliedSkus: ['CHIP-ADAS-V3', 'MCU-SIC-400'],
      shipmentsTotal: 19,
      shipmentsOnTime: 19,
      defectRate: 0.004,
      contractClause: 'Section 2: Expedited air-freight dual-source partner'
    },
    {
      id: 'SUP-MAGNA',
      name: 'MagnaDrive Powertrains',
      region: 'Industrial Belt East',
      x: 36,
      y: 84,
      leadTimeDays: 6,
      leadTimeStdDays: 1.0,
      moq: 25,
      priceMultiplier: 1.0,
      suppliedSkus: ['MTR-PM-220', 'BRK-RGN-B2'],
      shipmentsTotal: 50,
      shipmentsOnTime: 47,
      defectRate: 0.006,
      contractClause: 'Section 3: 5% volume discount on orders >= 120 units'
    },
    {
      id: 'SUP-AEROCAST',
      name: 'AeroCast Metallurgy',
      region: 'Steel Valley Forge',
      x: 32,
      y: 15,
      leadTimeDays: 5,
      leadTimeStdDays: 0.9,
      moq: 20,
      priceMultiplier: 1.0,
      suppliedSkus: ['CHS-ALU-S1', 'CHS-STL-X7', 'WHL-AERO-19'],
      shipmentsTotal: 48,
      shipmentsOnTime: 46,
      defectRate: 0.007,
      contractClause: 'Section 3: Heavy flatbed SLA 5 days'
    },
    {
      id: 'SUP-LUMINA',
      name: 'LuminaGlass & Thermal',
      region: 'Optics Park South',
      x: 20,
      y: 90,
      leadTimeDays: 8,
      leadTimeStdDays: 1.4,
      moq: 30,
      priceMultiplier: 1.0,
      suppliedSkus: ['DSP-OLED-15', 'HVAC-HP-EV', 'CHG-OBC-11'],
      shipmentsTotal: 38,
      shipmentsOnTime: 35,
      defectRate: 0.011,
      contractClause: 'Section 3: Fragile climate-controlled SLA 8 days'
    }
  ];

  const warehouses = [
    {
      id: 'WH-GIGA-01',
      name: 'VoltDrive Giga Plant & Raw Warehouse',
      type: 'RAW_AND_FACTORY',
      city: 'Austin / Pune Giga Campus',
      x: 48,
      y: 50,
      finishedVehicles: { 'VD-S1': 6, 'VD-X7': 4, 'VD-C2': 5 }
    },
    {
      id: 'WH-FIN-NORTH',
      name: 'North Regional EV Hub',
      type: 'FINISHED_GOODS',
      city: 'Chicago / Delhi Hub',
      x: 68,
      y: 24,
      finishedVehicles: { 'VD-S1': 11, 'VD-X7': 7, 'VD-C2': 4 }
    },
    {
      id: 'WH-FIN-SOUTH',
      name: 'South Regional EV Hub',
      type: 'FINISHED_GOODS',
      city: 'Atlanta / Bengaluru Hub',
      x: 66,
      y: 78,
      finishedVehicles: { 'VD-S1': 8, 'VD-X7': 5, 'VD-C2': 6 }
    }
  ];

  const dealers = [
    { id: 'DLR-01', name: 'Metro Auto EV Flagship', city: 'North Metro', x: 84, y: 14, windowStart: 8, windowEnd: 14 },
    { id: 'DLR-02', name: 'Skyline Fleet Solutions', city: 'East Harbor', x: 92, y: 38, windowStart: 9, windowEnd: 17 },
    { id: 'DLR-03', name: 'SunBelt EV Experience', city: 'South Bay', x: 88, y: 86, windowStart: 10, windowEnd: 18 },
    { id: 'DLR-04', name: 'Central Prime Dealership', city: 'Midtown Hub', x: 76, y: 52, windowStart: 8, windowEnd: 16 },
    { id: 'DLR-05', name: 'GreenHaul Commercial Depot', city: 'Logistics Park', x: 94, y: 64, windowStart: 7, windowEnd: 15 },
    { id: 'DLR-06', name: 'Highland EV Retail', city: 'North Ridge', x: 62, y: 10, windowStart: 9, windowEnd: 17 }
  ];

  // Generate 180 days of daily demand history ending yesterday
  const demandHistory = [];
  const today = new Date('2026-12-16T00:00:00Z');
  for (let d = 180; d >= 1; d--) {
    const dt = new Date(today.getTime() - d * 86400000);
    const dayIdx = 180 - d;
    const dow = dt.getUTCDay(); // 0=Sun..6=Sat
    const weekendFactor = dow === 0 || dow === 6 ? 1.24 : 0.94;
    const quarterEndBoost = dt.getUTCDate() >= 25 && (dt.getUTCMonth() % 3 === 2) ? 1.32 : 1.0;
    const seasonalWave = 1 + 0.14 * Math.sin((2 * Math.PI * dayIdx) / 30);

    const s1 = Math.max(2, Math.round((5.2 + dayIdx * 0.018) * weekendFactor * quarterEndBoost * seasonalWave + (rng() - 0.5) * 2.2));
    const x7 = Math.max(1, Math.round((3.4 + dayIdx * 0.014) * weekendFactor * quarterEndBoost * seasonalWave + (rng() - 0.5) * 1.8));
    const c2 = Math.max(1, Math.round((2.6 + dayIdx * 0.011) * (dow >= 1 && dow <= 5 ? 1.15 : 0.72) * quarterEndBoost + (rng() - 0.5) * 1.4));

    demandHistory.push({
      date: dt.toISOString().slice(0, 10),
      'VD-S1': s1,
      'VD-X7': x7,
      'VD-C2': c2
    });
  }

  const assemblyLines = [
    {
      id: 'LINE-S1',
      name: 'Sedan S1 Assembly Line',
      modelSku: 'VD-S1',
      status: 'RUNNING',
      haltReason: null,
      activeOrderId: 'ORD-1002',
      stage: 'POWERTRAIN',
      ticksRemaining: 2,
      totalBuilt: 148
    },
    {
      id: 'LINE-X7',
      name: 'SUV X7 AWD Assembly Line',
      modelSku: 'VD-X7',
      status: 'RUNNING',
      haltReason: null,
      activeOrderId: 'ORD-1003',
      stage: 'BATTERY_PACK',
      ticksRemaining: 1,
      totalBuilt: 94
    },
    {
      id: 'LINE-C2',
      name: 'Cargo Van C2 Fleet Line',
      modelSku: 'VD-C2',
      status: 'IDLE',
      haltReason: null,
      activeOrderId: null,
      stage: 'IDLE',
      ticksRemaining: 0,
      totalBuilt: 67
    }
  ];

  const orders = [
    {
      id: 'ORD-1001',
      channel: 'B2B_DEALER',
      customerName: 'Metro Auto EV Flagship',
      dealerId: 'DLR-01',
      modelSku: 'VD-S1',
      quantity: 4,
      priority: 'HIGH',
      status: 'READY_FOR_DISPATCH',
      createdAt: '2026-12-15T09:15:00Z',
      dueDate: '2026-12-18'
    },
    {
      id: 'ORD-1002',
      channel: 'D2C_ONLINE',
      customerName: 'Direct Retail Batch #44',
      dealerId: 'DLR-04',
      modelSku: 'VD-S1',
      quantity: 2,
      priority: 'NORMAL',
      status: 'IN_PRODUCTION',
      createdAt: '2026-12-15T14:20:00Z',
      dueDate: '2026-12-19'
    },
    {
      id: 'ORD-1003',
      channel: 'B2B_DEALER',
      customerName: 'SunBelt EV Experience',
      dealerId: 'DLR-03',
      modelSku: 'VD-X7',
      quantity: 3,
      priority: 'HIGH',
      status: 'IN_PRODUCTION',
      createdAt: '2026-12-15T16:40:00Z',
      dueDate: '2026-12-19'
    },
    {
      id: 'ORD-1004',
      channel: 'FLEET_COMMERCIAL',
      customerName: 'GreenHaul Commercial Depot',
      dealerId: 'DLR-05',
      modelSku: 'VD-C2',
      quantity: 5,
      priority: 'HIGH',
      status: 'PENDING_BUILD',
      createdAt: '2026-12-16T06:10:00Z',
      dueDate: '2026-12-20'
    },
    {
      id: 'ORD-1005',
      channel: 'B2B_DEALER',
      customerName: 'Skyline Fleet Solutions',
      dealerId: 'DLR-02',
      modelSku: 'VD-X7',
      quantity: 4,
      priority: 'NORMAL',
      status: 'PENDING_BUILD',
      createdAt: '2026-12-16T07:30:00Z',
      dueDate: '2026-12-21'
    },
    {
      id: 'ORD-1006',
      channel: 'B2B_DEALER',
      customerName: 'Highland EV Retail',
      dealerId: 'DLR-06',
      modelSku: 'VD-S1',
      quantity: 3,
      priority: 'NORMAL',
      status: 'READY_FOR_DISPATCH',
      createdAt: '2026-12-14T11:00:00Z',
      dueDate: '2026-12-17'
    }
  ];

  const fleet = [
    {
      id: 'TRK-IN-01',
      name: 'Inbound Heavy Carrier #1',
      direction: 'INBOUND',
      status: 'IN_TRANSIT',
      originId: 'SUP-APEX',
      destinationId: 'WH-GIGA-01',
      routeStops: ['SUP-APEX', 'WH-GIGA-01'],
      currentStopIndex: 0,
      progressPct: 62,
      x: 34,
      y: 61,
      capacity: 120,
      cargoSummary: '40x BAT-LFP-62 Packs',
      cargoItems: [{ sku: 'BAT-LFP-62', qty: 40 }],
      etaHours: 4.5,
      distanceKm: 310,
      poId: 'PO-9001'
    },
    {
      id: 'TRK-OUT-01',
      name: 'Car Carrier Alpha-8',
      direction: 'OUTBOUND',
      status: 'IN_TRANSIT',
      originId: 'WH-GIGA-01',
      destinationId: 'DLR-01',
      routeStops: ['WH-GIGA-01', 'WH-FIN-NORTH', 'DLR-01', 'DLR-06'],
      currentStopIndex: 1,
      progressPct: 45,
      x: 75,
      y: 20,
      capacity: 8,
      cargoSummary: '4x VD-S1, 3x VD-S1 (ORD-1001, ORD-1006)',
      cargoItems: [
        { orderId: 'ORD-1001', sku: 'VD-S1', qty: 4, dealerId: 'DLR-01' },
        { orderId: 'ORD-1006', sku: 'VD-S1', qty: 3, dealerId: 'DLR-06' }
      ],
      etaHours: 3.2,
      distanceKm: 245,
      poId: null
    },
    {
      id: 'TRK-OUT-02',
      name: 'Car Carrier Beta-8',
      direction: 'OUTBOUND',
      status: 'IDLE',
      originId: 'WH-GIGA-01',
      destinationId: 'WH-GIGA-01',
      routeStops: ['WH-GIGA-01'],
      currentStopIndex: 0,
      progressPct: 0,
      x: 48,
      y: 50,
      capacity: 8,
      cargoSummary: 'Standby at Giga Plant',
      cargoItems: [],
      etaHours: 0,
      distanceKm: 0,
      poId: null
    },
    {
      id: 'TRK-IN-02',
      name: 'Expedited Air-Ground Shuttle',
      direction: 'INBOUND',
      status: 'IDLE',
      originId: 'WH-GIGA-01',
      destinationId: 'WH-GIGA-01',
      routeStops: ['WH-GIGA-01'],
      currentStopIndex: 0,
      progressPct: 0,
      x: 48,
      y: 50,
      capacity: 200,
      cargoSummary: 'Standby for urgent supplier PO',
      cargoItems: [],
      etaHours: 0,
      distanceKm: 0,
      poId: null
    }
  ];

  const purchaseOrders = [
    {
      id: 'PO-9001',
      sku: 'BAT-LFP-62',
      componentName: '62 kWh LFP Battery Pack',
      supplierId: 'SUP-APEX',
      supplierName: 'ApexCell Energy',
      quantity: 40,
      unitCost: 6800,
      totalCost: 272000,
      status: 'IN_TRANSIT',
      createdAt: '2026-12-14T10:00:00Z',
      rationale: 'Routine replenishment before weekly Sedan S1 & Cargo Van C2 runs.',
      policyCitation: 'Section 1: ApexCell SLA 7 days, MOQ 20'
    }
  ];

  const externalSignals = {
    portCongestionIndex: 0.34, // 0..1
    semiconductorRiskIndex: 0.42, // 0..1
    weatherStormSeverity: 0.18, // 0..1
    trafficDelayFactor: 1.08, // multiplier >= 1.0
    lithiumPriceIndex: 104.2,
    activeAlerts: []
  };

  return {
    meta: {
      companyName: 'VoltDrive Motors',
      simulationTick: 1,
      lastUpdated: '2026-12-16T08:00:00Z'
    },
    evModels,
    components,
    suppliers,
    warehouses,
    dealers,
    demandHistory,
    assemblyLines,
    orders,
    fleet,
    purchaseOrders,
    externalSignals,
    eventLogs: [
      {
        id: 'EVT-1',
        timestamp: '2026-12-16T08:00:00Z',
        source: 'SYSTEM',
        severity: 'INFO',
        message: 'VoltDrive Motors SupplyChainX replica initialized with 180 days of EV demand history.'
      }
    ]
  };
}

export function writeState(state) {
  fs.mkdirSync(GENERATED_DIR, { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
}

export function readOrSeedState() {
  if (!fs.existsSync(STATE_FILE)) {
    const initial = buildInitialState();
    writeState(initial);
    return initial;
  }
  return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
}

// Allow running directly via `npm run seed`
const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
  const fresh = buildInitialState();
  writeState(fresh);
  console.log(`Seeded VoltDrive Motors state at ${STATE_FILE}`);
  console.log(`- EV Models: ${fresh.evModels.length}, BOM Components: ${fresh.components.length}`);
  console.log(`- Suppliers: ${fresh.suppliers.length}, Dealers: ${fresh.dealers.length}`);
  console.log(`- Demand History Days: ${fresh.demandHistory.length}`);
}
