const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000').replace(/\/$/, '');

export function getToken() {
  return localStorage.getItem('cd_token');
}

export function setToken(token) {
  if (token) localStorage.setItem('cd_token', token);
  else localStorage.removeItem('cd_token');
}

async function request(path, options = {}) {
  const token = getToken();
  const headers = { ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const message = typeof data === 'object' && data?.error ? data.error : `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data;
}

export const api = {
  baseUrl: API_BASE,
  getConfig: () => request('/api/config'),
  registerTenant: (payload) =>
    request('/api/auth/register-tenant', { method: 'POST', body: JSON.stringify(payload) }),
  joinTenant: (payload) =>
    request('/api/auth/join-tenant', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload) =>
    request('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  me: () => request('/api/auth/me'),
  getUsage: (tenantId) => request(`/api/tenants/${tenantId}/usage`),
  getActivity: (tenantId) => request(`/api/tenants/${tenantId}/activity`),
  listFiles: () => request('/api/files'),
  uploadFile: (file) => {
    const form = new FormData();
    form.append('file', file);
    return request('/api/files', { method: 'POST', body: form });
  },
  restoreVersion: (fileId, versionNumber) =>
    request(`/api/files/${fileId}/restore`, {
      method: 'POST',
      body: JSON.stringify({ versionNumber }),
    }),
  createShareLink: (fileId) => request(`/api/files/${fileId}/share`, { method: 'POST' }),
  deleteFile: (fileId) => request(`/api/files/${fileId}`, { method: 'DELETE' }),
  fetchFileBlob: async (fileId, { version, preview } = {}) => {
    const params = new URLSearchParams();
    if (version) params.set('version', String(version));
    if (preview) params.set('preview', '1');
    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await fetch(`${API_BASE}/api/files/${fileId}/download${qs}`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Download failed (${res.status})`);
    }
    return res.blob();
  },
};
