---
name: system-diagrams-modeling
description: >-
  Expert standard operating procedures for designing, authoring, verifying, and refining
  system architecture diagrams: Context Diagram (Process 0.0), Data Flow Diagrams (DFD Level 0 & Level 1 Exploded Processes)
  in Gane and Sarson notation, and Entity Relationship Diagrams (ERD) in Crow's Foot notation.
  Use whenever generating, validating, or modifying architectural diagrams, SVGs, and capstone system specifications.
---

# System Diagrams & Architectural Modeling Guidelines

This skill provides comprehensive, institutional-grade engineering standards for authoring software and hardware architecture diagrams for the **WattWatch** IoT Smart Electricity Monitoring and Consumption Awareness System.

It guarantees strict compliance with:
1. **Gane and Sarson Notation**: For Context Diagram (Process 0.0), DFD Level 0, and all Level 1 Exploded Processes.
2. **Crow's Foot Notation**: For the production PostgreSQL Entity Relationship Diagram (ERD).
3. **Input-Process-Output (IPO) Paradigm**: For the high-level Conceptual Framework.
4. **Vector SVG Engineering**: For pixel-perfect, publication-ready, and high-contrast visual clarity.

---

## 1. Gane & Sarson Notation Standard

All Data Flow Diagrams in WattWatch must adhere strictly to the Gane and Sarson notation:

```
+-----------------------------------+
|               ENTITY              |  External Entity: Sharp-cornered rectangle
+-----------------------------------+

+-----------------------------------+
|               1.0                 |  Process: Rounded rectangle with a partitioned
|-----------------------------------|  top header band displaying the process number,
|       Process Title Noun/Verb     |  and the process action name below.
+-----------------------------------+

+--------+--------------------------+
|   D1   | DATA STORE TITLE         |  Data Store: Open-ended rectangle (right side open)
+--------+--------------------------+  with a vertical partition separating store ID from title.

------------ Labeled Data Stream ----------->  Data Flow: Solid directed line with arrowhead,
                                               labeled with a descriptive noun/noun phrase.
```

### Core Data Flow Integrity Rules
1. **No Entity-to-Store Direct Flows**: External Entities can **never** connect directly to a Data Store. They must interface through a Process.
2. **No Store-to-Store Direct Flows**: A Data Store can **never** connect directly to another Data Store. A Process must read from one and write to the other.
3. **Process Conservation of Flow**: Every Process must have at least one incoming data flow and at least one outgoing data flow (no black holes, no miracles).
4. **Parent-Child Level 1 Balance**: Every data flow entering or exiting Process $X.0$ in DFD Level 0 **must** exist on the boundary of the exploded Level 1 diagram for Process $X.0$.

---

## 2. Crow's Foot Notation Standard (ERD)

The Entity Relationship Diagram models the live multi-tenant schema deployed on Supabase PostgreSQL 15+.

### Visual Elements
* **Entity Box**: Divided into a gray header band (`#f3f4f6`) with bold table name, and a 3-column body:
  * **Column 1 (Data Type)**: `uuid`, `text`, `int4`, `int8`, `float8`, `bool`, `jsonb`, `timestamptz`. Minimum width: 95px (so `timestamptz` never collides).
  * **Column 2 (Attribute Name)**: Exact PostgreSQL column name. Minimum width: 155px.
  * **Column 3 (Constraint)**: `PK`, `FK`, `PK, FK`, `UQ`. Minimum width: 55px.
* **Cardinality Endpoints**:
  * **Mandatory Exactly One (`||`)**: Two perpendicular tick marks across the line.
  * **Zero or Many (`o<`)**: An open circle followed by a 3-pronged crow's foot towards the table.
  * **Zero or One (`o|`)**: An open circle followed by a single perpendicular tick mark.
* **Relationship Verb Labels**: Labeled with concise verbs (`leases`, `leased_by`, `configures`, `owns`, `accumulates`, `logs`, `records`, `tracks`) placed inside white rounded pill badges.

