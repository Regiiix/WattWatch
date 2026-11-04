# Appendix G – Web System Source Codes

**Project Title:** WattWatch: An IoT-Based Electrical Energy Monitoring and Appliance-Level Consumption Awareness System  
**Institution:** Saint Joseph College | College of Computer Studies (BSIT)  
**Framework:** Next.js 15 (App Router, TypeScript, React 19)  

---

## Listing G1. Core Mathematical and Synergy Calculations (`src/lib/calculations.ts`)

```typescript
export interface NormalizedReading {
  applianceId: string;
  applianceName: string;
  voltage: number;
  current: number;
  power: number;
  energy: number;
  powerFactor: number;
}

/**
 * Calculates net appliance wattage by subtracting the monitoring rig's idle baseline.
 */
export const getCorrectedCalibrationWatts = (
  averageWatts: number,
  baselineWatts = 0
): number => Math.max(0, (Number(averageWatts) || 0) - (Number(baselineWatts) || 0));

/**
 * Computes projected monthly kilowatt-hours based on assumed daily hours and 30-day month.
 */
export const calculateMonthlyEnergyKwh = (watts: number, hours = 1): number =>
  (Math.max(0, Number(watts) || 0) * Math.max(0, Number(hours) || 0) * 30) / 1000;

/**
 * Projects monthly cost in Philippine Pesos given the confirmed electricity tariff rate.
 */
export const calculateMonthlyCost = (kwh: number, rate = 14.83): number =>
  Math.max(0, Number(kwh) || 0) * Math.max(0, Number(rate) || 0);

/**
 * Formats currency values into clean Philippine Peso (PHP) format.
 */
export const formatCurrency = (value: number): string =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
    .format(Number(value) || 0)
    .replace(/^₱\s?/, "₱ ");
```

---

## Listing G2. Persistent Standby SVG Arc Gauge (`src/components/SvgArcGauge.tsx`)

```tsx
import React from "react";

interface SvgArcGaugeProps {
  value: number;
  max: number;
  unit: string;
  label: string;
  color?: string;
}

export const SvgArcGauge: React.FC<SvgArcGaugeProps> = ({
  value,
  max,
  unit,
  label,
  color = "#22c55e"
}) => {
  const clampedValue = Math.min(Math.max(value, 0), max);
  const percentage = max > 0 ? clampedValue / max : 0;
  
  // 180-degree semi-circle geometry
  const radius = 80;
  const circumference = Math.PI * radius;
  const strokeDashoffset = circumference * (1 - percentage);

  return (
    <div className="flex flex-col items-center justify-center p-4">
      <svg width="200" height="110" viewBox="0 0 200 110" className="overflow-visible">
        {/* Standby Background Arc Track */}
        <path
          d="M 20 100 A 80 80 0 0 1 180 100"
          fill="none"
          stroke="#e2e8f0"
          strokeWidth="14"
          strokeLinecap="round"
        />
        {/* Dynamic Telemetry Metric Arc */}
        <path
          d="M 20 100 A 80 80 0 0 1 180 100"
          fill="none"
          stroke={color}
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          style={{ transition: "stroke-dashoffset 0.5s ease" }}
        />
      </svg>
      <div className="-mt-8 text-center">
        <span className="text-2xl font-bold font-mono text-slate-800">
          {clampedValue.toFixed(1)}
        </span>
        <span className="ml-1 text-sm font-semibold text-slate-500">{unit}</span>
        <p className="text-xs uppercase tracking-wider text-slate-400 mt-1">{label}</p>
      </div>
    </div>
  );
};
```

---

## Listing G3. Client-Side 15-Minute Lease Heartbeat Hook (`src/hooks/useDeviceTelemetry.ts` snippet)

```typescript
// Background lease keep-alive timer preventing session expiration during long-duration runs
useEffect(() => {
  if (!deviceId || !user) return;

  const refreshLeaseHeartbeat = async () => {
    try {
      await supabase
        .from("device_owners")
        .update({ active_until: new Date(Date.now() + 24 * 3600 * 1000).toISOString() })
        .eq("device_id", deviceId)
        .eq("user_id", user.id);
      console.log("[WattWatch] 24-hour hardware lease successfully refreshed.");
    } catch (err) {
      console.error("[WattWatch] Failed to refresh lease heartbeat:", err);
    }
  };

  // Heartbeat triggers every 15 minutes (900,000 ms)
  const intervalId = setInterval(refreshLeaseHeartbeat, 15 * 60 * 1000);
  return () => clearInterval(intervalId);
}, [deviceId, user]);
```
