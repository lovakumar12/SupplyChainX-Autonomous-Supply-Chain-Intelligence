/**
 * Generates 3,200 serialized EV machines, engines, components, and finished vehicles
 * with crisp product imagery and stage-by-stage location flow metadata.
 */

export const FLOW_STAGES = [
  { key: 'SUPPLIER_PLANT', label: '1. Supplier Factory', zone: 'Upstream Supplier' },
  { key: 'INBOUND_FREIGHT', label: '2. Inbound Freight', zone: 'Corridor Transit' },
  { key: 'GIGA_RAW_WAREHOUSE', label: '3. Giga Raw Warehouse', zone: 'WH-GIGA-01' },
  { key: 'LINE_CHASSIS', label: '4. Chassis & Frame', zone: 'Giga Assembly Bay A' },
  { key: 'LINE_POWERTRAIN', label: '5. EV Motor / Engine', zone: 'Giga Powertrain Bay B' },
  { key: 'LINE_BATTERY_ELECTRONICS', label: '6. Battery & Inverter', zone: 'Giga HV Integration C' },
  { key: 'QA_DYNO_TEST', label: '7. QA & Dyno Test', zone: 'Giga QA Track' },
  { key: 'REGIONAL_HUB', label: '8. Regional EV Hub', zone: 'North / South Hub' },
  { key: 'OUTBOUND_DELIVERY', label: '9. Outbound VRP & Dealer', zone: 'Dealership Network' }
];

const PRODUCT_TEMPLATES = [
  {
    prefix: 'MTR',
    category: 'EV Traction Motors & Engines',
    image: '/assets/ev-motor-engine.svg',
    supplierId: 'SUP-MAGNA',
    supplierName: 'MagnaDrive Powertrains (Industrial Belt East)',
    variants: [
      '220 kW Permanent Magnet Rear Drive Motor',
      '320 kW Dual-Motor AWD Performance Drive Unit',
      '180 kW Axial-Flux Commercial Torque Engine',
      'Hairpin Copper Stator & Rotor Core Assembly',
      'Single-Speed Helical Reduction Gearbox Unit',
      'Oil-Cooled High-RPM Traction Motor Housing'
    ],
    specs: ['400V/800V AC', '97.2% Peak Eff.', '480 Nm Torque'],
    baseCost: 1950
  },
  {
    prefix: 'BAT',
    category: 'Battery Systems & Packs',
    image: '/assets/ev-battery-pack.svg',
    supplierId: 'SUP-APEX',
    supplierName: 'ApexCell Energy (Coastal Port Hub)',
    variants: [
      '62 kWh Structural LFP Battery Pack',
      '88 kWh High-Density NMC Long-Range Pack',
      '105 kWh Commercial Fleet Battery Array',
      'Cell-to-Pack Liquid Cooling Manifold Module',
      'High-Voltage BMS Master Controller Pack',
      '4680 Cylindrical Cell Sub-Module Tray'
    ],
    specs: ['800V DC Architecture', 'Liquid Glycol Cooled', 'IP68 Sealed'],
    baseCost: 7400
  },
  {
    prefix: 'ELC',
    category: 'Power Electronics & ADAS Compute',
    image: '/assets/ev-power-electronics.svg',
    supplierId: 'SUP-SILICON',
    supplierName: 'SiliconCore Semiconductors (Pacific Tech Corridor)',
    variants: [
      '400V Silicon Carbide (SiC) Traction Inverter',
      '800V Dual-Channel SiC Power Inverter',
      'ADAS Vision Control SoC v3 Compute Board',
      '11 kW Bi-Directional On-Board Charger',
      '22 kW Fleet Fast-AC On-Board Charger',
      'HV-to-12V Isolated DC-DC Converter Module'
    ],
    specs: ['SiC MOSFET', '254 TOPS AI', 'ISO 26262 ASIL-D'],
    baseCost: 890
  },
  {
    prefix: 'CHS',
    category: 'Chassis & Giga Body Structures',
    image: '/assets/ev-chassis-assembly.svg',
    supplierId: 'SUP-AEROCAST',
    supplierName: 'AeroCast Metallurgy (Steel Valley Forge)',
    variants: [
      'Giga-Cast Aluminum Unibody Rear Megacasting',
      'Reinforced High-Strength SUV Skateboard Frame',
      'Front Crash-Box & Extruded Subframe Assembly',
      'Commercial Cargo Van Heavy-Duty Ladder Rail',
      'Underbody Titanium Battery Shield Plate',
      '15-inch Cockpit OLED Infotainment Carrier'
    ],
    specs: ['6061-T6 Alloy', 'Giga-Press Cast', '5-Star Crash Rated'],
    baseCost: 2450
  },
  {
    prefix: 'THM',
    category: 'Thermal, Braking & Wheels',
    image: '/assets/ev-thermal-wheels.svg',
    supplierId: 'SUP-LUMINA',
    supplierName: 'LuminaGlass & Thermal (Optics Park South)',
    variants: [
      'Octovalve Heat Pump Thermal Management Unit',
      'Regenerative Brake-by-Wire 4-Piston Caliper Set',
      '19-inch Forged Aero Alloy Wheel Assembly',
      '21-inch Performance Carbon-Aero Wheel Set',
      'Electric Variable-Speed Scroll Compressor',
      'Active Grille Shutter & Radiator Loop Module'
    ],
    specs: ['-30°C to +55°C', 'Regen 0.35g', 'Aero Cd 0.21'],
    baseCost: 680
  },
  {
    prefix: 'VEH',
    category: 'Finished EV Vehicles',
    image: '/assets/ev-vehicles.svg',
    supplierId: 'WH-GIGA-01',
    supplierName: 'VoltDrive Giga Assembly Plant',
    variants: [
      'VoltDrive Sedan S1 — Standard Range RWD',
      'VoltDrive Sedan S1 — Long Range Dual-Motor',
      'VoltDrive SUV X7 — Performance AWD',
      'VoltDrive SUV X7 — Signature 7-Seat Touring',
      'VoltDrive Cargo Van C2 — Urban Logistics 75kWh',
      'VoltDrive Cargo Van C2 — Cold-Chain Fleet Edition'
    ],
    specs: ['540 km WLTP', '0-100 in 3.8s', '250 kW DC Fast Charge'],
    baseCost: 42500
  }
];

