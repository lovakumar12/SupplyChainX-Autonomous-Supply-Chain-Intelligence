# SupplyChainX — Autonomous Supply Chain Intelligence (VoltDrive Motors EV Replica)

> **Live Deployment:** [SupplyChainX — VoltDrive Motors Control Tower](https://supplychainx-voltdrive.onrender.com/)  
> *(Note: Hosted on Render free tier — initial load after idle may take ~30–50 seconds to wake up.)*

A production-ready, zero-dependency Node.js 24 microservices replica of an EV & Automotive manufacturer (**VoltDrive Motors**) powered by **SupplyChainX** autonomous intelligence: Demand Forecasting ML, Stock Shortage Prediction, Supplier Scoring, EOQ + Dual-Source Procurement Optimization, 2-Opt VRP Route Optimization, RAG Policy Grounding, and Multi-Agent AI PO Drafting.

## Architecture (Separate Services + Cloud Gateway)

1. **`frontend/` (`:5173`)** — Control Tower UI + `/api/*` reverse proxy (Executive overview, **3,200+ EV Products & 9-Stage Location Flow Explorer** with EV motor/battery/electronics visuals, Giga Plant monitor, Demand ML charts with `7d/14d/30d` horizons, Shortage table, editable PO approvals, Interactive Logistics & VRP Map with weather/traffic controls, Multi-Agent trace & RAG Copilot).
2. **`services/backend/` (`:4000`)** — SupplyChainX Intelligence Backend & API Gateway (Forecasting ML, Shortage/EOQ Optimizer, Supplier Scorer, RAG Engine, Multi-Agent AI Orchestrator, External Weather & Disruption APIs).
3. **`services/manufacturing/` (`:4001`)** — Separate EV Giga Plant Service (3 assembly lines for `VD-S1`, `VD-X7`, `VD-C2`, BOM raw material consumption, shortage line-halts, finished vehicle inventory).
4. **`services/logistics/` (`:4002`)** — Separate Orders & Fleet Service (B2B/D2C/Fleet order intake, inbound/outbound truck telemetry, Capacitated 2-Opt VRP Route Optimizer).
5. **`server.js`** — Unified Cloud Gateway entrypoint for single-container / single-port free hosting (`Render`, `Fly.io`, `Koyeb`, `Railway`, `Hugging Face Spaces`).
6. **`data/`** — Deterministic 180-day EV demand history seeder (`data/seed.js`) and RAG Knowledge Base (`data/knowledge_base/`).

---

## Local Quick Start

```bash
# Option A: Single-command Unified Cloud Gateway (port 5173)
node server.js

# Option B: Multi-process Launcher (ports 4000, 4001, 4002, 5173)
node scripts/start-all.js
```

Or run each service in its own terminal:
```bash
node services/manufacturing/server.js   # http://localhost:4001
node services/logistics/server.js       # http://localhost:4002
node services/backend/server.js         # http://localhost:4000
node frontend/server.js                 # http://localhost:5173
```

Open **http://localhost:5173** in your browser.

---

## Free Platform Deployment Guides

Because VoltDrive SupplyChainX has **zero external npm dependencies** and exposes `server.js` (mounting Manufacturing, Logistics, and Backend on loopback + Frontend/Proxy on `0.0.0.0:$PORT`), it deploys cleanly on free tiers:

### 1. Render (Free Web Service via `render.yaml`)
1. Push this repo to GitHub.
2. In Render Dashboard → **New +** → **Blueprint** → select your repository.
3. Render reads [`render.yaml`](./render.yaml) automatically (`plan: free`, `startCommand: node server.js`, `healthCheckPath: /health`).
4. Click **Apply** — your live Control Tower will be available at `https://supplychainx-voltdrive.onrender.com`.

### 2. Fly.io (Free Tier via `fly.toml` + `Dockerfile`)
```bash
fly launch --copy-config --no-deploy
fly deploy
```

### 3. Koyeb / Railway / Hugging Face Spaces (Docker)
- Connect your GitHub repo and select **Dockerfile** deployment ([`Dockerfile`](./Dockerfile)).
- Exposed port: `8080` (or platform-injected `$PORT`), health check: `/health`.

### 4. Vercel (Optional Split Frontend) + Render Backend
- Deploy the backend on Render (`https://supplychainx-voltdrive.onrender.com`).
- Update the destination URL in [`vercel.json`](./vercel.json) if your Render URL differs, then run `vercel --prod` to host `frontend/public/` on Vercel's edge network with `/api/*` proxied to Render.

---

## Run Tests

```bash
node --test tests/engines.test.js tests/e2e-services.test.js
```
