import React from 'react';

export default function PreviewModal({ preview, onClose }) {
  if (!preview) return null;

  const isImage = preview.mimeType?.startsWith('image/');
  const isPdf = preview.mimeType === 'application/pdf';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Preview — {preview.name}</h3>
          <button className="btn btn-ghost" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="modal-body preview-body">
          {isImage && <img src={preview.url} alt={preview.name} className="preview-img" />}
          {isPdf && <iframe src={preview.url} title={preview.name} className="preview-iframe" />}
          {!isImage && !isPdf && (
            <div className="empty-state">
              <p>In-browser preview supports PDF and images (PNG/JPG).</p>
              <a href={preview.url} target="_blank" rel="noreferrer" className="btn btn-primary">
                Open File
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
