import { useRef, useState, type MouseEvent } from 'react';
import { Download } from 'lucide-react';

export interface ChartSeries {
  label: string;
  color: string;
  dashed?: boolean;
  points: Array<{ x: number; y: number }>;
}

interface ScientificLineChartProps {
  title: string;
  xLabel: string;
  yLabel: string;
  series: ChartSeries[];
  logX?: boolean;
  logY?: boolean;
  height?: number;
  exportName?: string;
}

const WIDTH = 740;
const PAD_L = 64;
const PAD_R = 24;
const PAD_T = 22;
const PAD_B = 42;

function fmt(v: number): string {
  if (!Number.isFinite(v)) return '';
  if (Math.abs(v) < 1e-12) return '0';
  if (Math.abs(v) >= 1000 || Math.abs(v) < 0.01) return v.toExponential(1);
  return Number(v.toPrecision(3)).toString();
}

function fmtExact(v: number): string {
  if (!Number.isFinite(v)) return '—';
  if (Math.abs(v) < 1e-12) return '0';
  if (Math.abs(v) >= 1e4 || Math.abs(v) < 1e-3) return v.toExponential(3);
  return v.toFixed(5);
}

export function ScientificLineChart({
  title,
  xLabel,
  yLabel,
  series,
  logX = false,
  logY = false,
  height = 290,
  exportName = 'oql-chart',
}: ScientificLineChartProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoverTx, setHoverTx] = useState<number | null>(null);

  const transformX = (x: number) => (logX ? Math.log10(Math.max(x, 1e-15)) : x);
  const transformY = (y: number) => (logY ? Math.log10(Math.max(y, 1e-15)) : y);

  const validPoints: Array<{ tx: number; ty: number }> = [];
  for (const s of series) {
    for (const p of s.points) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      if (logX && p.x <= 0) continue;
      if (logY && p.y <= 0) continue;
      validPoints.push({ tx: transformX(p.x), ty: transformY(p.y) });
    }
  }

  let xMin = 0;
  let xMax = 1;
  let yMin = 0;
  let yMax = 1;

  if (validPoints.length > 0) {
    xMin = Math.min(...validPoints.map((p) => p.tx));
    xMax = Math.max(...validPoints.map((p) => p.tx));
    yMin = Math.min(...validPoints.map((p) => p.ty));
    yMax = Math.max(...validPoints.map((p) => p.ty));
    if (Math.abs(xMax - xMin) < 1e-12) {
      xMin -= 0.5;
      xMax += 0.5;
    }
    if (Math.abs(yMax - yMin) < 1e-12) {
      yMin -= 0.5;
      yMax += 0.5;
    } else {
      const m = (yMax - yMin) * 0.1;
      yMin -= m;
      yMax += m;
    }
  }

  const innerW = WIDTH - PAD_L - PAD_R;
  const innerH = height - PAD_T - PAD_B;
  const toX = (tx: number) => PAD_L + ((tx - xMin) / (xMax - xMin)) * innerW;
  const toY = (ty: number) => PAD_T + innerH - ((ty - yMin) / (yMax - yMin)) * innerH;

  const xTicks = Array.from({ length: 5 }, (_, i) => xMin + ((xMax - xMin) * i) / 4);
  const yTicks = Array.from({ length: 5 }, (_, i) => yMin + ((yMax - yMin) * i) / 4);

  const handleMouseMove = (e: MouseEvent<SVGSVGElement>) => {
    if (validPoints.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * WIDTH;
    if (relX < PAD_L || relX > WIDTH - PAD_R) {
      setHoverTx(null);
      return;
    }
    const frac = (relX - PAD_L) / innerW;
    setHoverTx(xMin + frac * (xMax - xMin));
  };

  // Snap nearest point per series when hovering
  const hoverSamples =
    hoverTx === null
      ? []
      : series
          .map((s) => {
            const pts = s.points.filter(
              (p) =>
                Number.isFinite(p.x) &&
                Number.isFinite(p.y) &&
                (!logX || p.x > 0) &&
                (!logY || p.y > 0),
            );
            if (pts.length === 0) return null;
            let best = pts[0];
            let bestDist = Math.abs(transformX(best.x) - hoverTx);
            for (const p of pts) {
              const d = Math.abs(transformX(p.x) - hoverTx);
              if (d < bestDist) {
                best = p;
                bestDist = d;
              }
            }
            return { label: s.label, color: s.color, x: best.x, y: best.y };
          })
          .filter((item): item is NonNullable<typeof item> => item !== null);

  const activeSnapX = hoverSamples.length > 0 ? transformX(hoverSamples[0].x) : null;

  const buildSerializedSvg = () => {
    const svgEl = svgRef.current;
    if (!svgEl) return null;
    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    // Strip transient hover nodes from exported asset
    clone.querySelectorAll('[data-hover-only="true"]').forEach((n) => n.remove());
    const isDark = document.documentElement.classList.contains('dark');
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('style', `background:${isDark ? '#0f172a' : '#ffffff'}`);
    return new XMLSerializer().serializeToString(clone);
  };

  const exportSvg = () => {
    const raw = buildSerializedSvg();
    if (!raw) return;
    const blob = new Blob([raw], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${exportName}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportPng = () => {
    const raw = buildSerializedSvg();
    if (!raw) return;
    const svgBlob = new Blob([raw], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = WIDTH * 2;
      canvas.height = height * 2;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = document.documentElement.classList.contains('dark')
          ? '#0f172a'
          : '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pngUrl = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `${exportName}.png`;
        a.click();
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  return (
    <div className="lab-card rounded-xl p-5 sm:p-6 print-break-inside-avoid">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {title}
          </h3>
          <div className="flex flex-wrap items-center gap-4 mt-1 text-xs text-slate-600 dark:text-slate-400">
            {series.map((s) => (
              <span key={s.label} className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block w-4 h-0.5"
                  style={{
                    backgroundColor: s.dashed ? 'transparent' : s.color,
                    borderTop: s.dashed ? `2px dashed ${s.color}` : undefined,
                  }}
                />
                {s.label}
              </span>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-1.5 print:hidden">
          <button
            type="button"
            onClick={exportSvg}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Download className="w-3 h-3" /> SVG
          </button>
          <button
            type="button"
            onClick={exportPng}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Download className="w-3 h-3" /> PNG
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${WIDTH} ${height}`}
          className="w-full h-auto min-w-[400px] cursor-crosshair select-none"
          role="img"
          aria-label={title}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverTx(null)}
        >
          {yTicks.map((yt, idx) => {
            const sy = toY(yt);
            const displayVal = logY ? Math.pow(10, yt) : yt;
            return (
              <g key={`yt-${idx}`}>
                <line
                  x1={PAD_L}
                  y1={sy}
                  x2={WIDTH - PAD_R}
                  y2={sy}
                  stroke="#94a3b8"
                  strokeOpacity={0.25}
                  strokeWidth={1}
                />
                <text
                  x={PAD_L - 8}
                  y={sy + 4}
                  textAnchor="end"
                  fill="#64748b"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {fmt(displayVal)}
                </text>
              </g>
            );
          })}

          {xTicks.map((xt, idx) => {
            const sx = toX(xt);
            const displayVal = logX ? Math.pow(10, xt) : xt;
            return (
              <g key={`xt-${idx}`}>
                <line
                  x1={sx}
                  y1={PAD_T}
                  x2={sx}
                  y2={height - PAD_B}
                  stroke="#94a3b8"
                  strokeOpacity={0.18}
                  strokeWidth={1}
                />
                <text
                  x={sx}
                  y={height - PAD_B + 16}
                  textAnchor="middle"
                  fill="#64748b"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {fmt(displayVal)}
                </text>
              </g>
            );
          })}

          <rect
            x={PAD_L}
            y={PAD_T}
            width={innerW}
            height={innerH}
            fill="none"
            stroke="#94a3b8"
            strokeOpacity={0.5}
            strokeWidth={1}
          />

          {/* Zero horizontal reference line (linear Y only) */}
          {!logY && yMin < 0 && yMax > 0 && (
            <line
              x1={PAD_L}
              y1={toY(0)}
              x2={WIDTH - PAD_R}
              y2={toY(0)}
              stroke="#64748b"
              strokeOpacity={0.7}
              strokeWidth={1}
              strokeDasharray="4 4"
            />
          )}

          {series.map((s) => {
            const filtered = s.points.filter(
              (p) =>
                Number.isFinite(p.x) &&
                Number.isFinite(p.y) &&
                (!logX || p.x > 0) &&
                (!logY || p.y > 0),
            );
            if (filtered.length < 2) return null;
            const d = filtered
              .map(
                (p, i) =>
                  `${i === 0 ? 'M' : 'L'} ${toX(transformX(p.x)).toFixed(2)} ${toY(transformY(p.y)).toFixed(2)}`,
              )
              .join(' ');
            return (
              <path
                key={s.label}
                d={d}
                fill="none"
                stroke={s.color}
                strokeWidth={2}
                strokeDasharray={s.dashed ? '6 4' : undefined}
                strokeLinejoin="round"
              />
            );
          })}

          {/* Interactive hover crosshair & snapped data points */}
          {activeSnapX !== null && (
            <g data-hover-only="true">
              <line
                x1={toX(activeSnapX)}
                y1={PAD_T}
                x2={toX(activeSnapX)}
                y2={height - PAD_B}
                stroke="#64748b"
                strokeOpacity={0.7}
                strokeWidth={1}
                strokeDasharray="3 3"
              />
              {hoverSamples.map((hs) => (
                <circle
                  key={`dot-${hs.label}`}
                  cx={toX(transformX(hs.x))}
                  cy={toY(transformY(hs.y))}
                  r={4}
                  fill="#ffffff"
                  stroke={hs.color}
                  strokeWidth={2}
                />
              ))}
            </g>
          )}

          <text
            x={PAD_L + innerW / 2}
            y={height - 8}
            textAnchor="middle"
            fill="#64748b"
            fontSize="11"
            fontFamily="IBM Plex Sans, sans-serif"
          >
            {xLabel}
          </text>
          <text
            x={16}
            y={PAD_T + innerH / 2}
            textAnchor="middle"
            fill="#64748b"
            fontSize="11"
            fontFamily="IBM Plex Sans, sans-serif"
            transform={`rotate(-90 16 ${PAD_T + innerH / 2})`}
          >
            {yLabel}
          </text>
        </svg>
      </div>

      {/* Live readout strip */}
      <div className="mt-2 min-h-[1.25rem] flex flex-wrap items-center justify-end gap-x-4 gap-y-1 font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
        {hoverSamples.length > 0 && (
          <>
            <span className="text-slate-500 dark:text-slate-400">
              {xLabel} = {fmtExact(hoverSamples[0].x)}
            </span>
            {hoverSamples.map((hs) => (
              <span key={hs.label} className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block w-2 h-2 rounded-full"
                  style={{ backgroundColor: hs.color }}
                />
                {hs.label}: {fmtExact(hs.y)}
              </span>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