### ERD Planar Graph Rules (Zero Collisions)
1. **Zero Table-Through Lines**: A relationship line must **never** intersect or pass through the rectangular body of any table.
2. **Zero Criss-Cross Lines**: All connectors must follow planar Manhattan (orthogonal) routing corridors with at least 30px clearance from all table borders.
3. **Corridor Separation**: Parallel lines in the same corridor must maintain at least 25px horizontal/vertical separation.

---

## 3. Production Architecture Mapping (WattWatch)

Every diagram must precisely represent the real features, protocols, and workflows of the current WattWatch project:

### 3.1 External Entities
* **Local Electrical Load / Monitored Appliance**: Physical residential appliances plugged into the monitored receptacle, producing 220V/60Hz AC current waveforms.
* **User: Homeowner / Admin**: Residential consumers operating the responsive web dashboard (mobile/desktop), pairing hardware, calibrating appliances, setting budgets, and reviewing reports.

### 3.2 Six Core Processes (Level 0 Pipeline)
* **1.0 Edge Sensing & Telemetry Ingestion**:
  * 1.1 Sample true-RMS $V_{\text{RMS}}$, $I_{\text{RMS}}$, $P$, $E$, $PF$, and frequency ($f$) via PZEM-004T optical AFE.
  * 1.2 Poll UART at 9600 baud via FreeRTOS non-blocking task with 8s fast Wi-Fi boot fallback.
  * 1.3 Dispatch authenticated JSON telemetry via PostgreSQL RPC (`public.ingest_device_telemetry`) with `device_key_hash`.
* **2.0 Hardware Pairing & 24-Hour Hardware Lease Control**:
  * 2.1 Probe live hardware presence (`GET /api/device/pair`), verifying that `smart-wire-01` has transmitted telemetry within the 25-second freshness window while the OLED displays `"WattWatch Ready / Needs Pairing / Connect in Web App"`.
  * 2.2 Verify single-session lease exclusivity (`POST /api/device/pair`) and bind a renewable 24-hour lease (`active_until = now() + 24h`) in `public.device_owners`, transitioning the OLED to live `[Cloud]` telemetry.
  * 2.3 Maintain lease via 15-minute background heartbeat or revoke lease on user logout / unpair (`DELETE /api/device/pair` / `public.unpair_device`).
* **3.0 Zero-Load Calibration & Baseline Subtraction (~0.8W)**:
  * 3.1 Preflight zero-load calibration: Sample 10 quiescent readings without appliance load, computing idle draw ($P_{\text{baseline}} \approx 0.8\text{W}$) and saving to cloud settings.
  * 3.2 30-second appliance trial run: Capture time-series active power samples and persist raw sample array in `user_calibrations`.
  * 3.3 Noise-floor subtraction: Calculate net appliance wattage ($P_{\text{corrected}} = \max(0, P_{\text{raw}} - P_{\text{baseline}})$) and commit profile to `user_devices`.
* **4.0 Energy Integration, Tariffs & 30-Day Cost Forecasting**:
  * 4.1 Net energy integration: $\Delta E = \max(0, E_{\text{pzem}} - E_{\text{initial}})$.
  * 4.2 Utility tariff calculation: Hourly burn rate ($\text{PHP/hr} = P_{\text{corrected}} \times \text{Tariff} / 1000$).
  * 4.3 30-day bill projection: $E_{\text{monthly}} = P_{\text{corrected}} \times t_{\text{daily}} \times 30 / 1000 \times \text{Tariff}$, logging daily history to `user_history` and sessions to `user_sessions`.
* **5.0 Safety Overload, 3-Tier Budget & Combo Synergy Analytics**:
  * 5.1 Circuit breaker overload monitoring: 1500W caution banner, 2000W critical breaker overload warning.
  * 5.2 3-tier household budget evaluation: Emerald ($<80\%$), Amber ($80\text{--}99\%$), Red Alert ($>100\%$).
  * 5.3 Standby vampire power detection & smart multi-appliance combo synergy energy-saving recommendations.
  * 5.4 Live smart plug heartbeat monitoring: Detect offline state if no telemetry received within $>60\text{s}$.
