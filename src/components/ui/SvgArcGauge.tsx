"use client";

import React from "react";

interface SvgArcGaugeProps {
  label?: string;
  value: number;
  min: number;
  max: number;
  displayValue: string;
  unit: string;
  minLabel: string;
  maxLabel: string;
  centerSubLabel?: string;
  color?: string;
}

export const SvgArcGauge: React.FC<SvgArcGaugeProps> = ({
  label = "Telemetry gauge",
  value,
  min,
  max,
  displayValue,
  unit,
  minLabel,
  maxLabel,
  centerSubLabel,
  color = "#10B981"
}) => {
  const clamped = Math.min(max, Math.max(min, value));
  const ratio = max > min ? (clamped - min) / (max - min) : 0;

  // Larger, wider semi-circle geometry (260x124 coordinate space; center at 130, 110; radius 94)
  const cx = 130;
  const cy = 110;
  const radius = 94;
  const circumference = Math.PI * radius; // ~295.31
  const strokeDashoffset = circumference * (1 - ratio);

  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuenow={Number(value.toFixed(2))}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuetext={`${displayValue} ${unit}${centerSubLabel ? `, ${centerSubLabel}` : ""}`}
      className="flex flex-col items-center justify-center w-full py-1"
    >
      <div style={{ width: "100%", maxWidth: "290px" }}>
        <svg
          viewBox="0 0 260 124"
          width="100%"
          height="auto"
          aria-hidden="true"
          style={{ display: "block", overflow: "visible" }}
        >
          {/* Outer subtle scale ticks */}
          {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
            const angle = Math.PI * (1 - tick);
            const x1 = cx + (radius + 10) * Math.cos(angle);
            const y1 = cy - (radius + 10) * Math.sin(angle);
            const x2 = cx + (radius + 16) * Math.cos(angle);
            const y2 = cy - (radius + 16) * Math.sin(angle);
            return (
              <line
                key={tick}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke="var(--border-hover)"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
            );
          })}

          {/* Background Track Arc */}
          <path
            d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
            fill="none"
            stroke="var(--border-subtle)"
            strokeWidth="14"
            strokeLinecap="round"
          />

          {/* Active Value Arc */}
          <path
            d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
            fill="none"
            stroke={color}
            strokeWidth="14"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            style={{
              transition: "stroke-dashoffset 0.35s ease, stroke 0.25s ease",
              filter: ratio > 0.01 ? `drop-shadow(0 0 8px ${color}55)` : "none"
            }}
          />

          {/* Primary Numeric Value Locked to Center of Arch */}
          <text
            x={cx}
            y={84}
            textAnchor="middle"
            fill="var(--text-heading)"
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: "32px",
              fontWeight: 700,
              fontVariantNumeric: "tabular-nums",
              letterSpacing: "-0.03em"
            }}
          >
            {displayValue}
          </text>

          {/* Unit Label Stacked Cleanly Below Number */}
          <text
            x={cx}
            y={107}
            textAnchor="middle"
            fill={color}
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: "12.5px",
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.08em"
            }}
          >
            {unit}
          </text>
        </svg>

        {/* Min / Max Scale Labels & Sub-Label Positioned Outside & Below the Arc */}
        <div className="flex items-center justify-between text-xs font-mono text-[var(--text-muted)] px-1 mt-1">
          <span>{minLabel}</span>
          {centerSubLabel && (
            <span className="text-[var(--text-heading)] font-semibold">
              {centerSubLabel}
            </span>
          )}
          <span>{maxLabel}</span>
        </div>
      </div>
    </div>
  );
};
