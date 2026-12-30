import React from 'react';

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function VersionsModal({ data, onRestore, onDownloadVersion, onClose }) {
  if (!data) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Version History — {data.file.name}</h3>
          <button className="btn btn-ghost" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="modal-body">
          <p className="muted" style={{ marginBottom: 12 }}>
            Up to the latest 3 versions are retained automatically. Quota counts every unique stored blob.
          </p>
          <table className="table">
            <thead>
              <tr>
                <th>Version</th>
                <th>Size</th>
                <th>Uploaded By</th>
                <th>Date</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {data.versions.map((v) => {
                const isCurrent = v.version_number === data.file.current_version;
                return (
                  <tr key={v.id}>
                    <td>
                      <span className={`badge ${isCurrent ? 'badge-blue' : 'badge-gray'}`}>
                        v{v.version_number} {isCurrent ? '· Active' : ''}
                      </span>
                    </td>
                    <td>{formatBytes(Number(v.size_bytes))}</td>
                    <td className="mono-sm">{v.uploaded_by_email || '—'}</td>
                    <td className="muted">{new Date(v.created_at).toLocaleString()}</td>
                    <td className="actions-cell">
                      <button
                        className="btn btn-sm"
                        onClick={() => onDownloadVersion(data.file.id, v.version_number, data.file.name)}
                      >
                        Download
                      </button>
                      {!isCurrent && (
                        <button
                          className="btn btn-sm btn-primary"
                          onClick={() => onRestore(data.file.id, v.version_number)}
                        >
                          Restore
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
