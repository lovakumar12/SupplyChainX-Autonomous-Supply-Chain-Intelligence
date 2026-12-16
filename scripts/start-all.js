import { spawn } from 'node:child_process';

const services = [
  { name: 'manufacturing', script: 'services/manufacturing/server.js' },
  { name: 'logistics', script: 'services/logistics/server.js' },
  { name: 'backend', script: 'services/backend/server.js' },
  { name: 'frontend', script: 'frontend/server.js' }
];

const children = services.map((svc) => {
  const child = spawn(process.execPath, [svc.script], { stdio: 'inherit' });
  child.on('exit', (code) => {
    if (code !== null && code !== 0) {
      console.error(`[${svc.name}] exited with code ${code}`);
    }
  });
  return child;
});

function shutdown() {
  for (const child of children) {
    child.kill('SIGTERM');
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
