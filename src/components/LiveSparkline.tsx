"use client";

import React, { useState, useRef, useMemo } from "react";

interface LiveSparklineProps {
  data: number[];
  color?: string;
  height?: number;
  min?: number;
  max?: number;
  className?: string;
}

export const LiveSparkline: React.FC<LiveSparklineProps> = React.memo(({
  data,
  color = "#10B981", // Emerald Vercel live accent
  height = 50,
  min: forceMin,
  max: forceMax,
  className = ""
}) => {
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const svgWrapRef = useRef<HTMLDivElement | null>(null);

  const width = 360;
  const paddingY = 6;
  const effectiveHeight = Math.max(16, height - paddingY * 2);

  // Decimate oversized streams gently while always preserving first and last samples
  const series = useMemo(() => {
    if (!data || data.length <= 24) return data || [];
    const stride = Math.ceil(data.length / 24);
    return data.filter((_, idx) => idx === 0 || idx === data.length - 1 || idx % stride === 0);
  }, [data]);

  if (!series || series.length < 2) {
    return (
      <div
        style={{ height }}
        className={`w-full flex items-center justify-center text-xs text-[var(--text-dim)] font-mono ${className}`}
      >
        Waiting for stream...
      </div>
    );
  }

  const rawMin = forceMin !== undefined ? forceMin : Math.min(...series);
  const rawMax = forceMax !== undefined ? forceMax : Math.max(...series);
  const span = rawMax - rawMin;
  const pad = span < 1 ? 1 : span * 0.1;
  const dataMin = forceMin !== undefined ? forceMin : Math.max(0, rawMin - pad);
  const dataMax = forceMax !== undefined ? forceMax : rawMax + pad;
  const range = Math.max(0.5, dataMax - dataMin);

  const coords = series.map((val, idx) => {
    const x = (idx / (series.length - 1)) * width;
    const normalized = span < 0.05 && forceMin === undefined ? 0.5 : (val - dataMin) / range;
    const y = height - paddingY - normalized * effectiveHeight;
    return { x, y, val };
  });

  const avgVal = series.reduce((acc, v) => acc + v, 0) / series.length;
  const avgNormalized = span < 0.05 && forceMin === undefined ? 0.5 : (avgVal - dataMin) / range;
  const avgY = height - paddingY - avgNormalized * effectiveHeight;
  const lastPoint = coords[coords.length - 1];

  const points = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`);
  const pathD = `M ${points.join(" L ")}`;
  const areaD = `${pathD} L ${width},${height} L 0,${height} Z`;

  const updateScrubFromClientX = (clientX: number) => {
    const el = svgWrapRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const idx = Math.round(ratio * (series.length - 1));
    setScrubIndex(idx);
  };

  const activePoint = scrubIndex !== null && coords[scrubIndex] ? coords[scrubIndex] : null;
  const activePctLeft = scrubIndex !== null && series.length > 1
    ? (scrubIndex / (series.length - 1)) * 100
    : 0;

  return (
    <div
      ref={svgWrapRef}
      className={`w-full overflow-hidden relative select-none ww-landscape-compact-chart ${className}`}
      style={{ height, touchAction: "pan-y" }}
      onPointerDown={(e) => {
        if (e.currentTarget.setPointerCapture) {
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch (_) {}
        }
        updateScrubFromClientX(e.clientX);
      }}
      onPointerMove={(e) => {
        if (e.buttons > 0 || e.pointerType === "mouse" || scrubIndex !== null) {
          updateScrubFromClientX(e.clientX);
        }
      }}
      onPointerUp={() => setScrubIndex(null)}
      onPointerCancel={() => setScrubIndex(null)}
      onPointerLeave={() => setScrubIndex(null)}
    >
      {activePoint && (
        <div
          className="absolute top-0.5 z-10 pointer-events-none px-1.5 py-0.5 rounded bg-[var(--text-heading)] text-[var(--surface)] text-xs font-mono font-bold whitespace-nowrap shadow-sm border border-[var(--border)] -translate-x-1/2"
          style={{ left: `${Math.min(88, Math.max(12, activePctLeft))}%` }}
        >
          {activePoint.val.toFixed(1)}W · #{(scrubIndex ?? 0) + 1}
        </div>
      )}
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="w-full h-full block"
        style={{ width: "100%", height: "100%" }}
      >
        <defs>
          <linearGradient id={`sparkline-grad-${color.replace("#", "")}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.25} />
            <stop offset="100%" stopColor={color} stopOpacity={0.0} />
          </linearGradient>
        </defs>
        <line
          x1={0}
          y1={avgY}
          x2={width}
          y2={avgY}
          stroke={color}
          strokeWidth="1"
          strokeDasharray="4 4"
          vectorEffect="non-scaling-stroke"
          opacity={0.28}
        />
        <path d={areaD} fill={`url(#sparkline-grad-${color.replace("#", "")})`} />
        <path
          d={pathD}
          fill="none"
          stroke={color}
          strokeWidth="2.5"
          vectorEffect="non-scaling-stroke"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {!activePoint && lastPoint && (
          <>
            <circle
              cx={lastPoint.x}
              cy={lastPoint.y}
              r="4.5"
              fill={color}
              opacity={0.28}
              className="ww-sparkline-beacon"
            />
            <circle
              cx={lastPoint.x}
              cy={lastPoint.y}
              r="2.75"
              fill={color}
              stroke="#ffffff"
              strokeWidth="1.25"
            />
          </>
        )}
        {activePoint && (
          <>
            <line
              x1={activePoint.x}
              y1={0}
              x2={activePoint.x}
              y2={height}
              stroke={color}
              strokeWidth="1"
              strokeDasharray="2 2"
              opacity={0.7}
            />
            <circle
              cx={activePoint.x}
              cy={activePoint.y}
              r="3.5"
              fill={color}
              stroke="#ffffff"
              strokeWidth="1.5"
            />
          </>
        )}
      </svg>
    </div>
  );
});
LiveSparkline.displayName = "LiveSparkline";
