"use client";

import React from "react";

interface LiveSparklineProps {
  data: number[];
  color?: string;
  height?: number;
  min?: number;
  max?: number;
}

export const LiveSparkline: React.FC<LiveSparklineProps> = React.memo(({
  data,
  color = "#10B981", // Emerald Vercel live accent
  height = 50,
  min: forceMin,
  max: forceMax
}) => {
  if (!data || data.length < 2) {
    return (
      <div
        style={{ height }}
        className="w-full flex items-center justify-center text-xs text-[var(--text-dim)] font-mono"
      >
        Waiting for stream...
      </div>
    );
  }

  const width = 360;
  const paddingY = 6;
  const effectiveHeight = height - paddingY * 2;

  const dataMin = forceMin !== undefined ? forceMin : Math.min(...data);
  const dataMax = forceMax !== undefined ? forceMax : Math.max(...data);
  const range = dataMax - dataMin || 1;

  const points = data.map((val, idx) => {
    const x = (idx / (data.length - 1)) * width;
    const y = height - paddingY - ((val - dataMin) / range) * effectiveHeight;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const pathD = `M ${points.join(" L ")}`;
  const areaD = `${pathD} L ${width},${height} L 0,${height} Z`;

  return (
    <div className="w-full overflow-hidden" style={{ height }}>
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
        <path d={areaD} fill={`url(#sparkline-grad-${color.replace("#", "")})`} />
        <path
          d={pathD}
          fill="none"
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
});
LiveSparkline.displayName = "LiveSparkline";
