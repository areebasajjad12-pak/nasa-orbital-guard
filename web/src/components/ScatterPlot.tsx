import { useMemo, useState } from 'react';

export interface ScatterDatum {
  id: number;
  x: number;
  y: number;
  color: string;
  label: string;
  isAnomaly?: boolean;
  meta?: string;
}

export interface ScatterCentroid {
  x: number;
  y: number;
  color: string;
  label: string;
}

interface ScatterPlotProps {
  data: ScatterDatum[];
  centroids?: ScatterCentroid[];
  xLabel: string;
  yLabel: string;
  showDiagonal?: boolean;
  height?: number;
  selectedId?: number | null;
  onSelectPoint?: (id: number) => void;
}

function formatTick(v: number): string {
  if (!Number.isFinite(v)) return '0';
  const abs = Math.abs(v);
  if (abs >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(v / 1_000).toFixed(1)}k`;
  if (abs >= 10) return v.toFixed(1);
  if (abs >= 0.1 || abs === 0) return v.toFixed(2);
  return v.toExponential(1);
}

export function ScatterPlot({
  data,
  centroids = [],
  xLabel,
  yLabel,
  showDiagonal = false,
  height = 290,
  selectedId = null,
  onSelectPoint,
}: ScatterPlotProps) {
  const [hovered, setHovered] = useState<ScatterDatum | null>(null);

  const width = 560;
  const pad = { top: 20, right: 20, bottom: 42, left: 58 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const { xMin, xMax, yMin, yMax } = useMemo(() => {
    const xs = [...data.map((d) => d.x), ...centroids.map((c) => c.x)].filter(Number.isFinite);
    const ys = [...data.map((d) => d.y), ...centroids.map((c) => c.y)].filter(Number.isFinite);
    if (xs.length === 0 || ys.length === 0) {
      return { xMin: 0, xMax: 1, yMin: 0, yMax: 1 };
    }
    let minX = Math.min(...xs);
    let maxX = Math.max(...xs);
    let minY = Math.min(...ys);
    let maxY = Math.max(...ys);
    if (showDiagonal) {
      minX = minY = Math.min(minX, minY);
      maxX = maxY = Math.max(maxX, maxY);
    }
    const dx = maxX - minX || 1;
    const dy = maxY - minY || 1;
    return {
      xMin: minX - dx * 0.05,
      xMax: maxX + dx * 0.05,
      yMin: minY - dy * 0.05,
      yMax: maxY + dy * 0.05,
    };
  }, [data, centroids, showDiagonal]);

  const toX = (x: number) => pad.left + ((x - xMin) / (xMax - xMin)) * plotW;
  const toY = (y: number) => pad.top + plotH - ((y - yMin) / (yMax - yMin)) * plotH;

  const ticks = [0, 0.25, 0.5, 0.75, 1];

  // Cap visible SVG nodes slightly if huge so dragging/hovering stays silky smooth
  const renderedData = useMemo(() => {
    if (data.length <= 1200) return data;
    const anomalies = data.filter((d) => d.isAnomaly);
    const normal = data.filter((d) => !d.isAnomaly);
    const step = Math.ceil(normal.length / Math.max(1, 1200 - anomalies.length));
    return [...normal.filter((_, i) => i % step === 0), ...anomalies];
  }, [data]);

  return (
    <div className="ml-scatter-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="ml-scatter-svg"
        role="img"
        aria-label={`${yLabel} vs ${xLabel}`}
      >
        {/* Grid lines */}
        {ticks.map((t) => {
          const x = pad.left + t * plotW;
          const y = pad.top + t * plotH;
          return (
            <g key={t}>
              <line
                x1={pad.left}
                y1={y}
                x2={pad.left + plotW}
                y2={y}
                stroke="rgba(148,175,214,0.12)"
                strokeDasharray="3 3"
              />
              <line
                x1={x}
                y1={pad.top}
                x2={x}
                y2={pad.top + plotH}
                stroke="rgba(148,175,214,0.08)"
              />
              <text
                x={pad.left - 8}
                y={y + 3}
                textAnchor="end"
                fill="#7f91ad"
                fontSize="9"
                fontFamily="var(--mono)"
              >
                {formatTick(yMax - t * (yMax - yMin))}
              </text>
              <text
                x={x}
                y={pad.top + plotH + 15}
                textAnchor="middle"
                fill="#7f91ad"
                fontSize="9"
                fontFamily="var(--mono)"
              >
                {formatTick(xMin + t * (xMax - xMin))}
              </text>
            </g>
          );
        })}

        {/* Axes */}
        <line
          x1={pad.left}
          y1={pad.top + plotH}
          x2={pad.left + plotW}
          y2={pad.top + plotH}
          stroke="rgba(148,175,214,0.3)"
        />
        <line
          x1={pad.left}
          y1={pad.top}
          x2={pad.left}
          y2={pad.top + plotH}
          stroke="rgba(148,175,214,0.3)"
        />

        {/* Perfect prediction diagonal (regression) */}
        {showDiagonal && (
          <line
            x1={toX(xMin)}
            y1={toY(xMin)}
            x2={toX(xMax)}
            y2={toY(xMax)}
            stroke="rgba(103,213,240,0.45)"
            strokeWidth="1.5"
            strokeDasharray="5 4"
          />
        )}

        {/* Normal points */}
        {renderedData
          .filter((d) => !d.isAnomaly)
          .map((d) => {
            const isActive = hovered?.id === d.id || selectedId === d.id;
            return (
              <circle
                key={d.id}
                cx={toX(d.x)}
                cy={toY(d.y)}
                r={isActive ? 6 : 3.8}
                fill={d.color}
                fillOpacity={isActive ? 1 : 0.78}
                stroke={isActive ? '#ffffff' : 'rgba(4,7,13,0.7)'}
                strokeWidth={isActive ? 1.6 : 0.6}
                style={{ cursor: 'pointer', transition: 'r 0.1s ease' }}
                onMouseEnter={() => setHovered(d)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => onSelectPoint?.(d.id)}
              />
            );
          })}

        {/* Outlier / anomaly points highlighted cleanly */}
        {renderedData
          .filter((d) => d.isAnomaly)
          .map((d) => {
            const isActive = hovered?.id === d.id || selectedId === d.id;
            return (
              <g
                key={d.id}
                style={{ cursor: 'pointer' }}
                onMouseEnter={() => setHovered(d)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => onSelectPoint?.(d.id)}
              >
                <circle
                  cx={toX(d.x)}
                  cy={toY(d.y)}
                  r={isActive ? 9 : 7.5}
                  fill="none"
                  stroke={selectedId === d.id ? '#ffffff' : '#f06558'}
                  strokeWidth={isActive ? 1.9 : 1.4}
                  strokeOpacity="0.92"
                />
                <circle
                  cx={toX(d.x)}
                  cy={toY(d.y)}
                  r={4.2}
                  fill={d.color}
                  stroke="#ffffff"
                  strokeWidth="1"
                />
              </g>
            );
          })}

        {/* Cluster centroids */}
        {centroids.map((c, idx) => {
          const cx = toX(c.x);
          const cy = toY(c.y);
          return (
            <g key={`c-${idx}`}>
              <line
                x1={cx - 6}
                y1={cy}
                x2={cx + 6}
                y2={cy}
                stroke="#ffffff"
                strokeWidth="2.2"
              />
              <line
                x1={cx}
                y1={cy - 6}
                x2={cx}
                y2={cy + 6}
                stroke="#ffffff"
                strokeWidth="2.2"
              />
              <circle cx={cx} cy={cy} r={3} fill={c.color} stroke="#04070d" strokeWidth="1" />
            </g>
          );
        })}

        {/* Axis labels */}
        <text
          x={pad.left + plotW / 2}
          y={height - 8}
          textAnchor="middle"
          fill="#b7c6dc"
          fontSize="10"
          fontFamily="var(--mono)"
        >
          {xLabel}
        </text>
        <text
          transform={`translate(14, ${pad.top + plotH / 2}) rotate(-90)`}
          textAnchor="middle"
          fill="#b7c6dc"
          fontSize="10"
          fontFamily="var(--mono)"
        >
          {yLabel}
        </text>
      </svg>

      <div className="ml-scatter-footer">
        {hovered ? (
          <span>
            <strong style={{ color: hovered.isAnomaly ? '#ffb1a8' : '#e6ecf5' }}>
              {hovered.label}
            </strong>{' '}
            &middot; {xLabel}: <code>{formatTick(hovered.x)}</code> &middot; {yLabel}:{' '}
            <code>{formatTick(hovered.y)}</code>
            {hovered.meta ? ` · ${hovered.meta}` : ''}
          </span>
        ) : (
          <span className="ml-muted">
            Hover points to inspect values
            {data.length > renderedData.length
              ? ` · Showing ${renderedData.length.toLocaleString()} of ${data.length.toLocaleString()} rows`
              : ''}
            {centroids.length > 0 ? ' · + = cluster centroid · Red ring = outlier' : ''}
          </span>
        )}
      </div>
    </div>
  );
}
