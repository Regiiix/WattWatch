# -*- coding: utf-8 -*-
"""
Generate Chapter 3 - Design of Software Systems, Products, or Process.docx
Embeds:
- Corrected ERD diagram (entity-relationship-diagram.png)
- Context Diagram (context-diagram-0-0.png)
- DFD Level 0 (dfd-level-0.png)
- All 6 Level 1 Exploded DFDs (dfd-level-1-process-1 to 6)
Full data dictionaries and architectural specifications.
"""

import os
import docx
from docx.shared import Inches, Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH

ch3_dir = r"d:\Codes\Capstone\Smart Electricity\doc\chapter III"
diagrams_dir = r"d:\Codes\Capstone\Smart Electricity\doc\diagrams"

doc = docx.Document()
sec = doc.sections[0]
sec.top_margin = Inches(1.0)
sec.bottom_margin = Inches(1.0)
sec.left_margin = Inches(1.0)
sec.right_margin = Inches(1.0)
sec.page_width = Inches(8.5)
sec.page_height = Inches(11.0)

def add_title(doc, ch, tit):
    p1 = doc.add_paragraph()
    p1.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p1.paragraph_format.space_before = Pt(0)
    p1.paragraph_format.space_after = Pt(6)
    p1.paragraph_format.line_spacing = 1.0
    r1 = p1.add_run(ch)
    r1.font.name = "Times New Roman"
    r1.font.size = Pt(14)
    r1.font.bold = True

    p2 = doc.add_paragraph()
    p2.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p2.paragraph_format.space_before = Pt(0)
    p2.paragraph_format.space_after = Pt(24)
    p2.paragraph_format.line_spacing = 1.0
    r2 = p2.add_run(tit)
    r2.font.name = "Times New Roman"
    r2.font.size = Pt(14)
    r2.font.bold = True

def add_h2(doc, text):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    p.paragraph_format.space_before = Pt(14)
    p.paragraph_format.space_after = Pt(6)
    p.paragraph_format.line_spacing = 1.0
    r = p.add_run(text)
    r.font.name = "Times New Roman"
    r.font.size = Pt(12)
    r.font.bold = True
    return p

def add_h3(doc, text):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    p.paragraph_format.space_before = Pt(10)
    p.paragraph_format.space_after = Pt(4)
    p.paragraph_format.line_spacing = 1.0
    r = p.add_run(text)
    r.font.name = "Times New Roman"
    r.font.size = Pt(12)
    r.font.bold = True
    r.font.italic = True
    return p

def add_body(doc, text):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(0)
    p.paragraph_format.line_spacing = 2.0
    p.paragraph_format.first_line_indent = Inches(0.5)
    r = p.add_run(text)
    r.font.name = "Times New Roman"
    r.font.size = Pt(12)
    return p

def add_bullet(doc, lead_bold, text):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(0)
    p.paragraph_format.line_spacing = 2.0
    p.paragraph_format.left_indent = Inches(0.5)
    p.paragraph_format.first_line_indent = Inches(-0.25)
    
    r_bullet = p.add_run("• ")
    r_bullet.font.name = "Times New Roman"
    r_bullet.font.size = Pt(12)
    r_bullet.font.bold = True
    
    if lead_bold:
        r_lead = p.add_run(lead_bold + " ")
        r_lead.font.name = "Times New Roman"
        r_lead.font.size = Pt(12)
        r_lead.font.bold = True
        
    r_text = p.add_run(text)
    r_text.font.name = "Times New Roman"
    r_text.font.size = Pt(12)
    return p

def add_img(doc, img_name, cap, w=6.2):
    path = os.path.join(diagrams_dir, img_name)
    if os.path.exists(path):
        p_img = doc.add_paragraph()
        p_img.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p_img.paragraph_format.space_before = Pt(12)
        p_img.paragraph_format.space_after = Pt(6)
        p_img.paragraph_format.line_spacing = 1.0
        r_img = p_img.add_run()
        r_img.add_picture(path, width=Inches(w))

        p_cap = doc.add_paragraph()
        p_cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p_cap.paragraph_format.space_before = Pt(0)
        p_cap.paragraph_format.space_after = Pt(18)
        p_cap.paragraph_format.line_spacing = 1.0
        r_cap = p_cap.add_run(cap)
        r_cap.font.name = "Times New Roman"
        r_cap.font.size = Pt(11)
        r_cap.font.italic = True
    else:
        print(f"Warning: Image not found: {path}")

add_title(doc, "Chapter III", "Design of Software Systems, Products, or Process")

add_body(doc, "This section presents the comprehensive architectural designs of WattWatch, detailing the structural models that govern both database schemas and information flow pipelines. The architecture is formally documented through the production Entity Relationship Diagram (ERD) in Crow's Foot notation, the Gane and Sarson Context Diagram (Process 0.0), the high-level Data Flow Diagram (DFD) Level 0, and all six decomposed Level 1 exploded process diagrams.")

