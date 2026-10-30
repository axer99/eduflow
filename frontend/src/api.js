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
