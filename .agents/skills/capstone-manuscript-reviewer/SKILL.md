---
name: capstone-manuscript-reviewer
description: >-
  Editorial and academic guidelines for drafting, revising, and defending the WattWatch capstone manuscript.
  Use when editing docs/capstone/chapter-*.md, updating test reports, or preparing panel defense answers.
---

# Capstone Manuscript & Defense Editorial Guidelines

This skill enforces academic rigor, institutional formatting standards, boundary definitions, and terminology consistency across all WattWatch capstone documentation and panel defense preparations.

## Institutional Reference & Authority
Documentation in this project follows the approved Capstone Manuscript of Saint Joseph College, College of Computer Studies (Bachelor of Science in Information Technology - BSIT).
- **Approved Reference Document**: [`docs/capstone/reference-approved-senior-manuscript.pdf`](../../docs/capstone/reference-approved-senior-manuscript.pdf)
- **Institutional Specification Guide**: [`docs/capstone/approved-manuscript-template-spec.md`](../../docs/capstone/approved-manuscript-template-spec.md)

---

## Core System Positioning

WattWatch is an **IoT-based appliance energy-monitoring and awareness system**, designed to measure individual appliance circuits and present transparent cost projections.

> [!CAUTION]
> Never claim that WattWatch replaces or replicates the household's official utility bill. Always maintain clear boundaries between appliance-level monitored circuits and whole-house utility metering.

---

## Standardized Terminology

| Term | Context & Meaning | Incorrect Usage to Avoid |
|---|---|---|
| **Observed / Measured** | Physical values (V, A, W, kWh) directly read from the PZEM-004T sensor during a live session or calibration run. | Do not use "measured" for extrapolated monthly sums. |
| **Projected / Estimated** | Monthly energy (kWh) and costs (₱) calculated using measured wattage $\times$ user-stated daily hours $\times$ electricity rate. | Do not describe projections as "exact utility bills" or "guaranteed costs". |
| **Official Utility Bill** | The actual bill provided by the electric distribution utility (e.g., Meralco, electric cooperative). | WattWatch does not claim to compute or predict official bills. |
| **ESP32 Baseline** | Idle energy consumed by the ESP32, power supply, and display, subtracted from appliance calibration readings ($P_{\text{corrected}} = \max(0, P_{\text{raw}} - P_{\text{baseline}})$). | Do not report raw uncorrected plug wattage as true appliance load. |

---

## Approved Institutional Chapter & Sub-Section Architecture

All chapters and future manuscript volumes must adhere strictly to the following approved structure:

### Preliminary Pages
- Title Page
- Approval Sheet (BSIT Oral Examination Committee)
- Table of Contents
- List of Figures
- List of Tables
- List of Notations (Key technical symbols, flags, acronyms)
- Executive Summary

### Chapter I: Introduction
- **Introduction**: Background, contextual problem of energy opacity, residential tariff challenges.
- **Purpose and Description**: System overview and numbered **Key Capabilities of the System**.
- **Objectives of the Study**:
  - *General Objective*: Primary research/development goal.
  - *Specific Objectives*:
    1. Design and develop the IoT monitoring system (bulleted core functions).
    2. Evaluate compliance against **ISO 9126 software quality standards** (Functionality, Reliability, Usability, Efficiency, Maintainability, Portability).
    3. Prepare an **Implementation Plan** for field deployment and maintenance.
- **Scope and Limitations**: Explicit bulleted *Scope* items and bulleted *Limitations* (single-circuit, user assumptions, no revenue billing).
- **Theoretical Framework**: Academic theories grounding the research (IoT Paradigm, Electric Power & True-RMS Measurement Theory, Information Systems Theory / Decision Support Systems, Control Systems Theory, Technology Acceptance Model).
- **Conceptual Framework**: Classical **Input - Process - Output (IPO)** model with downward flow arrows and explicit theoretical anchors (*"Supported by: ..."*).

### Chapter II: Review of Related Literature
- **Technical Background**:
  - *Technicality of the Project*
  - *Drawbacks of Current Methods / Status Quo*
  - *Details of Technology to be Used* (Hardware Components, Software Components)
  - *How the Project Will Work* (Stakeholder workflows)
  - *Benefits of the System*
- **Related Literatures**: Thematic literature reviews.
- **Presentation of Systems and their Components**: Comparative synthesis of 5+ prior studies/patents analyzing sensor types, controllers, telemetry, and limitations.

