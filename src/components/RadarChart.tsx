import type { CodePrintAxes } from '../types';

interface RadarSeries {
  label: string;
  axes: CodePrintAxes;
  strokeColor: string;
  fillColor: string;
}

interface RadarChartProps {
  primary: RadarSeries;
  secondary?: RadarSeries;
  size?: number;
}

const AXES: Array<{ key: keyof CodePrintAxes; label: string }> = [
  { key: 'commitFrequency', label: 'Commit Freq' },
  { key: 'codeComplexity', label: 'Complexity' },
  { key: 'languageDiversity', label: 'Languages' },
  { key: 'debugging', label: 'Debugging' },
  { key: 'collaboration', label: 'Collab' },
  { key: 'consistency', label: 'Consistency' },
];

export function RadarChart({ primary, secondary, size = 280 }: RadarChartProps) {
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.34;
  const rings = [25, 50, 75, 100];

  function pointAt(index: number, value: number) {
    const angle = (Math.PI * 2 * index) / AXES.length - Math.PI / 2;
    const r = (Math.max(0, Math.min(100, value)) / 100) * radius;
    return {
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
    };
  }

  function polygonPoints(axes: CodePrintAxes): string {
    return AXES.map((a, idx) => {
      const pt = pointAt(idx, axes[a.key]);
      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    }).join(' ');
  }

  return (
    <div className="flex flex-col items-center gap-3">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label="CodePrint 6-axis radar chart"
        className="overflow-visible max-w-full"
      >
        {rings.map((pct) => {
          const pts = AXES.map((_, idx) => {
            const pt = pointAt(idx, pct);
            return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
          }).join(' ');
          return (
            <polygon
              key={pct}
              points={pts}
              fill="none"
              stroke="currentColor"
              strokeOpacity={0.14}
              strokeWidth={1}
            />
          );
        })}

        {AXES.map((axis, idx) => {
          const outer = pointAt(idx, 100);
          const labelPt = pointAt(idx, 124);
          return (
            <g key={axis.key}>
              <line
                x1={cx}
                y1={cy}
                x2={outer.x}
                y2={outer.y}
                stroke="currentColor"
                strokeOpacity={0.18}
                strokeWidth={1}
              />
              <text
                x={labelPt.x}
                y={labelPt.y}
                textAnchor="middle"
                dominantBaseline="middle"
                className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono text-[10px]"
              >
                {axis.label}
              </text>
            </g>
          );
        })}

        <polygon
          points={polygonPoints(primary.axes)}
          fill={primary.fillColor}
          stroke={primary.strokeColor}
          strokeWidth={2}
        />

        {secondary && (
          <polygon
            points={polygonPoints(secondary.axes)}
            fill={secondary.fillColor}
            stroke={secondary.strokeColor}
            strokeWidth={2}
            strokeDasharray="4 3"
          />
        )}
      </svg>

      {secondary && (
        <div className="flex flex-wrap items-center justify-center gap-4 text-[12px] font-medium">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-3 h-3 rounded-xs inline-block"
              style={{ backgroundColor: primary.strokeColor }}
            />
            {primary.label}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-3 h-3 rounded-xs inline-block"
              style={{ backgroundColor: secondary.strokeColor }}
            />
            {secondary.label}
          </span>
        </div>
      )}
    </div>
  );
}