add_h2(doc, "1. Entity Relationship Diagram (ERD)")
add_body(doc, "The Entity Relationship Diagram (ERD) models the production relational schema deployed on Supabase PostgreSQL 15+. It captures the exact multi-tenant data structures, primary and foreign key constraints, and entity relationships that guarantee data isolation and integrity. The diagram adheres strictly to planar Manhattan routing with expanded connector lengths, ensuring that no relationship lines intersect table bodies or obscure text attributes.")

add_img(doc, "entity-relationship-diagram.png", "Figure 3.6. Entity Relationship Diagram (ERD) - Live Supabase PostgreSQL Multi-Tenant Schema", w=6.5)

add_h3(doc, "Data Dictionary of Database Entities")
add_bullet(doc, "USERS (auth.users):", "Internal Supabase Auth table containing user UUID (`id`, PK), verified email (`email`, UQ), encrypted password hash, and account creation timestamp (`created_at`).")
add_bullet(doc, "user_settings:", "Personalized system settings keyed by composite PK (`user_id`, `setting_key`), storing JSONB preference payloads (`setting_value`) such as utility tariff rate (PHP/kWh) and monthly budget caps.")
add_bullet(doc, "user_history:", "Aggregated daily energy rollups keyed by composite PK (`user_id`, `date_key`), recording cumulative kilowatt-hours (`kwh`), operational mode, and timestamp (`updated_at`).")
add_bullet(doc, "device_owners:", "Manages hardware ownership leases keyed by composite PK (`device_id`, `user_id`), storing paired status (`paired`), legacy pairing indicator (`pairing_code`), and the 24-hour lease expiration timestamp (`active_until`).")
add_bullet(doc, "devices:", "Physical hardware registry keyed by PK (`device_id`), storing the device key hash (`device_key_hash`), live metrology metrics (voltage, current, power, energy, frequency, pf), and millisecond epoch timestamp (`updated_at_ms`).")
add_bullet(doc, "user_devices:", "User's calibrated appliance catalog keyed by composite PK (`user_id`, `appliance_id`), storing signature wattage (`signature_watts`), idle baseline draw (`baseline_watts`), operational bounds (`min_watts`, `max_watts`), monthly budget cap (`monthly_cap`), and tolerance envelope (`tolerance_pct`).")
add_bullet(doc, "user_calibrations:", "Raw time-series audit trail of calibration trial runs keyed by composite PK (`user_id`, `appliance_id`), storing baseline wattage, min/max bounds, and an array of raw power samples in JSONB format (`samples`).")
add_bullet(doc, "user_sessions:", "Appliance runtime tracking keyed by composite PK (`user_id`, `session_id`), recording appliance identity, session status (`status`), accumulated energy (`usage_kwh`), accrued cost (`cost`), and start/end timestamps.")

add_h2(doc, "2. Context Diagram (Process 0.0)")
add_body(doc, "The Context Diagram defines the external boundary of WattWatch, illustrating the interaction between the central system (Process 0.0) and external operational entities using Gane and Sarson notation.")

add_img(doc, "context-diagram-0-0.png", "Figure 3.7. Context Diagram (Process 0.0) - Boundary Interfaces and External Data Streams", w=6.2)

add_body(doc, "As shown in Figure 3.7, Process 0.0 interfaces with three primary external entities:")
add_bullet(doc, "Monitored Electrical Appliance:", "Delivers 230V 60Hz single-phase AC current waveforms through the split-core CT sensor and 18 AWG sensing taps spliced with WAGO 221 lever nuts.")
add_bullet(doc, "Household User / Consumer:", "Interacts with the system by viewing real-time metrics on the local I2C LCD 1602 display board, configuring captive portal Wi-Fi, initiating 1-Click pairing, and managing budgets on the web dashboard.")
add_bullet(doc, "Supabase Cloud Infrastructure:", "Receives authenticated JSON telemetry packets over HTTPS via stored procedure `ingest_device_telemetry`, enforces Row-Level Security, and streams sub-second Realtime WebSocket feeds.")

add_h2(doc, "3. Data Flow Diagram (DFD) Level 0")
add_body(doc, "The Data Flow Diagram (DFD) Level 0 decomposes the central system into six core functional processes, mapping the movement of information between processes, external entities, and database data stores in Gane and Sarson notation.")

add_img(doc, "dfd-level-0.png", "Figure 3.8. Data Flow Diagram (DFD) Level 0 - Core Functional Subsystems and Telemetry Pipeline", w=6.5)

