import { useMemo, useState, type MouseEvent } from 'react';
import type { PlotPoint } from '../core/quadrature/index.ts';

interface IntegralPlotProps {
  samplePoints: PlotPoint[];
  trapezoidNodes: PlotPoint[];
  lowerBound: number;
  upperBound: number;
  nodesTruncated: boolean;
  showTrapezoids: boolean;
  onToggleTrapezoids: () => void;
  labels: {
    title: string;
    noteTruncated: string;
    legendCurve: string;
    legendTrap: string;
    showTrapezoids: string;
  };
}

const WIDTH = 760;
const HEIGHT = 320;
const PAD_LEFT = 58;
const PAD_RIGHT = 24;
const PAD_TOP = 24;
const PAD_BOTTOM = 38;

function formatTick(value: number): string {
  if (Math.abs(value) < 1e-12) return '0';
  if (Math.abs(value) >= 1000 || Math.abs(value) < 0.01) {
    return value.toExponential(1);
  }
  return Number(value.toPrecision(3)).toString();
}

export function IntegralPlot({
  samplePoints,
  trapezoidNodes,
  lowerBound,
  upperBound,
  nodesTruncated,
  showTrapezoids,
  onToggleTrapezoids,
  labels,
}: IntegralPlotProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const geometry = useMemo(() => {
    const a = Math.min(lowerBound, upperBound);
    const b = Math.max(lowerBound, upperBound);
    const allY = [0, ...samplePoints.map((p) => p.y), ...trapezoidNodes.map((p) => p.y)];
    let yMin = Math.min(...allY);
    let yMax = Math.max(...allY);

    if (Math.abs(yMax - yMin) < 1e-12) {
      yMin -= 1;
      yMax += 1;
    } else {
      const margin = (yMax - yMin) * 0.1;
      yMin -= margin;
      yMax += margin;
    }

    const innerW = WIDTH - PAD_LEFT - PAD_RIGHT;
    const innerH = HEIGHT - PAD_TOP - PAD_BOTTOM;
    const xSpan = Math.max(b - a, 1e-12);
    const ySpan = yMax - yMin;

    const toSvgX = (x: number) => PAD_LEFT + ((x - a) / xSpan) * innerW;
    const toSvgY = (y: number) => PAD_TOP + innerH - ((y - yMin) / ySpan) * innerH;

    const curvePath = samplePoints
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toSvgX(p.x).toFixed(2)} ${toSvgY(p.y).toFixed(2)}`)
      .join(' ');

    const yZero = toSvgY(0);

    const xTicks = Array.from({ length: 5 }, (_, i) => a + (xSpan * i) / 4);
    const yTicks = Array.from({ length: 5 }, (_, i) => yMin + (ySpan * i) / 4);

    const trapezoids = trapezoidNodes.slice(0, -1).map((p0, i) => {
      const p1 = trapezoidNodes[i + 1];
      const x0 = toSvgX(p0.x).toFixed(2);
      const x1 = toSvgX(p1.x).toFixed(2);
      const y0 = toSvgY(p0.y).toFixed(2);
      const y1 = toSvgY(p1.y).toFixed(2);
      const z = yZero.toFixed(2);
      const isPositive = 0.5 * (p0.y + p1.y) >= 0;
      return {
        points: `${x0},${z} ${x0},${y0} ${x1},${y1} ${x1},${z}`,
        isPositive,
      };
    });

    return {
      a,
      b,
      yMin,
      yMax,
      yZero,
      xTicks,
      yTicks,
      toSvgX,
      toSvgY,
      curvePath,
      trapezoids,
    };
  }, [samplePoints, trapezoidNodes, lowerBound, upperBound]);

  const handleMouseMove = (e: MouseEvent<SVGSVGElement>) => {
    if (samplePoints.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * WIDTH;
    const innerW = WIDTH - PAD_LEFT - PAD_RIGHT;
    if (relX < PAD_LEFT || relX > WIDTH - PAD_RIGHT) {
      setHoverIdx(null);
      return;
    }
    const frac = (relX - PAD_LEFT) / innerW;
    const idx = Math.max(0, Math.min(samplePoints.length - 1, Math.round(frac * (samplePoints.length - 1))));
    setHoverIdx(idx);
  };

  const hoverPoint = hoverIdx !== null ? samplePoints[hoverIdx] : null;

  return (
    <div className="lab-card rounded-xl p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {labels.title}
          </h3>
          <div className="flex flex-wrap items-center gap-4 mt-1 text-xs text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-0.5 bg-blue-800 dark:bg-blue-400 inline-block" aria-hidden="true" />
              {labels.legendCurve}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 bg-blue-700/15 dark:bg-blue-400/20 border border-blue-700/50 dark:border-blue-400/50 inline-block" aria-hidden="true" />
              {labels.legendTrap}
            </span>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none whitespace-nowrap">
          <input
            type="checkbox"
            checked={showTrapezoids}
            onChange={onToggleTrapezoids}
            className="rounded border-slate-300 dark:border-slate-600 accent-blue-800 dark:accent-blue-500"
          />
          {labels.showTrapezoids}
        </label>
      </div>

      <div className="relative w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="w-full h-auto min-w-[420px] cursor-crosshair select-none"
          role="img"
          aria-label={labels.title}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Horizontal grid lines */}
          {geometry.yTicks.map((yt, idx) => {
            const sy = geometry.toSvgY(yt);
            return (
              <g key={`y-${idx}`}>
                <line
                  x1={PAD_LEFT}
                  y1={sy}
                  x2={WIDTH - PAD_RIGHT}
                  y2={sy}
                  className="stroke-slate-200 dark:stroke-slate-800"
                  strokeWidth={1}
                />
                <text
                  x={PAD_LEFT - 8}
                  y={sy + 4}
                  textAnchor="end"
                  className="fill-slate-500 dark:fill-slate-400 font-mono text-[10px]"
                >
                  {formatTick(yt)}
                </text>
              </g>
            );
          })}

          {/* Vertical grid lines */}
          {geometry.xTicks.map((xt, idx) => {
            const sx = geometry.toSvgX(xt);
            return (
              <g key={`x-${idx}`}>
                <line
                  x1={sx}
                  y1={PAD_TOP}
                  x2={sx}
                  y2={HEIGHT - PAD_BOTTOM}
                  className="stroke-slate-200/70 dark:stroke-slate-800/70"
                  strokeWidth={1}
                />
                <text
                  x={sx}
                  y={HEIGHT - PAD_BOTTOM + 18}
                  textAnchor="middle"
                  className="fill-slate-500 dark:fill-slate-400 font-mono text-[10px]"
                >
                  {formatTick(xt)}
                </text>
              </g>
            );
          })}

          {/* Zero axis line */}
          <line
            x1={PAD_LEFT}
            y1={geometry.yZero}
            x2={WIDTH - PAD_RIGHT}
            y2={geometry.yZero}
            className="stroke-slate-400 dark:stroke-slate-600"
            strokeWidth={1.25}
          />

          {/* Plot frame */}
          <rect
            x={PAD_LEFT}
            y={PAD_TOP}
            width={WIDTH - PAD_LEFT - PAD_RIGHT}
            height={HEIGHT - PAD_TOP - PAD_BOTTOM}
            fill="none"
            className="stroke-slate-300 dark:stroke-slate-700"
            strokeWidth={1}
          />

          {/* Trapezoids */}
          {showTrapezoids &&
            geometry.trapezoids.map((t, i) => (
              <polygon
                key={`trap-${i}`}
                points={t.points}
                className={
                  t.isPositive
                    ? 'fill-blue-800/12 dark:fill-blue-400/15 stroke-blue-800/45 dark:stroke-blue-400/45'
                    : 'fill-slate-600/15 dark:fill-amber-400/15 stroke-slate-600/45 dark:stroke-amber-400/45'
                }
                strokeWidth={0.9}
              />
            ))}

          {/* Function curve */}
          {geometry.curvePath && (
            <path
              d={geometry.curvePath}
              fill="none"
              className="stroke-blue-900 dark:stroke-blue-400"
              strokeWidth={2}
              strokeLinejoin="round"
            />
          )}

          {/* Node markers */}
          {showTrapezoids &&
            trapezoidNodes.map((p, i) => (
              <circle
                key={`node-${i}`}
                cx={geometry.toSvgX(p.x)}
                cy={geometry.toSvgY(p.y)}
                r={2.5}
                className="fill-blue-900 dark:fill-blue-300"
              />
            ))}

          {/* Hover crosshair */}
          {hoverPoint && (
            <g>
              <line
                x1={geometry.toSvgX(hoverPoint.x)}
                y1={PAD_TOP}
                x2={geometry.toSvgX(hoverPoint.x)}
                y2={HEIGHT - PAD_BOTTOM}
                className="stroke-slate-500/70 dark:stroke-slate-400/70"
                strokeWidth={1}
                strokeDasharray="3 3"
              />
              <circle
                cx={geometry.toSvgX(hoverPoint.x)}
                cy={geometry.toSvgY(hoverPoint.y)}
                r={4.5}
                className="fill-white dark:fill-slate-900 stroke-blue-800 dark:stroke-blue-400"
                strokeWidth={2}
              />
            </g>
          )}
        </svg>

        {hoverPoint && (
          <div className="mt-2 flex items-center justify-end font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300">
            x = {hoverPoint.x.toFixed(6)} · f(x) = {hoverPoint.y.toFixed(6)}
          </div>
        )}
      </div>

      {nodesTruncated && showTrapezoids && (
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{labels.noteTruncated}</p>
      )}
    </div>
  );
}
