import React from 'react';

export default function UsageChart({ snapshots, quotaBytes }) {
  const quotaMb = quotaBytes / (1024 * 1024);

  if (!snapshots || snapshots.length === 0) {
    return (
      <div className="empty-state">
        <p>No usage history recorded yet. Upload a file to populate the chart.</p>
      </div>
    );
  }

  const width = 760;
  const height = 240;
  const padLeft = 52;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 38;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const points = snapshots.map((s, idx) => {
    const x =
      snapshots.length === 1
        ? padLeft + innerW / 2
        : padLeft + (idx / (snapshots.length - 1)) * innerW;
    const clampedMb = Math.min(quotaMb, Math.max(0, s.usedMb));
    const y = padTop + innerH - (clampedMb / quotaMb) * innerH;
    return { x, y, ...s };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} Z`;

  const yTicks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="chart-wrap">
      <div className="chart-header">
        <h3>Storage Usage Over Time (MB)</h3>
        <span className="muted">Quota ceiling: {quotaMb.toFixed(0)} MB</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="usage-chart-svg">
        {yTicks.map((t) => {
          const val = (quotaMb * t).toFixed(1);
          const y = padTop + innerH - t * innerH;
          return (
            <g key={t}>
              <line x1={padLeft} y1={y} x2={width - padRight} y2={y} stroke="#e2e8f0" strokeWidth="1" />
              <text x={padLeft - 8} y={y + 4} textAnchor="end" fontSize="11" fill="#64748b">
                {val}
              </text>
            </g>
          );
        })}

        {snapshots.length > 1 && <path d={areaPath} fill="#0284c7" fillOpacity="0.14" />}
        {snapshots.length > 1 && (
          <path d={linePath} fill="none" stroke="#0284c7" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        )}

        {points.map((p, i) => (
          <g key={i}>
            <circle cx={p.x} cy={p.y} r="4.5" fill="#0284c7" stroke="#ffffff" strokeWidth="1.5">
              <title>
                {p.usedMb} MB — {new Date(p.recordedAt).toLocaleString()}
              </title>
            </circle>
          </g>
        ))}

        <text x={padLeft} y={height - 10} fontSize="11" fill="#64748b">
          {new Date(points[0].recordedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </text>
        <text x={width - padRight} y={height - 10} textAnchor="end" fontSize="11" fill="#64748b">
          {new Date(points[points.length - 1].recordedAt).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </text>
      </svg>
    </div>
  );
}
