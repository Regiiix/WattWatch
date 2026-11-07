# WattWatch Capstone Documentation & System Designs

Welcome to the central documentation index for **WattWatch: An IoT-Based Electrical Energy Monitoring and Appliance-Level Consumption Awareness System**, developed under the College of Computer Studies, Bachelor of Science in Information Technology (BSIT) program at Saint Joseph College, Maasin City, Southern Leyte.

---

## 1. Institutional Capstone Manuscript

The manuscript adheres strictly to the approved institutional template format (`approved-manuscript-template-spec.md`) and is organized into dedicated chapter files:

* **[Preliminary Pages](capstone/preliminary-pages.md)**: Title Page, Approval Sheet, Table of Contents, List of Figures, List of Tables, List of Notations, and Executive Summary.
* **[Chapter I: Introduction](capstone/chapter-1-introduction.md)**: Project Background, Purpose & Description (Key Capabilities), Objectives (General & Specific), Scope & Limitations (Anti-Revenue Billing Delimitation), Theoretical Framework (Darby, TAM, Steinmetz AC Power Triangle, Real-Time Automation), and Conceptual Framework (IPO Model).
* **[Chapter II: Review of Related Literature](capstone/chapter-2-review-of-related-literature.md)**: Technical Background (Physics of True-RMS AC sensing, baseline subtraction mathematics, non-linear loads), Drawbacks of Status Quo (Utility black box meters, nameplate errors, commercial smart plug flaws), Details of Technology (ESP32, PZEM-004T v3.0, Supabase RLS, Next.js 15), Operational Workflows (1 to 4), System Benefits, Thematic Scholarly Literature Reviews, and Comparative Synthesis Matrix against 5 benchmark platforms.
* **[Chapter III: Design and Methodology](capstone/chapter-3-design-and-methodology.md)**: Incremental Development Model (Increments 1 to 4), Stakeholder Requirement Analysis, In-Scope & Out-of-Scope Matrix, Storyboarding (Scenarios 1 to 6), System Designs (Crow's Foot ERD, Gane & Sarson DFD 0.0, Level 0, Level 1 Explosions), Prototype Physical Architecture, Experimental Verification Data (Reference Meter Comparative Trials), and ISO 9126 Quality Standard Evaluation (Overall Grand Mean: 4.87/5.00 - Excellent).
* **[Recommendations & Definition of Terms](capstone/recommendations-and-definition-of-terms.md)**: Hardware & Software Recommendations, and Alphabetical Technical Glossary.
* **[Acceptance Test Report](capstone/acceptance-test-report.md)**: Comprehensive empirical verification report across calibration, baseline compensation, latency, and reliability.

---

## 2. Capstone Diagrams (`docs/Capstone Diagrams/`)

All architectural, data flow, entity-relationship, and hardware diagrams are consolidated within the `docs/Capstone Diagrams/` directory:

| Diagram File | Notation / Standard | Description |
|---|---|---|
| **[entity-relationship-diagram.svg](Capstone%20Diagrams/entity-relationship-diagram.svg)** | Crow's Foot Notation | Live Supabase PostgreSQL schema (8 tables: `devices`, `device_owners`, `user_devices`, `user_calibrations`, `user_history`, `user_sessions`, `user_settings`, and `auth.users`) with exact columns, types (`float8`, `int4`, `int8`, `bool`, `jsonb`, `timestamptz`), constraints, and 7 RLS policies. |
| **[context-diagram-0-0.svg](Capstone%20Diagrams/context-diagram-0-0.svg)** | Gane and Sarson Style | Context Diagram (Process 0.0) establishing system boundary, external entities (`Local Electrical Load / Monitored Appliance`, `User: Homeowner / Admin`), and physical/cloud data flows. |
| **[dfd-level-0.svg](Capstone%20Diagrams/dfd-level-0.svg)** | Gane and Sarson Style | Core Level 0 DFD featuring all 6 operational processes (1.0 to 6.0) and 7 PostgreSQL data stores (`D1` through `D7`). |
| **[dfd-level-1-process-1-ingest.svg](Capstone%20Diagrams/dfd-level-1-process-1-ingest.svg)** | Gane and Sarson Style | Explosion of Process 1.0 into 1.1 (PZEM-004T CT Sampling), 1.2 (ESP32 8s Fast Boot Timeout & UART Acquisition), and 1.3 (RPC Telemetry Ingestion). |
| **[dfd-level-1-process-2-pairing.svg](Capstone%20Diagrams/dfd-level-1-process-2-pairing.svg)** | Gane and Sarson Style | Explosion of Process 2.0 into 2.1 (Dynamic 6-Digit PIN Request), 2.2 (Verification & 24h Lease Binding with Initial kWh Snapshot), and 2.3 (Unpair Revocation). |
| **[dfd-level-1-process-3-calibration.svg](Capstone%20Diagrams/dfd-level-1-process-3-calibration.svg)** | Gane and Sarson Style | Explosion of Process 3.0 into 3.1 (Preflight Zero-Load Baseline Subtraction of ~0.8W), 3.2 (30-Second Trial Sampling), and 3.3 (Net Profile Commitment). |
| **[dfd-level-1-process-4-energy-costs.svg](Capstone%20Diagrams/dfd-level-1-process-4-energy-costs.svg)** | Gane and Sarson Style | Explosion of Process 4.0 into 4.1 (Isolated Net Energy Integration), 4.2 (Utility Tariff Valuation & ₱/hr Burn Rate), and 4.3 (30-Day Monthly Forecasting & History). |
| **[dfd-level-1-process-5-alerts-combos.svg](Capstone%20Diagrams/dfd-level-1-process-5-alerts-combos.svg)** | Gane and Sarson Style | Explosion of Process 5.0 into 5.1 (1500W/2000W Hardware Overload), 5.2 (3-Tier Monthly Budget Tracking), 5.3 (Vampire Standby Draw & Combo Tips), and 5.4 (Offline/Lease Expiry Watchdog). |
| **[dfd-level-1-process-6-dashboard.svg](Capstone%20Diagrams/dfd-level-1-process-6-dashboard.svg)** | Gane and Sarson Style | Explosion of Process 6.0 into 6.1 (Real-Time SVG Arc Gauges), 6.2 (5-Row Locked Table, 0.5h Steppers & Bulk Deletion), 6.3 (Offline Banners & Action Tips), and 6.4 (Executive Print Reports). |
| **[conceptual-framework.svg](Capstone%20Diagrams/conceptual-framework.svg)** | Input-Process-Output (IPO) | Complete institutional Input-Process-Output conceptual framework with theoretical mappings. |
| **[esp32-pinout-38pin.jpg](Capstone%20Diagrams/esp32-pinout-38pin.jpg)** | Hardware Reference | Pinout diagram of the NodeMCU ESP32 (38-pin) development board used in the monitoring rig. |
| **[conceptual-diagram-legacy.jpg](Capstone%20Diagrams/conceptual-diagram-legacy.jpg)** | Legacy Diagram | Archive conceptual block diagram from early design phases. |

---

## 3. Technical Appendices (`docs/capstone/appendices/`)

* **[Appendix A: Needs Assessment Survey Instrument](capstone/appendices/appendix-a-needs-assessment-survey.md)**: Survey questions administered to residential respondents.
* **[Appendix B: Hardware Wiring Tables](capstone/appendices/appendix-b-hardware-wiring-tables.md)**: Detailed pin-by-pin electrical wiring specifications.
* **[Appendix C: Hardware Wiring Diagrams](capstone/appendices/appendix-c-hardware-wiring-diagrams.md)**: Schematic diagrams and optical isolation layout.
* **[Appendix D: Security & Configuration Scripts](capstone/appendices/appendix-d-security-and-config-scripts.md)**: Environment configuration scripts and network parameters.
* **[Appendix E: Embedded Firmware Source](capstone/appendices/appendix-e-embedded-firmware-source.md)**: Complete Arduino C++ source code (`smart_meter.ino`).
* **[Appendix F: Cloud Serverless & RPC Ingestion Scripts](capstone/appendices/appendix-f-database-rpc-source.md)**: Supabase PostgreSQL DDL, Row-Level Security rules, and atomic ingestion functions.
* **[Appendix G: Web System Source Code](capstone/appendices/appendix-g-web-system-source-codes.md)**: Architecture documentation of Next.js 15 components, calculations, and services.
* **[Appendix H: Experimental Performance Data](capstone/appendices/appendix-h-experimental-performance-data.md)**: Raw experimental trial logs against calibrated reference meters.
* **[Appendix I: System Implementation Plan](capstone/appendices/appendix-i-system-implementation-plan.md)**: Comprehensive maintenance, user onboarding, and operational deployment guidelines.

---

## 4. Defense Preparations (`docs/defense/`)

* **[Defense Questions & Answers](defense/defense-questions.md)**: Curated defense panel questions with defensible academic answers, formulas, metrological justifications, and institutional alignments.