### Chapter III: Design and Methodology
- **Methodology, Results, and Discussion**:
  - *3.1 Methodology*: **Incremental Development Model** (Iterative Analysis $\to$ Design $\to$ Code $\to$ Test cycles; SDLC process diagram).
  - *3.2 Results and Discussion of Increments*: Detailed breakdown for each development increment (e.g., Increment 1: Sensor & OLED Breadboard; Increment 2: Web Dashboard & Local Database; Increment 3: Realtime Ingestion & Baseline Subtraction; Increment 4: Distributed 24h Lease, NILM & Synergy Engine) with setup, schematic, results, and discussion for each.
- **Requirement Analysis**:
  - *1. The Current System Function*: Structured **Who, What, Where, When, How** analysis of current household energy monitoring practices.
  - *2. Why the Target Users Use the Current System*
- **Requirements Documentation**:
  - *In-Scope and Out-of-Scope Features*
  - *Storyboarding*: Numbered Scenarios (Scenario 1 to Scenario $N$) with narrative walkthroughs and illustrated figures.
- **Design of Software Systems, Products, or Process**:
  - *Entity Relationship Diagram (ERD)*
  - *Data Flow Diagrams (DFDs)*: Context Diagram (Figure 3.13), Level 0 DFD (Figure 3.14), and Level 1 DFDs for each individual numbered process.
- **Description of the Prototype**:
  - *3.5.1 Hardware Components*
  - *3.5.2 Hardware Setup* (Wiring descriptions, pinout mappings, safety isolation, cross-referencing Appendices B & C).
  - *3.5.3 Software Components* (ESP32 Firmware state machine, Supabase Database & RLS, Web Monitoring Dashboard, Analytics & Charting, Alerts & Notifications, System Management / Settings).
- **Results and Discussion**:
  - *3.6.1 System Functionality and Performance Results*: Quantitative trial evaluations including Number of Trials, Success Rates, Mean Response Times, Standard Deviations ($SD$), and Coefficients of Variation ($CV\%$).
  - *3.6.2 Evaluation Based on ISO 9126 Software Quality Standards*: Functionality, Reliability, Usability, Efficiency, Maintainability, and Portability.

### Concluding Sections
- **Recommendations**: Distinct *Hardware Recommendations* and *Software Recommendations*.
- **Definition of Terms**: Alphabetical glossary of technical and operational terms.
- **Appendices**:
  - *Appendix A*: Survey Questions / User Needs Assessment Instrument
  - *Appendix B*: Hardware Wiring Tables
  - *Appendix C*: Hardware Wiring Diagrams / Schematics
  - *Appendix D*: Module Configuration Scripts & Setup Commands
  - *Appendix E*: Embedded Firmware Source Code
  - *Appendix F*: Serverless Ingestion & Database RPC Scripts
  - *Appendix G*: Web System Source Codes (Key frontend components & services)
  - *Appendix H*: System Functionality and Performance Data Tables (Raw experimental logs)
  - *Appendix I*: Implementation Plan (Deployment, installation, maintenance, user training)
- **References**: APA 7th edition format.

---

## Defense Preparation Checklist

When preparing answers for panel defense (refer to [docs/defense/defense-questions.md](../../docs/defense/defense-questions.md)):
1. **Scope Boundaries**: Clearly state that WattWatch monitors **one circuit / extension wire at a time**, not every branch circuit in the home.
2. **Accuracy Claims**: Do not cite blanket accuracy claims until laboratory reference-meter trials (documented in [docs/capstone/acceptance-test-report.md](../../docs/capstone/acceptance-test-report.md)) are completed.
3. **User Input Factor**: Acknowledge that monthly cost projections depend directly on the user's reported daily hours and confirmed rate per kWh.
4. **Safety & Compliance**: Emphasize proper electrical isolation, enclosed high-voltage terminals, and qualified inspection for AC mains operation.

---

## Document Maintenance Rules

- When editing [docs/capstone/chapter-1-introduction.md](../../docs/capstone/chapter-1-introduction.md), [docs/capstone/chapter-2-review-of-related-literature.md](../../docs/capstone/chapter-2-review-of-related-literature.md), or [docs/capstone/chapter-3-design-and-methodology.md](../../docs/capstone/chapter-3-design-and-methodology.md):
  - Follow the approved Saint Joseph College BSIT chapter headings and sub-headings exactly.
  - Retain all bracketed placeholders `[...]` until final university-specific data (dates, advisors, panel members) are finalized.
  - Use the Incremental Development Model for methodology and ISO 9126 for software quality evaluation.
  - Keep theoretical frameworks (IoT architecture, Electric Power Measurement, True-RMS equations, Control Systems) aligned with system implementation.