const HUBS = [
  { id: 'WH-FIN-NORTH', name: 'North Regional EV Hub (Chicago / Delhi)' },
  { id: 'WH-FIN-SOUTH', name: 'South Regional EV Hub (Atlanta / Bengaluru)' }
];

const DEALERS = [
  { id: 'DLR-01', name: 'Metro Auto EV Flagship (North Metro)' },
  { id: 'DLR-02', name: 'Skyline Fleet Solutions (East Harbor)' },
  { id: 'DLR-03', name: 'SunBelt EV Experience (South Bay)' },
  { id: 'DLR-04', name: 'Central Prime Dealership (Midtown Hub)' },
  { id: 'DLR-05', name: 'GreenHaul Commercial Depot (Logistics Park)' },
  { id: 'DLR-06', name: 'Highland EV Retail (North Ridge)' }
];

const INBOUND_CARRIERS = ['TRK-IN-01 (Heavy Carrier)', 'TRK-IN-02 (Air-Ground Shuttle)', 'RAIL-GIGA-04 (Freight Rail)'];
const OUTBOUND_CARRIERS = ['TRK-OUT-01 (Car Carrier Alpha-8)', 'TRK-OUT-02 (Car Carrier Beta-8)', 'TRK-OUT-03 (Fleet Hauler)'];

function buildStageJourney(product, stageIdx) {
  const hub = HUBS[product.numericId % HUBS.length];
  const dealer = DEALERS[product.numericId % DEALERS.length];
  const inCarrier = INBOUND_CARRIERS[product.numericId % INBOUND_CARRIERS.length];
  const outCarrier = OUTBOUND_CARRIERS[product.numericId % OUTBOUND_CARRIERS.length];
  const lineName =
    product.numericId % 3 === 0 ? 'LINE-S1 (Sedan Bay)' : product.numericId % 3 === 1 ? 'LINE-X7 (SUV Bay)' : 'LINE-C2 (Cargo Bay)';

  const locationByStage = [
    product.supplierName,
    inCarrier,
    'WH-GIGA-01 Raw Material Warehouse',
    `${lineName} — Station 1 (Chassis)`,
    `${lineName} — Station 2 (Motor & Drive Unit)`,
    `${lineName} — Station 3 (Battery & SiC Electronics)`,
    `${lineName} — Station 4 (HV Dyno & QA Track)`,
    hub.name,
    `${outCarrier} → ${dealer.name}`
  ];

  const handoffByStage = [
    'Supplier QA & Packing',
    'GPS Corridor Transit',
    'Automated AS/RS Bin Storage',
    'Robotic Framing & Laser Weld',
    'Powertrain Torque Calibration',
    'High-Voltage Pack Marriage',
    '400kW Dyno & ADAS Calibration',
    'Regional Staging & VRP Queue',
    '2-Opt Multi-Stop Delivery'
  ];

  return FLOW_STAGES.map((st, idx) => ({
    index: idx,
    key: st.key,
    label: st.label,
    zone: st.zone,
    location: locationByStage[idx],
    operation: handoffByStage[idx],
    state: idx < stageIdx ? 'COMPLETED' : idx === stageIdx ? 'CURRENT' : 'UPCOMING'
  }));
}

export function generateProductCatalog(totalCount = 3200) {
  const products = [];
  for (let i = 1; i <= totalCount; i++) {
    const tpl = PRODUCT_TEMPLATES[(i - 1) % PRODUCT_TEMPLATES.length];
    const variantIdx = Math.floor((i - 1) / PRODUCT_TEMPLATES.length) % tpl.variants.length;
    const variantName = tpl.variants[variantIdx];
    const batchNum = 100 + Math.floor((i - 1) / 36);
    const stageIdx = (i * 7 + variantIdx) % FLOW_STAGES.length;
    const stage = FLOW_STAGES[stageIdx];
    const spec = tpl.specs[i % tpl.specs.length];
    const unitCost = Math.round(tpl.baseCost * (0.94 + ((i % 7) * 0.03)));

    const product = {
      id: `PRD-${String(i).padStart(4, '0')}`,
      numericId: i,
      sku: `VD-${tpl.prefix}-${String(i).padStart(4, '0')}`,
      name: `${variantName} #${String(i).padStart(4, '0')}`,
      family: variantName,
      category: tpl.category,
      image: tpl.image,
      spec,
      batchCode: `BCH-${batchNum}`,
      unitCost,
      supplierId: tpl.supplierId,
      supplierName: tpl.supplierName,
      stageIndex: stageIdx,
      stageKey: stage.key,
      stageLabel: stage.label
    };

    const journey = buildStageJourney(product, stageIdx);
    product.currentLocation = journey[stageIdx].location;
    product.nextLocation = journey[Math.min(journey.length - 1, stageIdx + 1)].location;
    product.progressPct = Math.round(((stageIdx + 1) / FLOW_STAGES.length) * 100);
    products.push(product);
  }
  return products;
}

export function getProductJourney(product) {
  return buildStageJourney(product, product.stageIndex);
}
