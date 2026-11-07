# -*- coding: utf-8 -*-
"""
Generate Chapter 3 - Description of the Prototype.docx
Modeled strictly on the approved senior thesis (CAPSTONE-GRAND_FINALE.pdf pages 74-84).
Hardware components, wiring setup tables, and software architecture.
"""

import os
import docx
from docx.shared import Inches, Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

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

def format_cell(cell, text, bold=False, align=WD_ALIGN_PARAGRAPH.LEFT):
    cell.paragraphs[0].alignment = align
    cell.paragraphs[0].paragraph_format.space_before = Pt(2)
    cell.paragraphs[0].paragraph_format.space_after = Pt(2)
    cell.paragraphs[0].paragraph_format.line_spacing = 1.0
    r = cell.paragraphs[0].add_run(text)
    r.font.name = "Times New Roman"
    r.font.size = Pt(10.5)
    r.font.bold = bold

add_title(doc, "Chapter III", "Description of the Prototype")

add_body(doc, "The WattWatch prototype is a complete, fully integrated hardware and software engineering solution designed to deliver appliance-level electrical metrology, autonomous threshold safety protection, and real-time cloud analytics for residential electricity consumers. The system combines dedicated true-RMS sensing instrumentation, embedded edge computing, secure wireless telemetry, and responsive web visualization. Developed through an incremental development lifecycle, the prototype transitions early conceptual breadboards into a robust, electrically safe physical product. This section provides an exhaustive technical description of all hardware components, electrical wiring setups, and software layers.")

add_h2(doc, "3.5.1 Hardware Components")
add_body(doc, "The physical hardware of WattWatch is comprised of high-reliability components engineered for 230V 60Hz alternating-current residential operation:")

add_bullet(doc, "ESP32 NodeMCU-32S Microcontroller:", "Serves as the central embedded edge processing unit. Powered by a 32-bit Xtensa dual-core LX6 processor running at 240 MHz, it contains 520 KB of internal SRAM and 4 MB of SPI Flash memory. It manages FreeRTOS non-blocking task scheduling, handles UART communications with the metrology sensor, drives the local character display, executes autonomous safety threshold comparisons, and transmits encrypted telemetry over 2.4 GHz 802.11 b/g/n Wi-Fi.")

add_bullet(doc, "Peacefair PZEM-004T v3.0 AC Metrology Sensor:", "Acts as the primary electrical measurement front-end. It incorporates an integrated true-RMS analog front-end (AFE) processor capable of measuring AC voltage (80–260V AC), AC current (0–100A), active real power (0–23 kW), cumulative energy (0–9999 kWh), AC grid frequency (45–65 Hz), and power factor (0.00–1.00). The module features high-voltage optical isolation, protecting low-voltage microcontroller logic from high-voltage AC transients.")

add_bullet(doc, "100A Split-Core Current Transformer (CT):", "Provides non-invasive current sensing. The hinged ferrite split-core clamps around the live line conductor feeding the appliance socket, transforming alternating magnetic flux into proportional low-voltage secondary current signals without requiring physical wire cutting.")

add_bullet(doc, "WAGO 221-413 3-Conductor Compact Lever Splicing Nuts:", "Provides secure, vibration-proof, and tool-free mains power splicing. Operating up to 450V and 32A, genuine WAGO lever nuts eliminate loose screw terminal hazards, prevent accidental electrical short circuits, and minimize contact resistance hotspots under continuous high-current appliance operation.")

add_bullet(doc, "18 AWG Copper Insulated Mains Wiring:", "High-current AC mains branching and voltage sensing connections are executed using 18 AWG stranded copper wire rated for 300V/600V with high-temperature PVC insulation. Strictly adhering to electrical safety standards, Red insulated wire is used for Line/Live conductors, and Black insulated wire is used for Neutral conductors.")

add_bullet(doc, "I2C IIC LCD 1602 Display Board (16x2 Characters):", "Provides local physical visualization. Featuring an HD44780-compatible 16-column by 2-row character LCD backed by a PCF8574 I2C backpack interface board, it operates at default address 0x27 over a two-wire I2C bus (SDA: GPIO21, SCL: GPIO22). The LCD displays live V, A, W metrics, network IP address, and status feedback, functioning reliably even during cloud or Internet outages.")

add_bullet(doc, "5V Passive Piezoelectric Buzzer:", "Functions as the local acoustic alerting actuator, connected directly to an ESP32 GPIO pin. It emits distinctive pulsed frequency tone patterns at 800W (Caution) and continuous high-urgency alarms at 1000W (Critical Overload).")

add_bullet(doc, "Isolated 5V 2A AC-DC Power Converter Module:", "Steps down 230V AC mains to regulated 5V DC, supplying clean, ripple-free power to the ESP32 VIN pin, PZEM-004T logic rails, and LCD backlight.")

add_bullet(doc, "IP65 Waterproof ABS Plastic Enclosure:", "Encapsulates all electrical and electronic components, replacing temporary cardboard casings. Constructed from impact-resistant, flame-retardant ABS plastic with rubber sealing gaskets, it protects internal electronics from dust, moisture, and accidental physical contact.")

add_h2(doc, "3.5.2 Hardware Setup and Electrical Wiring")
add_body(doc, "The physical wiring configuration of WattWatch is partitioned into two distinct domains: the high-voltage 230V AC mains power distribution domain and the low-voltage 3.3V/5V DC logic domain. Complete electrical connections and pinout assignments are summarized in Table 3.1 below:")

