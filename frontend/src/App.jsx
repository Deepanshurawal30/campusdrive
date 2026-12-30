import React, { useEffect, useRef, useState } from 'react';
import { apiRequest, downloadWithAuth, getToken, setToken } from './api';
import UsageChart from './components/UsageChart.jsx';
import PreviewModal from './components/PreviewModal.jsx';
import VersionsModal from './components/VersionsModal.jsx';

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function AuthView({ onAuth }) {
  const [mode, setMode] = useState('login');
  const [tenantName, setTenantName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      let res;
      if (mode === 'login') {
        res = await apiRequest('/api/auth/login', {
          method: 'POST',
          body: { email, password },
        });
      } else if (mode === 'signup') {
        res = await apiRequest('/api/auth/signup', {
          method: 'POST',
          body: { tenantName, name, email, password },
        });
      } else {
        res = await apiRequest('/api/auth/join', {
          method: 'POST',
          body: { inviteCode, name, email, password },
        });
      }
      setToken(res.token);
      onAuth(res.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <h1>CampusDrive</h1>
        <p className="muted">Multi-tenant SaaS file vault · ABES Engineering College</p>

        <div className="auth-tabs">
          <button type="button" className={`auth-tab ${mode === 'login' ? 'active' : ''}`} onClick={() => setMode('login')}>
            Login
          </button>
          <button type="button" className={`auth-tab ${mode === 'signup' ? 'active' : ''}`} onClick={() => setMode('signup')}>
            New Tenant
          </button>
          <button type="button" className={`auth-tab ${mode === 'join' ? 'active' : ''}`} onClick={() => setMode('join')}>
            Join Code
          </button>
        </div>

        {error && (
          <div className="alert alert-error">
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {mode === 'signup' && (
            <div className="form-group">
              <label>Club / Department Name (Tenant)</label>
              <input
                className="input"
                placeholder="e.g., Robotics Club"
                value={tenantName}
                onChange={(e) => setTenantName(e.target.value)}
                required
              />
            </div>
          )}
          {mode === 'join' && (
            <div className="form-group">
              <label>Tenant Invite Code</label>
              <input
                className="input"
                placeholder="e.g., A1B2C3D4"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                required
              />
            </div>
          )}
          {mode !== 'login' && (
            <div className="form-group">
              <label>Full Name</label>
              <input
                className="input"
                placeholder="Deepanshu Rawal"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
          )}
          <div className="form-group">
            <label>Email</label>
            <input
              className="input"
              type="email"
              placeholder="student@abes.ac.in"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div className="form-group">
            <label>Password</label>
            <input
              className="input"
              type="password"
              placeholder="Minimum 6 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
            {loading
              ? 'Please wait…'
              : mode === 'login'
              ? 'Sign In'
              : mode === 'signup'
              ? 'Create Tenant & Continue'
              : 'Join Tenant'}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [tab, setTab] = useState('files');
  const [files, setFiles] = useState([]);
  const [usage, setUsage] = useState(null);
  const [logs, setLogs] = useState([]);
  const [history, setHistory] = useState({ snapshots: [], quotaBytes: 15728640 });
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState(null); // { type: 'error' | 'success', text }
  const [preview, setPreview] = useState(null);
  const [versionsData, setVersionsData] = useState(null);
  const [shareModal, setShareModal] = useState(null);
  const fileInputRef = useRef(null);

  async function refreshAll(currentUser) {
    const u = currentUser || user;
    if (!u) return;
    const [filesRes, usageRes, actRes, histRes] = await Promise.all([
      apiRequest('/api/files'),
      apiRequest(`/api/tenants/${u.tenantId}/usage`),
      apiRequest(`/api/tenants/${u.tenantId}/activity`),
      apiRequest(`/api/tenants/${u.tenantId}/usage-history`),
    ]);
    setFiles(filesRes.files);
    setUsage(usageRes);
    setLogs(actRes.logs);
    setHistory(histRes);
  }

  useEffect(() => {
    async function init() {
      if (!getToken()) {
        setBooting(false);
        return;
      }
      try {
        const me = await apiRequest('/api/auth/me');
        setUser(me);
        await refreshAll(me);
      } catch {
        setToken(null);
      } finally {
        setBooting(false);
      }
    }
    init();
  }, []);

  function logout() {
    setToken(null);
    setUser(null);
    setFiles([]);
    setUsage(null);
    setLogs([]);
    setNotice(null);
  }

  async function handleAuth(authedUser) {
    setUser(authedUser);
    try {
      await refreshAll(authedUser);
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  }

  async function handleUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setNotice(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiRequest('/api/files', { method: 'POST', body: formData });
      const msg = res.deduplicated
        ? `Uploaded "${res.name}" v${res.version} — deduplicated (0 extra bytes used!).`
        : `Uploaded "${res.name}" v${res.version} (${formatBytes(res.sizeBytes)}).`;
      setNotice({ type: 'success', text: msg });
      await refreshAll();
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleDelete(file) {
    if (!window.confirm(`Delete "${file.name}" and all its versions?`)) return;
    setNotice(null);
    try {
      await apiRequest(`/api/files/${file.id}`, { method: 'DELETE' });
      setNotice({ type: 'success', text: `Deleted "${file.name}" and freed storage space.` });
      await refreshAll();
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  }

  async function handlePreview(file) {
    setNotice(null);
    try {
      const data = await apiRequest(`/api/files/${file.id}/preview`);
      setPreview(data);
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  }

  async function handleOpenVersions(file) {
    setNotice(null);
    try {
      const data = await apiRequest(`/api/files/${file.id}/versions`);
      setVersionsData(data);
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  }

  async function handleRestoreVersion(fileId, versionNumber) {
    try {
      const res = await apiRequest(`/api/files/${fileId}/restore/${versionNumber}`, { method: 'POST' });
      setNotice({ type: 'success', text: res.message });
      setVersionsData(null);
      await refreshAll();
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  }

  async function handleShare(file) {
    setNotice(null);
    try {
      const data = await apiRequest(`/api/files/${file.id}/share`, { method: 'POST' });
      setShareModal({ name: file.name, ...data });
      await refreshAll();
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  }

  async function handleDownload(file) {
    try {
      await downloadWithAuth(`/api/files/${file.id}/download`, file.name);
      await refreshAll();
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  }

  async function handleDownloadVersion(fileId, versionNumber, fileName) {
    try {
      await downloadWithAuth(`/api/files/${fileId}/download?version=${versionNumber}`, `v${versionNumber}_${fileName}`);
      await refreshAll();
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  }

  function copyText(text, label) {
    navigator.clipboard.writeText(text);
    setNotice({ type: 'success', text: `${label} copied to clipboard.` });
  }

  if (booting) {
    return (
      <div className="auth-wrap">
        <p className="muted">Loading CampusDrive…</p>
      </div>
    );
  }

  if (!user) return <AuthView onAuth={handleAuth} />;

  const pct = usage ? Math.min(100, usage.percentUsed) : 0;
  const barClass = pct >= 90 ? 'danger' : pct >= 70 ? 'warn' : '';

  return (
    <div>
      <header className="topbar">
        <div className="brand">
          <div>
            <h1>CampusDrive · {user.tenantName}</h1>
            <div className="brand-sub">
              {user.name} ({user.email}) · <span style={{ textTransform: 'uppercase' }}>{user.role}</span>
            </div>
          </div>
        </div>
        <div className="topbar-right">
          {user.inviteCode && (
            <button
              className="invite-pill"
              onClick={() => copyText(user.inviteCode, 'Invite code')}
              title="Click to copy invite code for members"
            >
              Invite Code: <strong>{user.inviteCode}</strong> 📋
            </button>
          )}
          <button className="btn btn-sm" onClick={logout}>
            Logout
          </button>
        </div>
      </header>

      <main className="container">
        {notice && (
          <div className={`alert ${notice.type === 'error' ? 'alert-error' : 'alert-success'}`}>
            <span>{notice.text}</span>
            <button className="btn btn-ghost" onClick={() => setNotice(null)}>
              ✕
            </button>
          </div>
        )}

        {/* Quota Meter */}
        <section className="card">
          <div className="quota-top">
            <div>
              <strong>Tenant Storage Quota</strong>
              {usage && (
                <span className="muted" style={{ marginLeft: 10 }}>
                  {usage.usedMb} MB used · {usage.remainingMb} MB remaining of {usage.quotaMb} MB
                </span>
              )}
            </div>
            <span className={`badge ${pct >= 90 ? 'badge-amber' : 'badge-blue'}`}>{pct}% used</span>
          </div>
          <div className="quota-bar">
            <div className={`quota-fill ${barClass}`} style={{ width: `${pct}%` }} />
          </div>
          {usage && (
            <div className="quota-meta">
              <span>Files: <strong>{usage.fileCount}</strong></span>
              <span>Kept versions: <strong>{usage.versionCount}</strong> (max 3/file)</span>
              <span>Saved by deduplication: <strong>{formatBytes(usage.savedByDedupBytes)}</strong></span>
            </div>
          )}
        </section>

        {/* Upload Bar */}
        <section className="card">
          <div className="upload-row">
            <div>
              <strong>Upload File to Cloud Object Storage</strong>
              <div className="muted">
                Allowed: PDF, PNG, JPG, DOCX · Re-uploading an existing filename creates a new version · Identical content is deduplicated.
              </div>
            </div>
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.docx"
                style={{ display: 'none' }}
                onChange={handleUpload}
              />
              <button
                className="btn btn-primary"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
              >
                {uploading ? 'Uploading…' : '+ Upload File'}
              </button>
            </div>
          </div>
        </section>

        {/* Navigation Tabs */}
        <div className="tabs">
          <button className={`tab-btn ${tab === 'files' ? 'active' : ''}`} onClick={() => setTab('files')}>
            Files ({files.length})
          </button>
          <button className={`tab-btn ${tab === 'activity' ? 'active' : ''}`} onClick={() => setTab('activity')}>
            Activity Log ({logs.length})
          </button>
          <button className={`tab-btn ${tab === 'chart' ? 'active' : ''}`} onClick={() => setTab('chart')}>
            Usage Chart
          </button>
        </div>

        {/* Tab: Files */}
        {tab === 'files' && (
          <section className="card table-wrap">
            {files.length === 0 ? (
              <div className="empty-state">
                <p>No files uploaded yet in this tenant workspace.</p>
              </div>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Filename</th>
                    <th>Version</th>
                    <th>Size</th>
                    <th>Updated</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {files.map((f) => (
                    <tr key={f.id}>
                      <td>
                        <strong>{f.name}</strong>
                        <div className="mono-sm muted">{f.sha256 ? `sha256:${f.sha256.slice(0, 10)}…` : ''}</div>
                      </td>
                      <td>
                        <span className="badge badge-blue">v{f.current_version}</span>{' '}
                        <span className="muted">({f.version_count} kept)</span>
                      </td>
                      <td>{formatBytes(Number(f.size_bytes))}</td>
                      <td className="muted">{new Date(f.updated_at).toLocaleString()}</td>
                      <td className="actions-cell">
                        <button className="btn btn-sm" onClick={() => handlePreview(f)}>
                          Preview
                        </button>
                        <button className="btn btn-sm" onClick={() => handleDownload(f)}>
                          Download
                        </button>
                        <button className="btn btn-sm" onClick={() => handleOpenVersions(f)}>
                          Versions
                        </button>
                        <button className="btn btn-sm btn-primary" onClick={() => handleShare(f)}>
                          Share
                        </button>
                        <button className="btn btn-sm btn-danger" onClick={() => handleDelete(f)}>
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}

        {/* Tab: Activity Log */}
        {tab === 'activity' && (
          <section className="card table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>User</th>
                  <th>Action</th>
                  <th>File</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="muted">{new Date(l.created_at).toLocaleString()}</td>
                    <td className="mono-sm">{l.user_email || '—'}</td>
                    <td>
                      <span className="badge badge-gray" style={{ textTransform: 'uppercase' }}>
                        {l.action}
                      </span>
                    </td>
                    <td>{l.file_name || '—'}</td>
                    <td className="muted">{l.details || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {/* Tab: Usage Chart */}
        {tab === 'chart' && (
          <section className="card">
            <UsageChart snapshots={history.snapshots} quotaBytes={history.quotaBytes} />
          </section>
        )}
      </main>

      <PreviewModal preview={preview} onClose={() => setPreview(null)} />
      <VersionsModal
        data={versionsData}
        onRestore={handleRestoreVersion}
        onDownloadVersion={handleDownloadVersion}
        onClose={() => setVersionsData(null)}
      />

      {shareModal && (
        <div className="modal-backdrop" onClick={() => setShareModal(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Expiring Share Link — {shareModal.name}</h3>
              <button className="btn btn-ghost" onClick={() => setShareModal(null)}>
                ✕
              </button>
            </div>
            <div className="modal-body">
              <p className="muted">
                Anyone with this link can download the file until{' '}
                <strong>{new Date(shareModal.expiresAt).toLocaleString()}</strong> ({shareModal.expiryMinutes} minutes).
                After expiry, it returns HTTP <strong>410 Gone</strong>.
              </p>
              <div className="share-box">
                <input className="input mono-sm" readOnly value={shareModal.url} />
                <button className="btn btn-primary" onClick={() => copyText(shareModal.url, 'Share link')}>
                  Copy
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
