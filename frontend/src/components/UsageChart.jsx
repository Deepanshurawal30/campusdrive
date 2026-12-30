import React from 'react';

export default function UsageChart({ history = [], quotaMB = 15 }) {
  if (!history.length) {
    return (
      <div style={{ color: 'var(--muted)', fontSize: 13, padding: '24px 0', textAlign: 'center' }}>
        Upload or delete files to see storage usage over time.
      </div>
    );
  }

  const width = 480;
  const height = 140;
  const pad = 18;
  const maxVal = Math.max(quotaMB, ...history.map((h) => h.usedMB), 1);

  const points = history.map((item, idx) => {
    const x =
      history.length === 1
        ? width / 2
        : pad + (idx / (history.length - 1)) * (width - pad * 2);
    const y = height - pad - (item.usedMB / maxVal) * (height - pad * 2);
    return { x, y, ...item };
  });

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${height - pad} L ${points[0].x.toFixed(1)} ${height - pad} Z`
      : '';

  return (
    <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 150, display: 'block' }}>
      <defs>
        <linearGradient id="cdUsageGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4f7cff" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#4f7cff" stopOpacity="0.02" />
        </linearGradient>
      </defs>

      <line x1={pad} y1={pad} x2={width - pad} y2={pad} stroke="#26325b" strokeDasharray="4 4" />
      <text x={pad} y={pad - 4} fill="#9aa7d1" fontSize="10">
        {quotaMB} MB limit
      </text>

      {areaPath && <path d={areaPath} fill="url(#cdUsageGrad)" />}
      {points.length > 1 && (
        <path d={linePath} fill="none" stroke="#4f7cff" strokeWidth="2.5" strokeLinecap="round" />
      )}

      {points.map((p, idx) => (
        <circle key={idx} cx={p.x} cy={p.y} r="3.5" fill="#9cb8ff" stroke="#0b1020" strokeWidth="1.5">
          <title>{`${p.action}: ${p.usedMB} MB${p.fileName ? ` (${p.fileName})` : ''}`}</title>
        </circle>
      ))}
    </svg>
  );
}
