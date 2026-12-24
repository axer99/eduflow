// All HTTP goes through the gateway (/api). The JWT is kept in localStorage.
const KEY = 'eduflow.session';
export const getSession = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
export const setSession = (s) => (s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY));

export async function api(path, { method = 'GET', body } = {}) {
  const s = getSession();
  const res = await fetch(`/api${path}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(s ? { Authorization: `Bearer ${s.token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (res.status === 401 && s) { setSession(null); location.href = '/login'; }
  if (!res.ok) throw Object.assign(new Error(data?.error || res.statusText), { status: res.status });
  return data;
}

// Presigned upload: ask the service for a URL, PUT the file straight to MinIO, then confirm.
export async function uploadFile(urlPath, file, extra = {}) {
  const { uploadUrl, fileKey } = await api(urlPath, { method: 'POST', body: { fileName: file.name, size: file.size, ...extra } });
  const put = await fetch(uploadUrl, { method: 'PUT', body: file });
  if (!put.ok) throw new Error('upload_failed');
  return { fileKey, fileName: file.name };
}

// Offline QR check-in queue (legacy). The QR token rotates every 15 s (QR_TTL in attendance-service),
// so a queued scan is only worth sending while it is still fresh; older ones are dropped.
export const QR_TTL_MS = 15000;
const OFFLINE_KEY = 'eduflow.offline_scans';
export function getOfflineScans() {
  try { return JSON.parse(localStorage.getItem(OFFLINE_KEY)) || []; } catch { return []; }
}
export function saveOfflineScans(scans) {
  localStorage.setItem(OFFLINE_KEY, JSON.stringify(scans));
}
export function queueOfflineScan(scan) {
  const scans = getOfflineScans();
  scans.push({ ...scan, queuedAt: new Date().toISOString() });
  saveOfflineScans(scans);
}

export async function flushOfflineScans(onFlushed) {
  const scans = getOfflineScans();
  if (!scans.length) return 0;
  let successCount = 0;
  const remaining = [];

  for (const item of scans) {
    // Older than the token lifetime: the server could only answer 410, so do not even send it.
    if (Date.now() - Date.parse(item.queuedAt) > QR_TTL_MS) continue;
    try {
      await api('/attendance/scan', { method: 'POST', body: { sessionId: item.sessionId, token: item.token } });
      successCount++;
    } catch (e) {
      // If already scanned or session closed, discard; if still network error, keep
      if (e.status && (e.status === 409 || e.status === 410)) {
        // resolved or expired
      } else {
        remaining.push(item);
      }
    }
  }

  saveOfflineScans(remaining);
  if (onFlushed && successCount > 0) onFlushed(successCount);
  return successCount;
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    flushOfflineScans();
  });
}