add_body(doc, "The six decomposed processes are structured as follows:")
add_bullet(doc, "Process 1.0 (Edge Metrology Sensing & Ingestion):", "Polls PZEM-004T registers over UART2, updates the local I2C LCD 1602 display board, and dispatches authenticated telemetry to store D1 (devices).")
add_bullet(doc, "Process 2.0 (Hardware Pairing & Lease Control):", "Evaluates physical presence within a 25-second telemetry window and binds a renewable 24-hour lease in store D2 (device_owners).")
add_bullet(doc, "Process 3.0 (Appliance Calibration & Baseline Subtraction):", "Captures the 10-second idle baseline (~0.8W), supports Single Power and Multi-Setting (Variable) calibration options, and commits net profiles to store D3 (user_devices).")
add_bullet(doc, "Process 4.0 (Energy Consumption & Cost Computation):", "Integrates net kilowatt-hours, applies local utility tariffs (PHP/kWh), projects 30-day costs, and writes daily history records to store D4 (user_history).")
add_bullet(doc, "Process 5.0 (Autonomous Alerting & Safety Monitoring):", "Monitors load thresholds, driving the local acoustic buzzer and web emergency alert at 800W (Caution) and 1000W (Critical Overload).")
add_bullet(doc, "Process 6.0 (Real-Time Web Dashboard & Reporting):", "Subscribes to Supabase Realtime WebSockets, renders live SVG gauges, tracks active appliances, and compiles downloadable CSV/PDF reports.")

add_h2(doc, "4. Level 1 Exploded Process Diagrams")
add_body(doc, "To provide complete architectural depth, each of the six primary processes from DFD Level 0 is exploded into detailed sub-process diagrams:")

add_h3(doc, "Process 1.0 Exploded: Edge Metrology Ingestion")
add_img(doc, "dfd-level-1-process-1-ingest.png", "Figure 3.9. DFD Level 1: Process 1.0 - Edge Metrology Sensing & Telemetry Ingestion", w=6.0)
add_body(doc, "Process 1.0 decomposes into Process 1.1 (True-RMS Analog Sampling via PZEM-004T optical AFE), Process 1.2 (UART Polling & I2C LCD 1602 Real-Time Display Refresh), and Process 1.3 (HTTPS Telemetry Dispatch via `ingest_device_telemetry` RPC).")

add_h3(doc, "Process 2.0 Exploded: Hardware Pairing & Lease Control")
add_img(doc, "dfd-level-1-process-2-pairing.png", "Figure 3.10. DFD Level 1: Process 2.0 - Hardware Pairing & 24-Hour Lease Control", w=6.0)
add_body(doc, "Process 2.0 decomposes into Process 2.1 (Probe Freshness Window within 25 seconds), Process 2.2 (1-Click Lease Binding with `active_until` timestamp), and Process 2.3 (Lease Heartbeat Maintenance & Unpair Revocation via `public.unpair_device()`).")

add_h3(doc, "Process 3.0 Exploded: Appliance Calibration & Baseline Subtraction")
add_img(doc, "dfd-level-1-process-3-calibration.png", "Figure 3.11. DFD Level 1: Process 3.0 - Appliance Calibration & Baseline Subtraction", w=6.0)
add_body(doc, "Process 3.0 decomposes into Process 3.1 (10-Second Quiescent Baseline Sampling, $P_{\\text{baseline}} \\approx 0.8\\text{W}$), Process 3.2 (Active Load Sampling supporting Single Power Option and Multi-Setting Variable Option), and Process 3.3 (Noise-Floor Subtraction and Profile Commit to `user_devices`).")

add_h3(doc, "Process 4.0 Exploded: Energy & Utility Cost Computation")
add_img(doc, "dfd-level-1-process-4-energy-costs.png", "Figure 3.12. DFD Level 1: Process 4.0 - Energy Consumption & Utility Cost Computation", w=6.0)
add_body(doc, "Process 4.0 decomposes into Process 4.1 (Net Energy Delta Integration $\\Delta E = E_{\\text{pzem}} - E_{\\text{init}}$), Process 4.2 (Utility Tariff Calculation $\\text{PHP/hr} = P_{\\text{net}} \\times \\text{Tariff} / 1000$), and Process 4.3 (30-Day Cost Projection and Daily History Logging).")

add_h3(doc, "Process 5.0 Exploded: Autonomous Alerting & Thresholds")
add_img(doc, "dfd-level-1-process-5-alerts-combos.png", "Figure 3.13. DFD Level 1: Process 5.0 - Autonomous Alerting & Safety Threshold Monitor", w=6.0)
add_body(doc, "Process 5.0 decomposes into Process 5.1 (Power Threshold Comparison against 800W Caution and 1000W Critical Overload), Process 5.2 (Local Acoustic Buzzer Modulation via ESP32 GPIO), and Process 5.3 (Web Dashboard Realtime Emergency Alert Dispatch).")

add_h3(doc, "Process 6.0 Exploded: Web Dashboard & Analytics Reporting")
add_img(doc, "dfd-level-1-process-6-dashboard.png", "Figure 3.14. DFD Level 1: Process 6.0 - Real-Time Web Dashboard & Analytics Reporting", w=6.0)
add_body(doc, "Process 6.0 decomposes into Process 6.1 (Supabase WebSocket Realtime Channel Subscription), Process 6.2 (Appliance State Detection via Profile Envelope Matching), and Process 6.3 (Analytics Visualization & CSV/PDF Report Compilation).")

out_path = os.path.join(ch3_dir, "Design of Software Systems, Products, or Process.docx")
doc.save(out_path)
print("Saved Design of Software Systems, Products, or Process.docx")
