# VoltDrive Motors — Autonomous Procurement & Manufacturing SOPs

## SOP-01: Assembly Line Shortage Prevention & Safety Stock
- Critical Assembly Rule: No EV assembly line (`LINE-S1`, `LINE-X7`, `LINE-C2`) may operate with fewer than **3 days of cover** on Tier-1 bottleneck parts (`BAT-LFP-62`, `BAT-NMC-88`, `CHIP-ADAS-V3`, `MCU-SIC-400`).
- **Auto-Draft Purchase Order Trigger**: Whenever `daysOfCover <= leadTimeDays + safetyBufferDays (3 days)`, the Procurement Agent must immediately generate a **PO Draft** sized using Economic Order Quantity (EOQ) rounded up to supplier MOQ, capped at 85% of available Giga Warehouse bin capacity.
- Human-in-the-Loop Approval: AI-generated PO drafts under **\$250,000** may be fast-tracked by Operations Managers; drafts >= **\$250,000** require Executive Procurement sign-off and dual-source risk justification.

## SOP-02: Logistics & Vehicle Carrier Dispatch Policy
- Outbound car-carrier trucks have a maximum capacity of **8 EVs per truck** (`VD-S1`, `VD-X7`, or `VD-C2`).
- Dealership delivery time windows must be respected within **+/- 2 hours** of scheduled arrival.
- During severe weather alerts (Storm Severity >= 0.7) or highway congestion (>= 0.65), the Logistics Agent must re-run 2-opt VRP route optimization and prioritize hubs with highest backlog orders.

## SOP-03: Past Disruption Playbook — Q3 Semiconductor Crunch
- Incident Summary: In Q3, SiliconCore suffered a fab yield drop causing a 9-day delay on `CHIP-ADAS-V3`, halting `LINE-S1` for 48 hours.
- Lesson Learned: When external API Semiconductor/Port Risk Index > **0.65**, pre-emptively raise `CHIP-ADAS-V3` safety stock multiplier from **1.65 (95% service level)** to **2.33 (99% service level)** and shift 40% volume to `SUP-NANOFAB`.
