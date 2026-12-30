import React, { useEffect, useState, useCallback } from 'react';
import {
  Cloud,
  Upload,
  Download,
  Share2,
  History,
  Trash2,
  Eye,
  Copy,
  LogOut,
  ShieldCheck,
  HardDrive,
  Activity,
  X,
  RotateCcw,
} from 'lucide-react';
import { api, getToken, setToken } from './api.js';
import UsageChart from './components/UsageChart.jsx';

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(iso) {
  return new Date(iso).toLocaleString();
}

export default function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authMode, setAuthMode] = useState('login');
  const [form, setForm] = useState({
    tenantName: '',
    inviteCode: '',
    name: '',
    email: '',
    password: '',
  });

  const [files, setFiles] = useState([]);
  const [usage, setUsage] = useState(null);
  const [logs, setLogs] = useState([]);
  const [config, setConfig] = useState({
    quotaMB: 15,
    shareLinkExpiryMinutes: 10,
    versionsKept: 3,
    allowedExtensions: ['pdf', 'png', 'jpg', 'docx'],
  });

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [uploading, setUploading] = useState(false);

  const [versionModalFile, setVersionModalFile] = useState(null);
  const [shareResult, setShareResult] = useState(null);
  const [previewData, setPreviewData] = useState(null);

  const loadWorkspace = useCallback(async (tenantId) => {
    const [filesRes, usageRes, activityRes] = await Promise.all([
      api.listFiles(),
      api.getUsage(tenantId),
      api.getActivity(tenantId),
    ]);
    setFiles(filesRes.files || []);
    setUsage(usageRes);
    setLogs(activityRes.logs || []);
  }, []);

  useEffect(() => {
    api.getConfig().then(setConfig).catch(() => {});
    const token = getToken();
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .me()
      .then(async (data) => {
        setSession(data);
        await loadWorkspace(data.tenant.id);
      })
      .catch(() => {
        setToken(null);
      })
      .finally(() => setLoading(false));
  }, [loadWorkspace]);

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      let data;
      if (authMode === 'register') {
        data = await api.registerTenant({
          tenantName: form.tenantName,
          name: form.name,
          email: form.email,
          password: form.password,
        });
      } else if (authMode === 'join') {
        data = await api.joinTenant({
          inviteCode: form.inviteCode,
          name: form.name,
          email: form.email,
          password: form.password,
        });
      } else {
        data = await api.login({
          email: form.email,
          password: form.password,
        });
      }
      setToken(data.token);
      setSession({ user: data.user, tenant: data.tenant });
      await loadWorkspace(data.tenant.id);
    } catch (err) {
      setError(err.message);
    }
  }

  function handleLogout() {
    setToken(null);
    setSession(null);
    setFiles([]);
    setUsage(null);
    setLogs([]);
    setError('');
    setNotice('');
  }

  async function handleFileUpload(file) {
    if (!file) return;
    setError('');
    setNotice('');
    setUploading(true);
    try {
      const res = await api.uploadFile(file);
      setNotice(
        res.deduplicated
          ? `Uploaded "${res.file.name}" v${res.file.currentVersionNumber} (Deduplicated: stored once, counted once).`
          : `Uploaded "${res.file.name}" v${res.file.currentVersionNumber} to cloud object storage.`
      );
      await loadWorkspace(session.tenant.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  }

  async function handleDownload(file, versionNumber) {
    setError('');
    try {
      const blob = await api.fetchFileBlob(file._id, { version: versionNumber });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      a.click();
      URL.revokeObjectURL(url);
      await loadWorkspace(session.tenant.id);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handlePreview(file) {
    setError('');
    try {
      const blob = await api.fetchFileBlob(file._id, { preview: true });
      const url = URL.createObjectURL(blob);
      setPreviewData({ file, url });
    } catch (err) {
      setError(err.message);
    }
  }

  function closePreview() {
    if (previewData?.url) URL.revokeObjectURL(previewData.url);
    setPreviewData(null);
  }

  async function handleShare(file) {
    setError('');
    try {
      const res = await api.createShareLink(file._id);
      setShareResult({ fileName: file.name, ...res });
      await loadWorkspace(session.tenant.id);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleRestore(fileId, versionNumber) {
    setError('');
    setNotice('');
    try {
      const res = await api.restoreVersion(fileId, versionNumber);
      setVersionModalFile(res.file);
      setNotice(`Restored version v${versionNumber} as v${res.file.currentVersionNumber}.`);
      await loadWorkspace(session.tenant.id);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDelete(file) {
    setError('');
    setNotice('');
    try {
      await api.deleteFile(file._id);
      setNotice(`Deleted "${file.name}" and freed quota immediately.`);
      await loadWorkspace(session.tenant.id);
    } catch (err) {
      setError(err.message);
    }
  }

  if (loading) {
    return (
      <div className="container" style={{ textAlign: 'center', paddingTop: 80 }}>
        Loading CampusDrive...
      </div>
    );
  }

  if (!session) {
    return (
      <div className="container" style={{ maxWidth: 480, paddingTop: 48 }}>
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div className="badge" style={{ marginBottom: 10 }}>
            <Cloud size={14} /> ABES Engineering College · Problem 3
          </div>
          <h1 style={{ margin: '0 0 6px', fontSize: 30 }}>CampusDrive</h1>
          <p style={{ margin: 0, color: 'var(--muted)', fontSize: 14 }}>
            Multi-tenant SaaS file vault for ABES clubs &amp; departments
          </p>
        </div>

        <div className="card">
          <div style={{ display: 'flex', gap: 8, marginBottom: 18 }}>
            {[
              ['login', 'Sign In'],
              ['register', 'Create Tenant'],
              ['join', 'Join Tenant'],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`btn ${authMode === key ? 'btn-primary' : ''}`}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => {
                  setAuthMode(key);
                  setError('');
                }}
              >
                {label}
              </button>
            ))}
          </div>

          {error && (
            <div className="alert alert-error" style={{ marginBottom: 14 }}>
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleAuthSubmit} style={{ display: 'grid', gap: 12 }}>
            {authMode === 'register' && (
              <input
                className="input"
                placeholder="Club or Department Name (e.g. Robotics Club)"
                value={form.tenantName}
                onChange={(e) => setForm({ ...form, tenantName: e.target.value })}
                required
              />
            )}
            {authMode === 'join' && (
              <input
                className="input"
                placeholder="Tenant Invite Code (e.g. ROBO-4A9F)"
                value={form.inviteCode}
                onChange={(e) => setForm({ ...form, inviteCode: e.target.value })}
                required
              />
            )}
            {authMode !== 'login' && (
              <input
                className="input"
                placeholder="Your Full Name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
            )}
            <input
              className="input"
              type="email"
              placeholder="Email Address"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              required
            />
            <input
              className="input"
              type="password"
              placeholder="Password (min 6 chars)"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              required
            />
            <button className="btn btn-primary" type="submit" style={{ justifyContent: 'center', padding: 11 }}>
              {authMode === 'login' ? 'Sign In' : authMode === 'register' ? 'Create Tenant & Owner Account' : 'Join Tenant as Member'}
            </button>
          </form>
        </div>

        <div style={{ textAlign: 'center', marginTop: 16, color: 'var(--muted)', fontSize: 12 }}>
          {config.quotaMB} MB Quota · {config.shareLinkExpiryMinutes}m Expiring Links · {config.versionsKept} Versions Kept · Allowed:{' '}
          {config.allowedExtensions.join(', ').toUpperCase()}
        </div>
      </div>
    );
  }

  const usedPercent = Math.min(100, usage?.percentUsed || 0);

  return (
    <div className="container">
      {/* Header */}
      <div
        className="card"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          marginBottom: 16,
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h1 style={{ margin: 0, fontSize: 22, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Cloud size={22} color="#4f7cff" /> CampusDrive
            </h1>
            <span className="badge">{session.tenant.name}</span>
            <span className={`badge ${session.user.role === 'owner' ? 'badge-green' : ''}`}>
              <ShieldCheck size={12} /> {session.user.role}
            </span>
          </div>
          <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>
            Signed in as <strong>{session.user.name}</strong> ({session.user.email}) · Invite Code:{' '}
            <code style={{ color: '#9cb8ff' }}>{session.tenant.inviteCode}</code>{' '}
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: '2px 7px', marginLeft: 4 }}
              onClick={() => {
                navigator.clipboard.writeText(session.tenant.inviteCode);
                setNotice(`Copied invite code ${session.tenant.inviteCode}`);
              }}
            >
              <Copy size={11} /> Copy
            </button>
          </div>
        </div>

        <button className="btn" onClick={handleLogout}>
          <LogOut size={15} /> Logout
        </button>
      </div>

      {error && (
        <div className="alert alert-error" style={{ marginBottom: 14 }}>
          <span>{error}</span>
          <button className="btn btn-sm" onClick={() => setError('')}>
            <X size={13} />
          </button>
        </div>
      )}

      {notice && (
        <div className="alert alert-success" style={{ marginBottom: 14 }}>
          <span>{notice}</span>
          <button className="btn btn-sm" onClick={() => setNotice('')}>
            <X size={13} />
          </button>
        </div>
      )}

      {/* Quota + Usage Chart */}
      <div className="grid-2" style={{ marginBottom: 16 }}>
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <h2 style={{ margin: 0, fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
              <HardDrive size={17} color="#4f7cff" /> Tenant Storage Quota
            </h2>
            <span className="badge">{usedPercent}% used</span>
          </div>

          <div
            style={{
              height: 12,
              background: 'var(--bg)',
              borderRadius: 999,
              overflow: 'hidden',
              border: '1px solid var(--border)',
              marginBottom: 10,
            }}
          >
            <div
              style={{
                width: `${usedPercent}%`,
                height: '100%',
                background: usedPercent > 85 ? 'var(--danger)' : usedPercent > 65 ? 'var(--warning)' : 'var(--primary)',
                transition: 'width 0.3s ease',
              }}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--muted)' }}>
            <span>
              Used: <strong style={{ color: 'var(--text)' }}>{usage?.usedMB ?? 0} MB</strong>
            </span>
            <span>
              Remaining: <strong style={{ color: 'var(--text)' }}>{usage?.remainingMB ?? config.quotaMB} MB</strong> / {config.quotaMB} MB
            </span>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
            <span className="badge">{usage?.fileCount ?? 0} files ({usage?.totalVersions ?? 0} versions)</span>
            {usage?.deduplicatedSavedBytes > 0 && (
              <span className="badge badge-green">
                Dedup saved {formatBytes(usage.deduplicatedSavedBytes)}
              </span>
            )}
          </div>
        </div>

        <div className="card">
          <h2 style={{ margin: '0 0 6px', fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Activity size={17} color="#4f7cff" /> Usage Over Time
          </h2>
          <UsageChart history={usage?.usageHistory || []} quotaMB={config.quotaMB} />
        </div>
      </div>

      {/* Upload Box */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <h2 style={{ margin: '0 0 4px', fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Upload size={17} color="#4f7cff" /> Upload to Cloud Object Storage
            </h2>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
              Allowed: <strong>{config.allowedExtensions.join(', ').toUpperCase()}</strong> · Max {config.quotaMB} MB per tenant · Latest {config.versionsKept} versions kept
            </p>
          </div>
          <label className="btn btn-primary">
            <Upload size={15} /> {uploading ? 'Uploading...' : 'Choose File'}
            <input
              type="file"
              style={{ display: 'none' }}
              disabled={uploading}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                handleFileUpload(file);
              }}
            />
          </label>
        </div>
      </div>

      {/* Files Table */}
      <div className="card" style={{ marginBottom: 16 }}>
        <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>Tenant Files</h2>
        {files.length === 0 ? (
          <p style={{ color: 'var(--muted)', fontSize: 13, margin: 0 }}>
            No files uploaded yet. Upload a PDF, PNG, JPG, or DOCX to get started.
          </p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Type</th>
                  <th>Version</th>
                  <th>Size</th>
                  <th>Updated</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {files.map((f) => {
                  const latest = f.versions[f.versions.length - 1];
                  const canPreview = f.extension === 'pdf' || f.extension === 'png' || f.extension === 'jpg';
                  return (
                    <tr key={f._id}>
                      <td style={{ fontWeight: 600 }}>{f.name}</td>
                      <td>
                        <span className="badge">{f.extension.toUpperCase()}</span>
                      </td>
                      <td>
                        <span className="badge badge-amber">v{f.currentVersionNumber} ({f.versions.length} kept)</span>
                      </td>
                      <td>{formatBytes(latest?.sizeBytes)}</td>
                      <td style={{ color: 'var(--muted)' }}>{formatDate(f.updatedAt)}</td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {canPreview && (
                            <button className="btn btn-sm" onClick={() => handlePreview(f)}>
                              <Eye size={13} /> Preview
                            </button>
                          )}
                          <button className="btn btn-sm" onClick={() => handleDownload(f)}>
                            <Download size={13} /> Download
                          </button>
                          <button className="btn btn-sm" onClick={() => handleShare(f)}>
                            <Share2 size={13} /> Share ({config.shareLinkExpiryMinutes}m)
                          </button>
                          <button className="btn btn-sm" onClick={() => setVersionModalFile(f)}>
                            <History size={13} /> Versions
                          </button>
                          <button className="btn btn-sm btn-danger" onClick={() => handleDelete(f)}>
                            <Trash2 size={13} /> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Activity Log */}
      <div className="card">
        <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>Tenant Activity Log</h2>
        {logs.length === 0 ? (
          <p style={{ color: 'var(--muted)', fontSize: 13, margin: 0 }}>No activity yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Action</th>
                  <th>File</th>
                  <th>User</th>
                  <th>Details</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log._id}>
                    <td>
                      <span className="badge">{log.action}</span>
                    </td>
                    <td>{log.fileName || '—'}</td>
                    <td>{log.userName}</td>
                    <td style={{ color: 'var(--muted)' }}>{log.details}</td>
                    <td style={{ color: 'var(--muted)' }}>{formatDate(log.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Share Link Modal */}
      {shareResult && (
        <div className="modal-backdrop" onClick={() => setShareResult(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>Expiring Share Link</h3>
              <button className="btn btn-sm" onClick={() => setShareResult(null)}>
                <X size={14} />
              </button>
            </div>
            <p style={{ fontSize: 13, color: 'var(--muted)' }}>
              Anyone with this link can download <strong>{shareResult.fileName}</strong> until{' '}
              <strong>{formatDate(shareResult.expiresAt)}</strong> ({shareResult.expiresInMinutes} minutes).
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <input className="input" readOnly value={shareResult.shareUrl} />
              <button
                className="btn btn-primary"
                onClick={() => {
                  navigator.clipboard.writeText(shareResult.shareUrl);
                  setNotice('Share link copied to clipboard!');
                }}
              >
                <Copy size={14} /> Copy
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Versions Modal */}
      {versionModalFile && (
        <div className="modal-backdrop" onClick={() => setVersionModalFile(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>Versions — {versionModalFile.name}</h3>
              <button className="btn btn-sm" onClick={() => setVersionModalFile(null)}>
                <X size={14} />
              </button>
            </div>
            <table>
              <thead>
                <tr>
                  <th>Version</th>
                  <th>Size</th>
                  <th>Uploaded By</th>
                  <th>Time</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {[...versionModalFile.versions].reverse().map((v) => (
                  <tr key={v.versionNumber}>
                    <td>
                      <span className="badge">v{v.versionNumber}</span>
                    </td>
                    <td>{formatBytes(v.sizeBytes)}</td>
                    <td>{v.uploadedByName}</td>
                    <td style={{ color: 'var(--muted)' }}>{formatDate(v.createdAt)}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          className="btn btn-sm"
                          onClick={() => handleDownload(versionModalFile, v.versionNumber)}
                        >
                          <Download size={12} /> Download
                        </button>
                        {v.versionNumber !== versionModalFile.currentVersionNumber && (
                          <button
                            className="btn btn-sm btn-primary"
                            onClick={() => handleRestore(versionModalFile._id, v.versionNumber)}
                          >
                            <RotateCcw size={12} /> Restore
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {previewData && (
        <div className="modal-backdrop" onClick={closePreview}>
          <div className="modal" style={{ width: 'min(920px, 100%)' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>Preview — {previewData.file.name}</h3>
              <button className="btn btn-sm" onClick={closePreview}>
                <X size={14} />
              </button>
            </div>
            {previewData.file.extension === 'pdf' ? (
              <iframe
                src={previewData.url}
                title={previewData.file.name}
                style={{ width: '100%', height: '70vh', border: 'none', borderRadius: 8, background: '#fff' }}
              />
            ) : (
              <img
                src={previewData.url}
                alt={previewData.file.name}
                style={{ maxWidth: '100%', maxHeight: '70vh', display: 'block', margin: '0 auto', borderRadius: 8 }}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