* **6.0 Dashboard UI, Locked 5-Row Pagination & Reporting**:
  * 6.1 Real-time Overview tab: SVG arc gauges (W, VA, VAR, PF, Hz), telemetry sparklines, and active lease countdown timers.
  * 6.2 Zero-CLS locked-height 5-row paginated table with inline 0.5-hour runtime adjustment steppers.
  * 6.3 Multi-select bulk appliance deletion modal with affirmative red actions and Lucide React icons.
  * 6.4 Executive PDF energy audit summary dispatches for household decision-makers.

### 3.3 Seven PostgreSQL Data Stores
* **D1 | DEVICES**: Hardware state (`device_id`, `device_key_hash`, `pairing_code`, `voltage`, `current`, `power`, `energy`, `frequency`, `pf`, `updated_at_ms`, `updated_at`).
* **D2 | DEVICE OWNERS**: 24-hour lease registry (`device_id`, `user_id`, `paired`, `pairing_code`, `paired_at`, `active_until`).
* **D3 | USER SETTINGS**: User configuration (`user_id`, `setting_key`, `setting_value`, `updated_at`) storing `baseline_watts`, `electricity_rate`, `monthly_budget_cap`.
* **D4 | USER CALIBRATIONS**: Trial samples (`user_id`, `appliance_id`, `name`, `signature_watts`, `baseline_watts`, `min_watts`, `max_watts`, `samples`, `calibrated_at`).
* **D5 | USER DEVICES**: Appliance inventory (`user_id`, `appliance_id`, `name`, `signature_watts`, `baseline_watts`, `min_watts`, `max_watts`, `monthly_cap`, `tolerance_pct`, `calibrated_at`, `updated_at`).
* **D6 | USER HISTORY**: Daily aggregated consumption (`user_id`, `date_key`, `kwh`, `mode`, `updated_at`).
* **D7 | USER SESSIONS**: Live usage sessions (`user_id`, `session_id`, `appliance_id`, `appliance_name`, `status`, `usage_kwh`, `cost`, `started_at`, `ended_at`, `updated_at`).

---

## 4. SVG Visual Engineering Specifications

When generating or editing SVG diagrams:

| Element | Recommended SVG Styling | Rule / Constraint |
|---|---|---|
| **Canvas Background** | `<rect width="100%" height="100%" fill="#ffffff" />` | Clean white background for print and screen. |
| **Title Typography** | `font-family: 'Times New Roman', serif; font-size: 22px; font-weight: bold;` | Aligned with academic manuscript standards. |
| **Subtitle Typography**| `font-family: 'Times New Roman', serif; font-size: 14px; font-style: italic; fill: #555555;` | Explains formal notation and system context. |
| **Labels on Lines** | Wrapped in `<rect class="flow-badge" fill="#ffffff" stroke="#9ca3af" rx="4" />` | **Mandatory**: Prevents data flow lines from passing through letters. |
| **Process Headers** | Partition line `<line x1="0" y1="30" x2="W" y2="30" stroke="#111827" stroke-width="1.5" />` | Must separate Process ID from Process Name. |
| **Data Store Lines** | Open-ended `<path d="M W,0 L 0,0 L 0,H L W,H" />` | Right edge must remain completely open. |
| **Arrowhead Markers**| `<marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6">` | Solid black/dark slate fill, clean aspect ratio. |
| **Orthogonal Elbows** | Use `L` segments (e.g., `M x1, y1 L x2, y1 L x2, y2`) | Avoid diagonal cuts across other elements. |

---

## 5. Verification Checklist

Before publishing any diagram:
- [ ] **Gane & Sarson check**: Are process boxes rounded rectangles with top divider? Are data stores open on the right? Are entities sharp rectangles?
- [ ] **Crow's Foot check**: Are table headers distinct? Are `PK`, `FK`, and types in dedicated columns? Are cardinalities using `||` and `o<`?
- [ ] **Zero Overlaps**: Do any text labels touch lines, borders, or other labels?
- [ ] **Zero Table Intersections**: Do any lines pass through any table body in the ERD?
- [ ] **Complete Flow Balance**: Does every input/output in Level 0 have a corresponding flow in Level 1?
- [ ] **Zero Emojis**: Are all icons and graphics strictly vector-based or standard ASCII typography?
- [ ] **Replicability**: Can an external engineer implement the firmware, database, and web UI directly from these diagrams?
