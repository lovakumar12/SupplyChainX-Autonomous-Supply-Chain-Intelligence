/**
 * Unified Cloud Entrypoint for single-container / single-port free platforms
 * (Render Free Web Service, Railway, Fly.io, Koyeb, Docker).
 *
 * Binds Manufacturing (4001), Logistics (4002), and Backend AI (4000) on loopback,
 * and exposes the Frontend + /api Reverse Proxy on 0.0.0.0:$PORT.
 */

import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLIC_PORT = Number(process.env.PORT || process.env.FRONTEND_PORT || 5173);
const PUBLIC_HOST = process.env.HOST || '0.0.0.0';

process.env.MANUFACTURING_PORT = process.env.MANUFACTURING_PORT || '4001';
process.env.LOGISTICS_PORT = process.env.LOGISTICS_PORT || '4002';
process.env.BACKEND_PORT = process.env.BACKEND_PORT || '4000';
process.env.MANUFACTURING_URL = process.env.MANUFACTURING_URL || `http://127.0.0.1:${process.env.MANUFACTURING_PORT}`;
process.env.LOGISTICS_URL = process.env.LOGISTICS_URL || `http://127.0.0.1:${process.env.LOGISTICS_PORT}`;
process.env.BACKEND_URL = process.env.BACKEND_URL || `http://127.0.0.1:${process.env.BACKEND_PORT}`;
process.env.DATA_DIR = process.env.DATA_DIR || path.join(os.tmpdir(), 'supplychainx-data');

const [{ createManufacturingApp }, { createLogisticsApp }, { createBackendApp }, { createFrontendServer }] =
  await Promise.all([
    import('./services/manufacturing/server.js'),
    import('./services/logistics/server.js'),
    import('./services/backend/server.js'),
    import('./frontend/server.js')
  ]);

export async function startCloudGateway(port = PUBLIC_PORT, host = PUBLIC_HOST) {
  const mfg = createManufacturingApp();
  const logi = createLogisticsApp();
  const backend = createBackendApp();
  const frontend = createFrontendServer();

  await Promise.all([
    new Promise((r) => mfg.listen(Number(process.env.MANUFACTURING_PORT), '127.0.0.1', r)),
    new Promise((r) => logi.listen(Number(process.env.LOGISTICS_PORT), '127.0.0.1', r)),
    new Promise((r) => backend.listen(Number(process.env.BACKEND_PORT), '127.0.0.1', r)),
    new Promise((r) => frontend.listen(port, host, r))
  ]);

  console.log(`[SupplyChainX Cloud] Unified Gateway listening on http://${host}:${port}`);
  return {
    close: async () => {
      await Promise.all([
        new Promise((r) => frontend.close(r)),
        new Promise((r) => backend.close(r)),
        new Promise((r) => logi.close(r)),
        new Promise((r) => mfg.close(r))
      ]);
    }
  };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
  await startCloudGateway();
}
