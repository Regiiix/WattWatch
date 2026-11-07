# -*- coding: utf-8 -*-
"""
Generate Chapter 3 - Requirements Documentations.docx
Modeled strictly on the approved senior thesis (CAPSTONE-GRAND_FINALE.pdf pages 58-66).
In-Scope, Out-of-Scope, and Storyboarding (Scenarios 1 to 6).
"""

import os
import docx
from docx.shared import Inches, Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH

ch3_dir = r"d:\Codes\Capstone\Smart Electricity\doc\chapter III"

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

add_title(doc, "Chapter III", "Requirements Documentations")

add_body(doc, "This section presents the detailed functional and technical requirements of the proposed WattWatch Smart Electricity Monitoring System. It delineates the specific capabilities that the system is engineered to perform, along with the explicit boundaries of what it does not cover. By rigorously establishing the in-scope and out-of-scope parameters, this document clarifies system boundaries for developers, evaluators, and stakeholders. Furthermore, it incorporates a comprehensive storyboard outlining the operational lifecycle across six practical real-world scenarios.")

add_h2(doc, "In-Scope and Out-of-Scope Features")
add_body(doc, "This section defines the precise operational envelope of WattWatch, ensuring alignment between design specifications and implementation.")

add_h3(doc, "In-Scope Features")
add_bullet(doc, "AC Metrology & Sensing Module:", "Measures true-RMS AC voltage (80–260V), true-RMS AC current (0–100A), active real power (0–23 kW), cumulative energy (0–9999 kWh), AC grid frequency (45–65 Hz), and power factor (0.00–1.00) using the Peacefair PZEM-004T v3.0 module. High-voltage mains line and neutral wires are securely tapped using WAGO 221-413 3-conductor lever nuts and 18 AWG copper wires, housed within an IP65 waterproof enclosure.")
add_bullet(doc, "Autonomous Edge Safety & Display Module:", "Utilizes an ESP32 microcontroller running dual-core FreeRTOS tasks to poll metrology data every second and refresh an I2C LCD 1602 display board (16x2 characters). Implements autonomous threshold monitoring that triggers pulsed acoustic buzzer alarms at 800W (Caution) and 1000W (Critical Overload) without requiring Internet access.")
add_bullet(doc, "1-Click Direct Cloud Pairing Module:", "Maintains a 25-second telemetry presence gate in the cloud database. Allows the user to pair their user account with the physical hardware with one click in the web app, establishing a renewable 24-hour exclusive lease in `device_owners`.")
add_bullet(doc, "Appliance Calibration & Baseline Subtraction Module:", "Implements an automated 10-second quiescent zero-load baseline test (~0.8W) and supports two operational modes: Single Power Appliance calibration (calculating net signature wattage) and Multi-Setting (Variable) Appliance calibration (capturing the operational min/max wattage envelope). Subtracts baseline draw to ensure pure appliance-level metrology.")
add_bullet(doc, "Real-Time Web Dashboard & Analytics Module:", "Next.js 15 web application subscribing to Supabase Realtime WebSockets to provide sub-second animated power gauges, active appliance detection cards, 30-day bill projections based on Philippine peso utility tariffs (PHP/kWh), and downloadable CSV and PDF audit reports.")

add_h3(doc, "Out-of-Scope Features")
add_bullet(doc, "Physical High-Voltage Disconnect Relay:", "WattWatch deliberately excludes electromechanical disconnect relays. Frequent mechanical switching of high-power continuous inductive loads (e.g., air conditioners, refrigerators, induction cookers) causes severe contact arcing, contact welding, and significant fire hazards. The system functions strictly as a non-invasive metrological and alerting platform.")
add_bullet(doc, "Three-Phase Industrial Power Monitoring:", "The system is restricted to residential single-phase 230V 60Hz alternating-current systems; commercial/industrial 480V 3-phase systems are outside the scope.")
add_bullet(doc, "Invasive Structural In-Wall Rewiring:", "WattWatch does not require penetrating household walls or altering main distribution panels. It connects non-invasively between the wall outlet and the monitored appliance.")
add_bullet(doc, "Cloud Machine Learning GPU Models:", "To prevent high recurring cloud computing expenses, the system uses edge deterministic baseline subtraction and signature matching rather than resource-heavy cloud deep neural networks.")

