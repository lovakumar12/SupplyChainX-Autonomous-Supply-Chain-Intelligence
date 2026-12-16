// Uses same-origin relative /api/* by default (works via frontend proxy locally, on Render/Fly/Railway, and Vercel rewrites)
const BACKEND_BASE = window.SUPPLYCHAINX_API_URL || '';

export async function apiGet(path) {
  const res = await fetch(`${BACKEND_BASE}${path}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `GET ${path} failed (${res.status})`);
  }
  return res.json();
}

export async function apiPost(path, body = {}) {
  const res = await fetch(`${BACKEND_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `POST ${path} failed (${res.status})`);
  }
  return res.json();
}

export async function checkServiceHealth() {
  try {
    const res = await apiGet('/api/services/health');
    return res.services || [];
  } catch {
    return [
      { name: 'Backend AI :4000', ok: false },
      { name: 'Manufacturing :4001', ok: false },
      { name: 'Logistics :4002', ok: false }
    ];
  }
}