# Add Table 3.1
p_tab = doc.add_paragraph()
p_tab.alignment = WD_ALIGN_PARAGRAPH.CENTER
p_tab.paragraph_format.space_before = Pt(8)
p_tab.paragraph_format.space_after = Pt(4)
p_tab.paragraph_format.line_spacing = 1.0
r_tab = p_tab.add_run("Table 3.1. Hardware Pinout Configuration & Electrical Wiring Specifications")
r_tab.font.name = "Times New Roman"
r_tab.font.size = Pt(11)
r_tab.font.bold = True

table = doc.add_table(rows=1, cols=4)
table.style = 'Table Grid'
hdr_cells = table.rows[0].cells
format_cell(hdr_cells[0], "Source Component", bold=True)
format_cell(hdr_cells[1], "Pin / Terminal", bold=True)
format_cell(hdr_cells[2], "Target Component & Pin", bold=True)
format_cell(hdr_cells[3], "Wire / Signal Specification", bold=True)

wiring_data = [
    ("AC Mains Inlet", "Live (Line)", "WAGO 221-413 Lever Nut #1", "230V AC 60Hz Mains Input"),
    ("WAGO 221-413 #1", "Branch 2", "PZEM-004T Voltage Screw (L)", "18 AWG Red Insulated Wire"),
    ("WAGO 221-413 #1", "Branch 3", "5V 2A AC-DC Converter (L)", "18 AWG Red Insulated Wire"),
    ("AC Mains Inlet", "Neutral (N)", "WAGO 221-413 Lever Nut #2", "230V AC Neutral Line"),
    ("WAGO 221-413 #2", "Branch 2", "PZEM-004T Voltage Screw (N)", "18 AWG Black Insulated Wire"),
    ("WAGO 221-413 #2", "Branch 3", "5V 2A AC-DC Converter (N)", "18 AWG Black Insulated Wire"),
    ("Current Transformer", "CT Secondary Terminals", "PZEM-004T CT Input Terminals", "Split-Core Twisted Pair Cable"),
    ("5V 2A Power Converter", "5V DC Output (+)", "ESP32 VIN & PZEM-004T 5V VCC", "Regulated 5V DC Supply Rail"),
    ("5V 2A Power Converter", "GND (-)", "ESP32 GND & PZEM-004T GND", "Common Ground Plane"),
    ("PZEM-004T v3.0", "TX Pin (Opto-Isolated)", "ESP32 GPIO16 (RX2)", "UART2 Serial RX @ 9600 Baud"),
    ("PZEM-004T v3.0", "RX Pin (Opto-Isolated)", "ESP32 GPIO17 (TX2)", "UART2 Serial TX @ 9600 Baud"),
    ("LCD 1602 (PCF8574)", "SDA Pin", "ESP32 GPIO21 (SDA)", "I2C Serial Data Bus (3.3V/5V)"),
    ("LCD 1602 (PCF8574)", "SCL Pin", "ESP32 GPIO22 (SCL)", "I2C Serial Clock Bus (3.3V/5V)"),
    ("Passive Buzzer", "Signal (+) Pin", "ESP32 GPIO18", "PWM / Tone Alert Control Signal"),
    ("Tactile Push Button", "Terminal 1", "ESP32 GPIO0 (Pull-up)", "Zero-Load Baseline Trigger")
]

for row_data in wiring_data:
    row_cells = table.add_row().cells
    for c_idx, val in enumerate(row_data):
        format_cell(row_cells[c_idx], val)

add_body(doc, "As detailed in Table 3.1, the electrical configuration ensures complete optical isolation between high-voltage AC mains and low-voltage digital processing. The use of WAGO lever nuts and 18 AWG wiring ensures compliance with residential electrical fire safety codes, preventing high-resistance joints.")

add_h2(doc, "3.5.3 Software Components")
add_body(doc, "The software architecture of WattWatch is partitioned across two main tiers:")
add_h3(doc, "1. Embedded Edge Firmware")
add_body(doc, "Developed in C++ using the Arduino-ESP32 framework, the firmware runs on FreeRTOS dual-core tasking. Core 0 executes the deterministic metrology sampling task, reading Modbus-RTU registers over UART2 every 1000 milliseconds, updating the I2C LCD 1602 display board, and executing autonomous threshold comparisons. Core 1 manages networking stacks, handling the initial captive portal (`WiFiManager`), periodic HTTPS RPC telemetry dispatch, and Wi-Fi reconnection fallbacks. An integrated hardware watchdog timer resets the processor automatically in the event of an unrecoverable exception.")

add_h3(doc, "2. Cloud Infrastructure & Web Application")
add_body(doc, "The cloud tier runs on Supabase PostgreSQL 15+, utilizing Row-Level Security policies to maintain strict multi-tenant boundary isolation. Device telemetry is ingested via stored procedure `ingest_device_telemetry`, which verifies device key hashes before updating the `devices` table.")
add_body(doc, "The user frontend is built with Next.js 15 App Router, React 19, TypeScript, and Tailwind CSS. It communicates over HTTPS for administrative functions and opens persistent WebSocket connections via Supabase Realtime to stream live telemetry into animated SVG power gauges. The web app implements Single Power Appliance calibration and Multi-Setting (Variable) Appliance calibration, provides 30-day utility bill projections based on Philippine peso rates, and enables one-click CSV and PDF report generation.")

out_path = os.path.join(ch3_dir, "Description of the Prototype.docx")
doc.save(out_path)
print("Saved Description of the Prototype.docx")