add_h2(doc, "Storyboarding (Operational Scenarios)")
add_body(doc, "The storyboard provides a step-by-step walkthrough of how WattWatch operates across practical, real-world household scenarios, from initial setup to long-term energy auditing:")

add_h3(doc, "Scenario 1: Hardware Installation and Mains Connection")
add_body(doc, "The homeowner installs the WattWatch unit by plugging the pass-through smart meter into a standard 230V residential wall outlet. Inside the IP65 waterproof ABS enclosure, the line and neutral conductors are securely branched using WAGO 221-413 3-conductor lever nuts and 18 AWG copper wire. The split-core current transformer is clamped around the live line conductor feeding the appliance receptacle. The isolated 5V 2A power converter powers the ESP32 and PZEM-004T safely, and the I2C LCD 1602 display powers on, initializing the system without requiring invasive rewiring.")

add_h3(doc, "Scenario 2: Wi-Fi Provisioning and 1-Click Cloud Pairing")
add_body(doc, "Upon first boot, the ESP32 activates an asynchronous Wi-Fi captive portal (`192.168.4.1`). The user connects their smartphone, selects their 2.4 GHz home Wi-Fi network, and enters the password. Once connected, the ESP32 receives an IP address and begins streaming authenticated telemetry to Supabase. The LCD 1602 display board shows: 'WattWatch Ready / Needs Pairing / Connect in Web App'. The user opens the web dashboard, sees the detected device within the active 25-second freshness window, and clicks 'Pair'. The cloud database immediately records an active 24-hour lease in `device_owners`, transitioning the device to paired mode.")

add_h3(doc, "Scenario 3: Local Edge Metrology and Offline Operation")
add_body(doc, "When an appliance is plugged into the receptacle and turned on, the PZEM-004T measures true-RMS AC voltage, current, and active wattage with optical isolation. The ESP32 reads these metrics over UART2 (9600 baud) and updates the local 16x2 I2C LCD 1602 display board every second. Even if the home Wi-Fi network experiences an outage, the LCD 1602 display continues to present accurate numerical power readings, guaranteeing uninterrupted physical visibility at all times.")

add_h3(doc, "Scenario 4: Appliance Calibration with Baseline Subtraction")
add_body(doc, "To characterize a specific appliance, the user opens the web app's Calibration tab. The system instructs the user to ensure the appliance is turned off, executing an automated 10-second quiescent baseline test to measure the monitor's own idle draw ($P_{\\text{baseline}} \\approx 0.8\\text{W}$). Next, the user selects either 'Single Power Appliance' (for constant loads like a kettle or iron) or 'Multi-Setting (Variable) Appliance' (for multi-speed fans or inverter units). The user turns on the appliance; the system samples the active wattage window, subtracts the baseline noise floor ($P_{\\text{net}} = \\max(0, P_{\\text{raw}} - P_{\\text{baseline}})$), and commits the calibrated profile envelope to the cloud database.")

add_h3(doc, "Scenario 5: Real-Time Web Monitoring and Autonomous Safety Alerting")
add_body(doc, "During daily operation, the web dashboard streams live telemetry via Supabase Realtime WebSockets, animating an SVG power gauge and matching active power against calibrated appliance profiles. If the active load exceeds 800W, a yellow Caution badge appears on the dashboard and the local buzzer emits an intermittent warning chirp. If the load exceeds 1000W, a red Critical Overload banner flashes and the local buzzer sounds a continuous acoustic alarm, prompting the user to safely turn off excess loads.")

add_h3(doc, "Scenario 6: Historical Consumption Tracking and Audit Report Export")
add_body(doc, "Over the course of the month, WattWatch continuously integrates kilowatt-hour consumption and logs daily history records to the `user_history` database table. In the web dashboard, the user views interactive daily consumption bar charts, reviews per-appliance runtime sessions, and tracks progress against their monthly peso budget (e.g., PHP 2,500.00). At the end of the billing cycle, the user clicks 'Export' to generate a downloadable CSV spreadsheet and a professionally formatted PDF summary report for family budgeting or rental accounting.")

out_path = os.path.join(ch3_dir, "Requirements Documentations.docx")
doc.save(out_path)
print("Saved Requirements Documentations.docx")
