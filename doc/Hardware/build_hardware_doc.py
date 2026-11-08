# -*- coding: utf-8 -*-
"""
Generate Hardware Documentation for WattWatch Smart Electricity System.
Produces:
  1. Hardware/WattWatch_Hardware_Specification_and_Wiring_Guide.docx
  2. Hardware/HARDWARE_SPECIFICATIONS_AND_WIRING.md
  3. Hardware/README.md
"""

import os
import docx
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml import parse_xml, OxmlElement
from docx.oxml.ns import nsdecls, qn

HARDWARE_DIR = os.path.dirname(os.path.abspath(__file__))
os.makedirs(HARDWARE_DIR, exist_ok=True)

def create_styled_document():
    doc = docx.Document()
    sec = doc.sections[0]
    sec.top_margin = Inches(1.0)
    sec.bottom_margin = Inches(1.0)
    sec.left_margin = Inches(1.0)
    sec.right_margin = Inches(1.0)
    sec.page_width = Inches(8.5)
    sec.page_height = Inches(11.0)
    return doc

def set_cell_background(cell, hex_color):
    shd = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{hex_color}"/>')
    cell._tc.get_or_add_tcPr().append(shd)

def set_cell_margins(cell, top=100, bottom=100, left=150, right=150):
    tcPr = cell._tc.get_or_add_tcPr()
    tcMar = parse_xml(
        f'<w:tcMar {nsdecls("w")}>'
        f'<w:top w:w="{top}" w:type="dxa"/>'
        f'<w:bottom w:w="{bottom}" w:type="dxa"/>'
        f'<w:left w:w="{left}" w:type="dxa"/>'
        f'<w:right w:w="{right}" w:type="dxa"/>'
        f'</w:tcMar>'
    )
    tcPr.append(tcMar)

def add_doc_header(doc, title, subtitle, meta_items):
    p_title = doc.add_paragraph()
    p_title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_title.paragraph_format.space_before = Pt(0)
    p_title.paragraph_format.space_after = Pt(4)
    r_title = p_title.add_run(title)
    r_title.font.name = "Times New Roman"
    r_title.font.size = Pt(16)
    r_title.font.bold = True
    r_title.font.color.rgb = RGBColor(15, 23, 42)

    p_sub = doc.add_paragraph()
    p_sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_sub.paragraph_format.space_before = Pt(0)
    p_sub.paragraph_format.space_after = Pt(14)
    r_sub = p_sub.add_run(subtitle)
    r_sub.font.name = "Times New Roman"
    r_sub.font.size = Pt(12)
    r_sub.font.bold = True
    r_sub.font.color.rgb = RGBColor(3, 105, 161)

    # Metadata box
    t_meta = doc.add_table(rows=1, cols=1)
    t_meta.alignment = WD_TABLE_ALIGNMENT.CENTER
    c = t_meta.rows[0].cells[0]
    set_cell_background(c, "F1F5F9")
    set_cell_margins(c, top=140, bottom=140, left=200, right=200)
    p_box = c.paragraphs[0]
    p_box.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_box.paragraph_format.line_spacing = 1.15
    for idx, (label, val) in enumerate(meta_items):
        r_lbl = p_box.add_run(f"{label}: ")
        r_lbl.font.name = "Times New Roman"
        r_lbl.font.size = Pt(10)
        r_lbl.font.bold = True
        r_val = p_box.add_run(f"{val}   |   " if idx < len(meta_items) - 1 else f"{val}")
        r_val.font.name = "Times New Roman"
        r_val.font.size = Pt(10)

    p_space = doc.add_paragraph()
    p_space.paragraph_format.space_before = Pt(12)
    p_space.paragraph_format.space_after = Pt(0)

def add_heading_1(doc, text):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    p.paragraph_format.space_before = Pt(16)
    p.paragraph_format.space_after = Pt(6)
    p.paragraph_format.keep_with_next = True
    r = p.add_run(text)
    r.font.name = "Times New Roman"
    r.font.size = Pt(13)
    r.font.bold = True
    r.font.color.rgb = RGBColor(15, 23, 42)
    return p

def add_heading_2(doc, text):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    p.paragraph_format.space_before = Pt(12)
    p.paragraph_format.space_after = Pt(4)
    p.paragraph_format.keep_with_next = True
    r = p.add_run(text)
    r.font.name = "Times New Roman"
    r.font.size = Pt(11.5)
    r.font.bold = True
    r.font.italic = True
    r.font.color.rgb = RGBColor(3, 105, 161)
    return p

def add_paragraph(doc, text, bold_prefix=None, space_after=6):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(space_after)
    p.paragraph_format.line_spacing = 1.3
    if bold_prefix:
        r_pre = p.add_run(bold_prefix + " ")
        r_pre.font.name = "Times New Roman"
        r_pre.font.size = Pt(11)
        r_pre.font.bold = True
        r_pre.font.color.rgb = RGBColor(15, 23, 42)
    r = p.add_run(text)
    r.font.name = "Times New Roman"
    r.font.size = Pt(11)
    r.font.color.rgb = RGBColor(30, 41, 59)
    return p

def add_bullet(doc, bold_lead, text):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(4)
    p.paragraph_format.line_spacing = 1.25
    p.paragraph_format.left_indent = Inches(0.4)
    p.paragraph_format.first_line_indent = Inches(-0.2)

    r_bullet = p.add_run("• ")
    r_bullet.font.name = "Times New Roman"
    r_bullet.font.size = Pt(11)
    r_bullet.font.bold = True
    r_bullet.font.color.rgb = RGBColor(3, 105, 161)

    if bold_lead:
        r_lead = p.add_run(bold_lead + " ")
        r_lead.font.name = "Times New Roman"
        r_lead.font.size = Pt(11)
        r_lead.font.bold = True
        r_lead.font.color.rgb = RGBColor(15, 23, 42)

    r_text = p.add_run(text)
    r_text.font.name = "Times New Roman"
    r_text.font.size = Pt(11)
    r_text.font.color.rgb = RGBColor(51, 65, 85)
    return p

def add_code_block(doc, code_text):
    t = doc.add_table(rows=1, cols=1)
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    c = t.rows[0].cells[0]
    set_cell_background(c, "0F172A")
    set_cell_margins(c, top=120, bottom=120, left=180, right=180)
    p = c.paragraphs[0]
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(0)
    p.paragraph_format.line_spacing = 1.15
    r = p.add_run(code_text)
    r.font.name = "Consolas"
    r.font.size = Pt(9.5)
    r.font.color.rgb = RGBColor(226, 232, 240)
    p_sp = doc.add_paragraph()
    p_sp.paragraph_format.space_before = Pt(6)
    p_sp.paragraph_format.space_after = Pt(0)

def add_styled_table(doc, headers, data, col_widths=None):
    table = doc.add_table(rows=len(data) + 1, cols=len(headers))
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.style = 'Table Grid'

    # Header Row
    hdr_row = table.rows[0]
    hdr_row._tr.get_or_add_trPr().append(parse_xml(f'<w:tblHeader {nsdecls("w")}/>'))
    for idx, heading in enumerate(headers):
        cell = hdr_row.cells[idx]
        set_cell_background(cell, "0F172A")
        set_cell_margins(cell, top=120, bottom=120, left=140, right=140)
        p = cell.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.LEFT
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(0)
        r = p.add_run(heading)
        r.font.name = "Times New Roman"
        r.font.size = Pt(10)
        r.font.bold = True
        r.font.color.rgb = RGBColor(255, 255, 255)

    # Data Rows
    for r_idx, row_values in enumerate(data):
        row = table.rows[r_idx + 1]
        bg_color = "F8FAFC" if r_idx % 2 == 1 else "FFFFFF"
        for c_idx, val in enumerate(row_values):
            cell = row.cells[c_idx]
            set_cell_background(cell, bg_color)
            set_cell_margins(cell, top=90, bottom=90, left=130, right=130)
            p = cell.paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.LEFT
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.15
            r = p.add_run(val)
            r.font.name = "Times New Roman"
            r.font.size = Pt(9.5)
            r.font.color.rgb = RGBColor(30, 41, 59)

    # Set column widths if provided
    if col_widths:
        for row in table.rows:
            for idx, width in enumerate(col_widths):
                row.cells[idx].width = Inches(width)

    p_sp = doc.add_paragraph()
    p_sp.paragraph_format.space_before = Pt(8)
    p_sp.paragraph_format.space_after = Pt(0)
    return table

def generate_docx():
    doc = create_styled_document()

    meta = [
        ("System", "WattWatch Smart Electricity"),
        ("Document", "Hardware Specifications & Wiring Guide"),
        ("Revision", "Rev 2.0 (WAGO & I2C LCD 1602 Edition)"),
        ("Date", "November 2026")
    ]
    add_doc_header(
        doc,
        "WATTWATCH SMART ELECTRICITY METER",
        "Hardware Architecture, Component Specifications, and Electrical Wiring Guide",
        meta
    )

    # 1. Executive Summary
    add_heading_1(doc, "1. Executive Summary & Hardware Engineering Overview")
    add_paragraph(
        doc,
        "The WattWatch smart electricity meter is a specialized Internet-of-Things (IoT) hardware and embedded systems solution engineered to provide real-time true-RMS electrical metrology, autonomous threshold safety protection, dual-stage physical and digital visualization, and non-intrusive appliance load monitoring for residential 230V 60Hz single-phase AC electrical installations."
    )
    add_paragraph(
        doc,
        "The hardware design represents a major evolution from preliminary development breadboards into a rugged, electrically safe, and academically rigorous prototype. Key engineering upgrades in Revision 2.0 include:",
        bold_prefix="Architectural Upgrades:"
    )
    add_bullet(doc, "WAGO 221-413 Lever-Nut Splicing:", "Replaced hazardous twist-on wire nuts and screw terminals with genuine WAGO 221-413 3-conductor compact lever splicing connectors, providing vibration-proof, tool-free mains power distribution that eliminates contact resistance hotspots and electrical fire risks.")
    add_bullet(doc, "I2C LCD 1602 Character Display Board:", "Replaced fragile 0.96-inch OLED modules with an industrial HD44780-compatible 16x2 character LCD backed by a PCF8574 I2C adapter board, offering superior viewing distance, robust 5V noise immunity, and deterministic two-wire I2C communication on GPIO21 (SDA) and GPIO22 (SCL).")
    add_bullet(doc, "True-RMS Metrology with Galvanic Isolation:", "Integrated the Peacefair PZEM-004T v3.0 metering processor featuring high-voltage optical isolation barriers (PC817 optocouplers) and an external 100A split-core current transformer (CT) for non-invasive magnetic flux measurement.")
    add_bullet(doc, "Autonomous Edge Watchdog Protection:", "Embedded a hardware-driven acoustic piezoelectric transducer (buzzer) on GPIO18 delivering immediate, sub-second auditory alarms at 800W (Caution) and 1000W (Critical Overload), functioning independently of Wi-Fi or cloud connectivity.")
    add_bullet(doc, "IP65 Waterproof ABS Plastic Enclosure:", "Encapsulated all electrical and electronic components inside a sealed, impact-resistant ABS enclosure equipped with PG9/PG11 nylon cable compression glands and segregated internal high-voltage and low-voltage compartments.")

    # 2. Hardware Bill of Materials
    add_heading_1(doc, "2. Hardware Bill of Materials (BOM) & Component Specifications")
    add_paragraph(
        doc,
        "The WattWatch prototype utilizes industrial and commercial-off-the-shelf (COTS) components selected for metrological accuracy, electrical insulation compliance, and thermal durability under continuous residential loads. Table 2.1 summarizes the complete Bill of Materials."
    )

    bom_headers = ["Item #", "Component Name", "Manufacturer / Model", "Operating Ratings", "Qty", "Primary Function"]
    bom_data = [
        ["1", "Embedded Microcontroller", "Espressif Systems ESP32 NodeMCU-32S", "240 MHz Dual-Core, 520 KB SRAM, 4 MB Flash, 5V VIN / 3.3V Logic", "1", "Edge computing, UART/I2C communication, FreeRTOS tasks, Wi-Fi telemetry"],
        ["2", "AC Metrology Sensor Module", "Peacefair PZEM-004T v3.0 (V9881D AFE)", "80–260V AC, 0–100A, 0–23 kW, 45–65 Hz, 9600 Baud UART", "1", "True-RMS voltage, current, active power, energy, frequency, and PF metering"],
        ["3", "Split-Core Current Transformer", "PZEM 100A Split-Core CT (SCT-013 compatible)", "100A : 50mA secondary ratio, hinged ferrite core", "1", "Non-invasive AC current sensing via inductive coupling around the Live line"],
        ["4", "Compact Splicing Lever Nuts", "WAGO 221-413 (3-Conductor Lever Nut)", "450V AC, 32A continuous, 24–12 AWG, CAGE CLAMP spring", "2", "Tool-free, vibration-proof AC Line and Neutral mains power branching"],
        ["5", "Insulated Mains Wiring", "18 AWG Stranded Copper Hook-Up Wire", "300V / 600V, 105°C PVC (Red: Live/Line, Black: Neutral)", "1.5 m", "High-voltage AC mains power routing, voltage sensing, and converter input"],
        ["6", "I2C Character LCD Display", "LCD 1602 + PCF8574 I2C Backpack", "16x2 Characters, 5V DC, I2C Bus @ 0x27 / 0x3F, blue backlight", "1", "Local physical display for live metrics, Wi-Fi portal IP, and system status"],
        ["7", "Isolated AC-DC Power Supply", "Hi-Link HLK-PM01 / Step-Down Module", "100–240V AC 50/60Hz Input, 5.0V DC @ 2.0A Output (10W), 3kV isolation", "1", "Galvanically isolated 5V DC power rail for ESP32, PZEM logic, and LCD"],
        ["8", "Piezoelectric Audio Buzzer", "5V Passive Piezo Transducer", "5V DC, 85 dB @ 10cm, 1.0–2.5 kHz resonant frequency", "1", "Autonomous acoustic alarm for 800W Caution and 1000W Critical Overload"],
        ["9", "Appliance Pass-Through Outlet", "Philippine Standard NEMA 1-15 / 5-15 Receptacle", "250V AC, 10A / 15A rating, heavy-duty brass contacts", "1", "Pass-through socket connecting monitored household electrical appliances"],
        ["10", "Grounded AC Mains Cord & Plug", "2-Prong / 3-Prong Polarized Heavy-Duty Plug", "250V AC, 10A rating, heavy-duty rubberized jacket", "1", "Mains power connection to standard 230V residential wall outlet"],
        ["11", "Waterproof Enclosure", "IP65 ABS Thermoplastic Box with Gasket", "Flame-retardant ABS, rubber gasket, stainless screws, 158x90x60mm", "1", "Mechanical protection, dust/water sealing, and electrical touch safety"],
        ["12", "Cable Glands with Strain Relief", "PG9 / PG11 Nylon Cable Glands", "Nylon PA66, EPDM rubber washer, clamping range 4–10mm", "2", "Strain-relieved ingress for AC mains cable and egress for appliance cord"]
    ]
    add_styled_table(doc, bom_headers, bom_data, col_widths=[0.6, 1.4, 1.5, 1.6, 0.4, 2.0])

    # 3. Electrical Wiring Architecture
    add_heading_1(doc, "3. Electrical Wiring Architecture & Domain Partitioning")
    add_paragraph(
        doc,
        "To ensure absolute electrical safety, equipment longevity, and noise immunity, the physical wiring of WattWatch is partitioned into two physically and galvanically separated domains: the High-Voltage 230V AC Mains Domain and the Low-Voltage 5V/3.3V DC Logic Domain."
    )

    add_heading_2(doc, "3.1 Domain 1: High-Voltage 230V AC Mains Domain")
    add_paragraph(
        doc,
        "The High-Voltage domain carries raw 230V 60Hz alternating current from the residential wall outlet to the pass-through appliance receptacle. Mains power distribution is executed entirely using genuine WAGO 221-413 3-conductor compact lever splicing nuts and 18 AWG copper insulated wiring:"
    )
    add_bullet(doc, "WAGO Lever Nut #1 (Live / Line Distribution - Red 18 AWG):", "Terminal 1 accepts the incoming Live (L) conductor from the mains plug. Terminal 2 routes a Live sensing lead to the PZEM-004T voltage screw terminal (L). Terminal 3 routes Live power to the AC-DC isolated power converter Line input (L). The un-cut primary Live conductor passes directly through the aperture of the 100A split-core current transformer before terminating at the appliance socket Live contact.")
    add_bullet(doc, "WAGO Lever Nut #2 (Neutral Distribution - Black 18 AWG):", "Terminal 1 accepts the incoming Neutral (N) conductor from the mains plug. Terminal 2 routes a Neutral sensing lead to the PZEM-004T voltage screw terminal (N). Terminal 3 routes Neutral power to the AC-DC isolated power converter Neutral input (N). The Neutral branch feeds directly into the appliance receptacle Neutral contact.")

    add_heading_2(doc, "3.2 Domain 2: Low-Voltage DC Logic Domain")
    add_paragraph(
        doc,
        "The Low-Voltage domain operates entirely below 5.0V DC and is completely isolated from AC mains potential. Regulated 5V DC is supplied by the isolated AC-DC converter module:"
    )
    add_bullet(doc, "5V DC Power Rail:", "Connects the +5V DC output of the isolated power supply to the ESP32 VIN pin, PZEM-004T logic VCC pin, and I2C LCD 1602 VCC pin.")
    add_bullet(doc, "Common Ground (GND) Plane:", "Connects the DC GND output of the isolated power supply, ESP32 GND pin, PZEM-004T logic GND pin, I2C LCD 1602 GND pin, and Buzzer negative terminal into a unified low-impedance ground plane.")
    add_bullet(doc, "UART2 Serial Metrology Bus:", "Connects ESP32 GPIO16 (RX2) to PZEM-004T TX, and ESP32 GPIO17 (TX2) to PZEM-004T RX. Signals operate at 3.3V/5V TTL at 9600 baud, 8 data bits, no parity, 1 stop bit (8-N-1).")
    add_bullet(doc, "I2C Two-Wire Display Bus:", "Connects ESP32 GPIO21 (SDA) to PCF8574 SDA, and ESP32 GPIO22 (SCL) to PCF8574 SCL. Operates at standard 100 kHz clock speed, addressing the LCD at hexadecimal address 0x27.")
    add_bullet(doc, "Acoustic PWM Alert Signal:", "Connects ESP32 GPIO18 to the positive terminal of the passive piezoelectric buzzer, driven by an ESP32 hardware LEDC PWM timer channel.")

    add_heading_2(doc, "3.3 Galvanic Optical Isolation Barrier")
    add_paragraph(
        doc,
        "A critical engineering requirement of WattWatch is user and microcontroller touch safety. The Peacefair PZEM-004T v3.0 module incorporates integrated PC817 optical isolators between its high-voltage AC metrology front-end (V9881D metering IC) and its low-voltage TTL serial UART interface. Electrical transients, surges, and 230V mains potential cannot cross the optical gap to the ESP32, I2C LCD 1602, or USB programming port."
    )

    # 4. Master Pinout Table
    add_heading_1(doc, "4. Master Pinout Configuration & Interconnection Table")
    add_paragraph(
        doc,
        "Table 4.1 specifies the complete point-to-point pinout mapping, wire gauge, insulation color, voltage level, and functional role for every connection in the WattWatch system."
    )

    pinout_headers = ["Source Component", "Source Pin", "Target Component", "Target Pin", "Wire Gauge & Color", "Signal / Voltage", "Functional Description"]
    pinout_data = [
        ["AC Mains Plug Cord", "Live (L) Lead", "WAGO 221-413 Lever Nut #1", "Terminal 1", "18 AWG Red Insulated", "230V AC 60Hz", "Mains Live phase input to central distribution nut"],
        ["WAGO 221-413 #1", "Terminal 2", "PZEM-004T Screw Block", "Voltage Screw (L)", "18 AWG Red Insulated", "230V AC Phase", "AC mains voltage sensing Line lead"],
        ["WAGO 221-413 #1", "Terminal 3", "5V 2A Isolated Power Supply", "AC Input (L)", "18 AWG Red Insulated", "230V AC Phase", "Supplies high-voltage AC Line to isolated power supply"],
        ["AC Mains Plug Cord", "Neutral (N) Lead", "WAGO 221-413 Lever Nut #2", "Terminal 1", "18 AWG Black Insulated", "230V AC Neutral", "Mains Neutral return to central distribution nut"],
        ["WAGO 221-413 #2", "Terminal 2", "PZEM-004T Screw Block", "Voltage Screw (N)", "18 AWG Black Insulated", "230V AC Neutral", "AC mains voltage sensing Neutral lead"],
        ["WAGO 221-413 #2", "Terminal 3", "5V 2A Isolated Power Supply", "AC Input (N)", "18 AWG Black Insulated", "230V AC Neutral", "Supplies high-voltage AC Neutral to isolated power supply"],
        ["100A Split-Core CT", "Black Wire (k)", "PZEM-004T CT Block", "CT Terminal 1", "Twisted-Pair 22 AWG", "AC Secondary mA", "Current transformer secondary signal wire"],
        ["100A Split-Core CT", "White Wire (l)", "PZEM-004T CT Block", "CT Terminal 2", "Twisted-Pair 22 AWG", "AC Secondary mA", "Current transformer secondary signal return"],
        ["5V 2A Power Supply", "DC Output (+5V)", "ESP32 NodeMCU-32S", "VIN Pin", "22 AWG Red", "+5.0V DC Regulated", "Main DC power supply to ESP32 onboard voltage regulator"],
        ["5V 2A Power Supply", "DC Output (+5V)", "PZEM-004T v3.0 Header", "VCC Pin (5V)", "22 AWG Red", "+5.0V DC Regulated", "Powers PZEM-004T optocoupler and serial transceiver"],
        ["5V 2A Power Supply", "DC Output (+5V)", "I2C LCD 1602 Backpack", "VCC Pin (5V)", "22 AWG Red", "+5.0V DC Regulated", "Powers HD44780 controller and LED backlight"],
        ["5V 2A Power Supply", "DC Output (GND)", "ESP32 NodeMCU-32S", "GND Pin", "22 AWG Black", "0V (DC Common)", "System digital ground return plane"],
        ["5V 2A Power Supply", "DC Output (GND)", "PZEM-004T v3.0 Header", "GND Pin", "22 AWG Black", "0V (DC Common)", "PZEM serial logic ground return"],
        ["5V 2A Power Supply", "DC Output (GND)", "I2C LCD 1602 Backpack", "GND Pin", "22 AWG Black", "0V (DC Common)", "LCD controller logic ground return"],
        ["PZEM-004T v3.0", "TX Pin (Opto-Isolated)", "ESP32 NodeMCU-32S", "GPIO 16 (RX2)", "24 AWG Yellow/Blue", "3.3V/5V TTL Serial", "UART2 Serial Data: PZEM transmits Modbus-RTU to ESP32"],
        ["PZEM-004T v3.0", "RX Pin (Opto-Isolated)", "ESP32 NodeMCU-32S", "GPIO 17 (TX2)", "24 AWG Green", "3.3V/5V TTL Serial", "UART2 Serial Data: ESP32 polls Modbus-RTU commands"],
        ["I2C LCD 1602 (PCF8574)", "SDA Pin", "ESP32 NodeMCU-32S", "GPIO 21 (SDA)", "24 AWG Blue", "3.3V I2C Data", "I2C Serial Data Bus communication at address 0x27"],
        ["I2C LCD 1602 (PCF8574)", "SCL Pin", "ESP32 NodeMCU-32S", "GPIO 22 (SCL)", "24 AWG Yellow", "3.3V I2C Clock", "I2C Serial Clock Bus clock pulse synchronization"],
        ["Passive Buzzer", "Positive (+) Pin", "ESP32 NodeMCU-32S", "GPIO 18", "24 AWG Purple", "PWM Square Wave", "Hardware PWM acoustic alert (800W Caution / 1000W Overload)"],
        ["Passive Buzzer", "Negative (-) Pin", "ESP32 NodeMCU-32S", "GND Pin", "24 AWG Black", "0V (DC Common)", "Acoustic buzzer ground return"]
    ]
    add_styled_table(doc, pinout_headers, pinout_data, col_widths=[1.2, 1.0, 1.2, 1.0, 1.1, 1.0, 2.0])

    # 5. Step-by-Step Hardware Assembly
    add_heading_1(doc, "5. Step-by-Step Hardware Assembly & Wiring Runbook")
    add_paragraph(
        doc,
        "Assembly must follow a disciplined, phased procedure to prevent hazardous wiring defects, ensure optimal signal integrity, and verify isolation prior to AC mains energization."
    )

    add_heading_2(doc, "Phase 1: High-Voltage AC Mains & WAGO Lever-Nut Splicing")
    add_paragraph(
        doc,
        "1. Feed the heavy-duty AC mains cord through the input PG9 cable gland into the IP65 enclosure. Strip approximately 50 mm of outer cord jacket, exposing the insulated Line (Red) and Neutral (Black) wires.",
        space_after=4
    )
    add_paragraph(
        doc,
        "2. Strip exactly 11 mm of insulation from the ends of the Red and Black conductors. Verify the 11 mm strip length against the built-in strip gauge molded into the back of the WAGO 221 housing.",
        space_after=4
    )
    add_paragraph(
        doc,
        "3. Open the orange lever of WAGO 221-413 Nut #1 (Live). Insert the stripped mains Red Live conductor fully into Terminal 1 until the conductor is visible through the clear transparent housing. Push the orange lever firmly down until it snaps flush. Pull gently on the wire to confirm a gas-tight CAGE CLAMP lock.",
        space_after=4
    )
    add_paragraph(
        doc,
        "4. Prepare two additional 18 AWG Red jumper wires (11 mm strip length). Insert jumper #1 into Terminal 2 (destined for PZEM-004T Line voltage screw) and jumper #2 into Terminal 3 (destined for AC-DC 5V converter AC-L). Snap both levers shut.",
        space_after=4
    )
    add_paragraph(
        doc,
        "5. Repeat the identical procedure on WAGO 221-413 Nut #2 (Neutral) using the Black Neutral conductor and two 18 AWG Black jumper wires feeding the PZEM Neutral screw and AC-DC converter AC-N terminal.",
        space_after=6
    )

    add_heading_2(doc, "Phase 2: PZEM-004T Metrology & Split-Core CT Clamping")
    add_paragraph(
        doc,
        "1. Connect the Red jumper wire from WAGO Nut #1 to the PZEM-004T 2-pin screw terminal marked 'L'. Tighten securely with an insulated jeweler's screwdriver.",
        space_after=4
    )
    add_paragraph(
        doc,
        "2. Connect the Black jumper wire from WAGO Nut #2 to the PZEM-004T screw terminal marked 'N'.",
        space_after=4
    )
    add_paragraph(
        doc,
        "3. Unlatch the hinged ferrite split-core current transformer. Pass the primary Live (Line) conductor feeding the appliance receptacle through the central CT aperture. CRITICAL SAFETY RULE: Never clamp both Line and Neutral conductors simultaneously inside the CT aperture. When both conductors pass through the core, equal and opposite currents generate cancelling magnetic flux fields, causing the sensor to read zero Amperes.",
        space_after=4
    )
    add_paragraph(
        doc,
        "4. Latch the CT core firmly until a distinct click is heard. Connect the CT secondary wires to the 2-pin CT terminal block on the PZEM-004T module.",
        space_after=6
    )

    add_heading_2(doc, "Phase 3: Isolated AC-DC Power Converter & DC Power Rail Distribution")
    add_paragraph(
        doc,
        "1. Connect the AC Line and Neutral jumpers from WAGO Nut #1 and Nut #2 to the AC input pins of the isolated 5V 2A power converter module.",
        space_after=4
    )
    add_paragraph(
        doc,
        "2. From the converter's regulated 5V DC output, run 22 AWG red wire to the ESP32 VIN pin, PZEM-004T VCC pin, and I2C LCD 1602 VCC pin using a soldered DC distribution bus.",
        space_after=4
    )
    add_paragraph(
        doc,
        "3. Connect the converter's DC GND output to the ESP32 GND pin, PZEM-004T GND pin, and I2C LCD 1602 GND pin, establishing a unified common ground return.",
        space_after=6
    )

    add_heading_2(doc, "Phase 4: PZEM-004T to ESP32 UART2 Interconnection")
    add_paragraph(
        doc,
        "1. Connect PZEM-004T TX pin to ESP32 GPIO 16 (Hardware UART2 RX2).",
        space_after=4
    )
    add_paragraph(
        doc,
        "2. Connect PZEM-004T RX pin to ESP32 GPIO 17 (Hardware UART2 TX2).",
        space_after=4
    )
    add_paragraph(
        doc,
        "3. Note on Logic Levels: The PZEM-004T serial pins are optically isolated. When powered by 5V VCC, the internal phototransistors drive TTL logic compatible with the ESP32 3.3V/5V tolerant UART inputs.",
        space_after=6
    )

    add_heading_2(doc, "Phase 5: I2C LCD 1602 Display Wiring & Contrast Tuning")
    add_paragraph(
        doc,
        "1. Connect the PCF8574 I2C daughterboard SDA pin to ESP32 GPIO 21 (Hardware I2C SDA).",
        space_after=4
    )
    add_paragraph(
        doc,
        "2. Connect the PCF8574 SCL pin to ESP32 GPIO 22 (Hardware I2C SCL).",
        space_after=4
    )
    add_paragraph(
        doc,
        "3. Ensure the 2-pin backlight jumper on the rear of the PCF8574 board is firmly seated.",
        space_after=4
    )
    add_paragraph(
        doc,
        "4. Contrast Calibration: Upon initial power-up, use a small flat-blade screwdriver to rotate the blue multi-turn trimmer potentiometer on the rear of the PCF8574 board until dark rectangular character blocks transition into crisp, high-contrast alphanumeric text against the glowing backlight.",
        space_after=6
    )

    add_heading_2(doc, "Phase 6: Passive Buzzer Watchdog Integration")
    add_paragraph(
        doc,
        "1. Connect the positive terminal of the 5V passive piezoelectric buzzer to ESP32 GPIO 18.",
        space_after=4
    )
    add_paragraph(
        doc,
        "2. Connect the negative terminal to common digital GND.",
        space_after=6
    )

    add_heading_2(doc, "Phase 7: IP65 ABS Enclosure Installation & Safety Partitioning")
    add_paragraph(
        doc,
        "1. Mount the high-voltage AC components (WAGO lever nuts, PZEM high-voltage side, AC-DC power converter) in the lower half of the IP65 enclosure.",
        space_after=4
    )
    add_paragraph(
        doc,
        "2. Mount the low-voltage electronics (ESP32 NodeMCU, I2C LCD 1602, passive buzzer) in the upper half or lid bezel, maintaining a minimum 15 mm physical clearance barrier from AC mains terminals.",
        space_after=4
    )
    add_paragraph(
        doc,
        "3. Secure the appliance receptacle in a precision cut-out on the enclosure faceplate with silicone sealing gasket.",
        space_after=4
    )
    add_paragraph(
        doc,
        "4. Tighten the PG9/PG11 cable gland compression nuts until the internal rubber rings compress snugly around the power cables, guaranteeing IP65 dust and moisture resistance and preventing mechanical wire pull-out.",
        space_after=6
    )

    # 6. I2C LCD 1602 Display States
    add_heading_1(doc, "6. I2C LCD 1602 Display Architecture & State Machine")
    add_paragraph(
        doc,
        "The I2C LCD 1602 character display serves as the direct physical human-machine interface (HMI). It renders 16 characters across 2 rows, providing instantaneous local feedback across 6 operational states:"
    )

    states = [
        ("Screen 1: Boot & System Initialization",
         "Displayed during microcontroller bootloader execution, FreeRTOS task initialization, and PZEM serial handshaking.\n\n"
         "+----------------+\n"
         "|Starting        |\n"
         "|WattWatch...    |\n"
         "+----------------+"),
        ("Screen 2: Wi-Fi Setup Captive Portal Mode",
         "Displayed when saved Wi-Fi credentials are missing or the access point is unreachable. Instructs the user to connect to the ESP32 setup network.\n\n"
         "+----------------+\n"
         "|Wi-Fi setup     |\n"
         "|WattWatch-Setup |\n"
         "+----------------+"),
        ("Screen 3: Autonomous Offline Monitoring Mode",
         "Activated after the 60-second Wi-Fi reconnect grace period during router blackouts. The meter operates autonomously, displaying live V, A, and W locally.\n\n"
         "+----------------+\n"
         "|V: 228.4V [Off] |\n"
         "|0.58A    132.5W |\n"
         "+----------------+"),
        ("Screen 4: Online Ready / Awaiting User Direct Account Pairing",
         "Displayed when connected to Wi-Fi but awaiting 1-Click Direct Pairing from an authenticated dashboard session. Shows the unique device identifier.\n\n"
         "+----------------+\n"
         "|WattWatch Ready |\n"
         "|ID:smart-wire-01|\n"
         "+----------------+"),
        ("Screen 5: Cloud Active Synchronized Telemetry Mode",
         "Active operating state with a valid 24-hour ownership lease. Displays live true-RMS Voltage with [Cloud] indicator on Row 1, and Current & Power on Row 2.\n\n"
         "+----------------+\n"
         "|V: 230.1V [Cld] |\n"
         "|1.25A    287.0W |\n"
         "+----------------+"),
        ("Screen 6: Metrology Sensor Diagnostic Fault State",
         "Triggered when the PZEM-004T fails to respond or returns NaN values, immediately notifying the user of wiring or power failure.\n\n"
         "+----------------+\n"
         "|PZEM not detect |\n"
         "|Check wiring    |\n"
         "+----------------+")
    ]

    for title, ascii_art in states:
        add_heading_2(doc, title)
        add_code_block(doc, ascii_art)

    # 7. Electrical Safety & Standards
    add_heading_1(doc, "7. Electrical Safety, Code Compliance & Thermal Standards")
    add_paragraph(
        doc,
        "The WattWatch hardware design adheres to key electrical safety tenets outlined in the Philippine Electrical Code (PEC Part 1), IEC 61010-1 (Safety Requirements for Electrical Equipment for Measurement, Control, and Laboratory Use), and UL 486C (Splicing Wire Connectors):"
    )
    add_bullet(doc, "Vibration-Proof Splicing (WAGO 221 CAGE CLAMP):", "Unlike screw terminals subject to thermal expansion loosening and torque error, WAGO lever nuts exert continuous spring pressure on conductors. This guarantees zero maintenance, prevents contact oxidation, and withstands household mechanical vibration without loosening.")
    add_bullet(doc, "Current Capacity & Creepage Margin:", "The WAGO 221-413 is rated at 32A, while 18 AWG copper wire carries up to 10A continuous load (2,300W at 230V AC), far exceeding the prototype's 1000W critical threshold and typical 200–500W monitored appliance profiles.")
    add_bullet(doc, "Galvanic Creepage & Clearance:", "A minimum 15 mm physical clearance is maintained between high-voltage 230V AC solder pads and low-voltage digital rails inside the ABS enclosure. The PZEM-004T optocouplers provide certified 3000V AC dielectric isolation.")
    add_bullet(doc, "Edge Watchdog Thermal Protection:", "Firmware executing on ESP32 Core 0 continuously evaluates active real power against hardcoded thresholds. If power exceeds 800W, an intermittent acoustic chirp is initiated. If power exceeds 1000W, a continuous high-frequency emergency siren sounds on the GPIO18 buzzer, warning the user of potential circuit overload.")

    # 8. Testing and Diagnostic Checklist
    add_heading_1(doc, "8. Hardware Acceptance Testing & Diagnostic Checklist")
    add_paragraph(
        doc,
        "Before connecting the assembled WattWatch unit to residential 230V AC mains voltage, technicians must verify all points in the Hardware Acceptance Checklist (Table 8.1)."
    )

    diag_headers = ["Phase / Test Item", "Test Procedure", "Expected Nominal Value", "Failure Remediation"]
    diag_data = [
        ["1. Cold Continuity Test", "Measure DC resistance between AC Line and AC Neutral with DMM while unplugged", "Open circuit (> 10 Megohms)", "If short-circuit (< 100 ohms), inspect WAGO splices and AC-DC converter input"],
        ["2. Isolation Resistance", "Measure DC resistance between AC Line and ESP32 GND / USB shell", "Infinite resistance (Open circuit)", "Fatal hazard if continuity found. Replace isolated converter or PZEM module"],
        ["3. WAGO Conductor Seating", "Inspect clear WAGO housing for 11 mm stripped copper seating", "Conductor fully inserted, zero bare copper exposed", "Re-strip wire to exactly 11 mm and re-clamp lever"],
        ["4. CT Clamp Installation", "Verify split-core CT is clipped around only the single Line (Red) conductor", "Single wire enclosed; latch securely snapped", "Unclamp CT and remove Neutral wire if mistakenly enclosed together"],
        ["5. Low-Voltage Bench Test", "Apply 5V via Micro-USB with AC mains disconnected", "ESP32 boots; LCD shows 'Starting WattWatch...'", "Adjust PCF8574 contrast trimpot if LCD backlight is lit but blank"],
        ["6. AC Mains Energization", "Plug into 230V outlet with no appliance connected", "LCD displays 'V: 230V [Off]' or '[Cld]'; 0.0W load", "If 'PZEM not detect' appears, verify GPIO16 (RX2) and GPIO17 (TX2) UART wiring"],
        ["7. Appliance Load Validation", "Connect trusted 60W incandescent lamp or 40W electric fan", "WattWatch power matches reference power meter within ±1.5%", "Perform 10-second zero-load baseline subtraction in web dashboard"]
    ]
    add_styled_table(doc, diag_headers, diag_data, col_widths=[1.4, 2.2, 1.8, 1.8])

    out_docx = os.path.join(HARDWARE_DIR, "WattWatch_Hardware_Specification_and_Wiring_Guide.docx")
    doc.save(out_docx)
    print(f"Successfully generated: {out_docx}")

def generate_markdown_docs():
    md_content = """# WattWatch Hardware Specifications & Electrical Wiring Guide

> **System**: WattWatch Smart Electricity Extension Meter & Appliance Disaggregation System  
> **Document**: Hardware Architecture, Component Specifications, and Electrical Wiring Runbook  
> **Hardware Revision**: Rev 2.0 (WAGO 221-413 Splicing & I2C LCD 1602 Edition)  
> **Date**: November 2026  
> **Target Platform**: 230V AC 60Hz Single-Phase Residential Installations (Philippine Grid)

---

## 1. Executive Summary & Hardware Overview

The **WattWatch** smart electricity meter is an IoT embedded edge device engineered to deliver appliance-level true-RMS electrical metrology, autonomous threshold safety protection, dual-stage physical and digital visualization, and cloud-synchronized analytics.

### Key Architectural Upgrades in Revision 2.0:
1. **WAGO 221-413 Compact Splicing Lever Nuts**: Completely replaced hazardous twist-on wire nuts and loose screw terminals with maintenance-free, vibration-proof CAGE CLAMP lever nuts rated at 450V / 32A.
2. **I2C LCD 1602 Character Display Board**: Upgraded from fragile 0.96" OLEDs to an industrial HD44780-compatible 16x2 character LCD backed by a PCF8574 I2C adapter board (`0x27` address) over ESP32 GPIO21 (SDA) and GPIO22 (SCL).
3. **True-RMS AC Metrology with Optical Isolation**: Integrated the Peacefair PZEM-004T v3.0 module with built-in optocouplers (PC817) and an external 100A split-core current transformer (CT) for non-invasive sensing.
4. **Autonomous Hardware Acoustic Watchdog**: Connected a 5V passive piezoelectric buzzer on ESP32 GPIO18 delivering instant, sub-second auditory alarms at 800W (Caution) and 1000W (Critical Overload).
5. **IP65 Waterproof ABS Enclosure**: Encapsulated all components in a sealed flame-retardant ABS case with rubber gaskets and PG9/PG11 cable compression glands.

---

## 2. Complete Hardware Bill of Materials (BOM)

| Item # | Component Name | Model / Specification | Operating Ratings | Qty | Primary Function |
| :---: | :--- | :--- | :--- | :---: | :--- |
| **1** | **Embedded Microcontroller** | Espressif ESP32 NodeMCU-32S | 240 MHz Dual-Core, 520KB SRAM, 4MB Flash | 1 | Edge computing, UART/I2C, FreeRTOS, Wi-Fi HTTPS RPC |
| **2** | **AC Metrology Sensor** | Peacefair PZEM-004T v3.0 | 80–260V AC, 0–100A, 0–23kW, 45–65Hz | 1 | True-RMS V, I, P, E, Freq, PF via Modbus-RTU |
| **3** | **Split-Core CT Sensor** | PZEM 100A Split-Core CT | 100A : 50mA secondary ratio, ferrite core | 1 | Non-invasive current sensing clamped around Live line |
| **4** | **Splicing Lever Nuts** | WAGO 221-413 (3-Conductor) | 450V AC, 32A continuous, 24–12 AWG | 2 | Vibration-proof tool-free AC Line & Neutral branching |
| **5** | **Insulated Mains Wiring** | 18 AWG Stranded Copper Wire | 300V/600V, 105°C PVC (Red: Line, Black: N) | 1.5m | High-voltage mains distribution and voltage sensing |
| **6** | **I2C Character LCD Display** | LCD 1602 + PCF8574 I2C Backpack | 16x2 Characters, 5V DC, I2C Bus @ `0x27` | 1 | Physical display for live V/A/W, Wi-Fi IP, and status |
| **7** | **Isolated Power Supply** | Hi-Link HLK-PM01 / Step-Down | 100–240V AC In, 5.0V DC @ 2.0A Out (10W) | 1 | Galvanically isolated 5V rail for ESP32, PZEM, LCD |
| **8** | **Piezo Audio Buzzer** | 5V Passive Piezoelectric Buzzer | 5V DC, 85 dB @ 10cm, 1–2.5 kHz tone | 1 | Acoustic alarm for 800W Caution & 1000W Overload |
| **9** | **Appliance Receptacle** | Philippine NEMA 1-15 / 5-15 Outlet | 250V AC, 10A / 15A rating, heavy-duty brass | 1 | Pass-through socket connecting monitored appliance |
| **10** | **AC Mains Cord & Plug** | Grounded Heavy-Duty AC Plug | 250V AC, 10A rating, rubber jacket | 1 | Mains power supply to 230V residential wall outlet |
| **11** | **Waterproof Enclosure** | IP65 ABS Thermoplastic Box | Flame-retardant ABS, rubber gasket, screws | 1 | Dust, water, and mechanical touch safety enclosure |
| **12** | **Cable Glands** | PG9 / PG11 Nylon Cable Glands | Nylon PA66, EPDM washer, 4–10mm clamp | 2 | Strain-relieved cable ingress and egress |

---

## 3. Electrical Wiring Architecture & Domain Partitioning

```
+========================================================================================+
|                       HIGH-VOLTAGE AC MAINS DOMAIN (230V AC 60Hz)                     |
+========================================================================================+
                                          |
                        +-----------------+-----------------+
                        | 230V AC Mains Plug (Wall Outlet)  |
                        +-----------------+-----------------+
                                          |
                [Live / Line - Red 18 AWG]|  [Neutral - Black 18 AWG]
                                          |  |
               +--------------------------+  +--------------------------+
               |                                                        |
               v                                                        v
      +-------------------+                                    +-------------------+
      | WAGO 221-413 (#1) |                                    | WAGO 221-413 (#2) |
      | Line Distribution |                                    | Neut Distribution |
      +---------+---------+                                    +---------+---------+
       |        |        |                                      |        |        |
       |        |        +--> [AC-DC 5V Converter (L)]          |        |        +--> [AC-DC 5V Converter (N)]
       |        |                                               |        |
       |        +-----------> [PZEM-004T Screw (L)]             |        +-----------> [PZEM-004T Screw (N)]
       |                                                        |
       v                                                        v
    (Through 100A CT) -----------------------------------> [Monitored Appliance Socket]
            |
            | (Magnetic Induction)
            v
     [PZEM-004T CT Port]

========================= OPTICAL ISOLATION BARRIER (PC817) =============================

+========================================================================================+
|                       LOW-VOLTAGE DC LOGIC DOMAIN (5.0V / 3.3V DC)                     |
+========================================================================================+
                                          |
                        +-----------------+-----------------+
                        |  Isolated 5V 2A AC-DC Converter   |
                        +-----------------+-----------------+
                                          |
                        +-----------------+-----------------+
                        | +5V DC Supply Rail                | GND Common Return
                        +--------+--------+                 +--------+--------+
                                 |        |                          |        |
                                 |        v                          |        v
                                 |   +----------------+              |   +----------------+
                                 |   | PZEM-004T VCC  |              |   | PZEM-004T GND  |
                                 |   +----------------+              |   +----------------+
                                 |                                   |
                                 v                                   v
                        +-----------------+                 +-----------------+
                        | I2C LCD 1602 VCC|                 | I2C LCD 1602 GND|
                        +-----------------+                 +-----------------+
                                 |                                   |
                                 v                                   v
                        +-----------------+                 +-----------------+
                        | ESP32 VIN (5V)  |                 | ESP32 GND (0V)  |
                        +--------+--------+                 +--------+--------+
                                 |                                   |
                  +--------------+---------------+                   |
                  | UART2 Serial  | I2C Two-Wire | PWM Alert         |
                  | (9600 Baud)   | (Addr: 0x27) | (GPIO 18)         |
                  v               v              v                   v
            +-----------+   +-----------+  +-------------+     +-------------+
            | PZEM-004T |   | LCD 1602  |  | Piezo Buzzer|     | Common Star |
            | TX2 / RX2 |   | SDA / SCL |  | Signal (+)  |     | Ground (0V) |
            +-----------+   +-----------+  +-------------+     +-------------+
```

---

## 4. Master Pinout & Interconnection Table

| Source Component | Source Pin | Target Component | Target Pin | Wire Gauge & Color | Signal / Voltage | Functional Description |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **AC Mains Cord** | Live (L) Lead | **WAGO 221-413 (#1)** | Terminal 1 | 18 AWG Red | 230V AC 60Hz | Mains phase supply to central Live distribution lever nut |
| **WAGO 221-413 (#1)** | Terminal 2 | **PZEM-004T Module** | Screw Block (L) | 18 AWG Red | 230V AC Phase | AC voltage sensing Live conductor |
| **WAGO 221-413 (#1)** | Terminal 3 | **5V Isolated Supply** | AC Input (L) | 18 AWG Red | 230V AC Phase | Supplies 230V AC Live to isolated power converter |
| **AC Mains Cord** | Neutral (N) Lead | **WAGO 221-413 (#2)** | Terminal 1 | 18 AWG Black | 230V AC Neutral | Mains return to central Neutral distribution lever nut |
| **WAGO 221-413 (#2)** | Terminal 2 | **PZEM-004T Module** | Screw Block (N) | 18 AWG Black | 230V AC Neutral | AC voltage sensing Neutral conductor |
| **WAGO 221-413 (#2)** | Terminal 3 | **5V Isolated Supply** | AC Input (N) | 18 AWG Black | 230V AC Neutral | Supplies 230V AC Neutral to isolated power converter |
| **100A Split-Core CT** | Black Wire (k) | **PZEM-004T Module** | CT Terminal 1 | 22 AWG Twisted | Secondary mA | Current transformer secondary inductive signal |
| **100A Split-Core CT** | White Wire (l) | **PZEM-004T Module** | CT Terminal 2 | 22 AWG Twisted | Secondary mA | Current transformer secondary signal return |
| **5V Isolated Supply** | +5V Output | **ESP32 NodeMCU** | VIN Pin | 22 AWG Red | +5.0V DC | Primary DC supply to ESP32 onboard regulator |
| **5V Isolated Supply** | +5V Output | **PZEM-004T Module** | VCC Pin | 22 AWG Red | +5.0V DC | Powers PZEM optocouplers and serial transceiver |
| **5V Isolated Supply** | +5V Output | **I2C LCD 1602** | VCC Pin | 22 AWG Red | +5.0V DC | Powers HD44780 controller and LED backlight |
| **5V Isolated Supply** | GND Output | **ESP32 NodeMCU** | GND Pin | 22 AWG Black | 0V (DC Common) | Master system ground return plane |
| **5V Isolated Supply** | GND Output | **PZEM-004T Module** | GND Pin | 22 AWG Black | 0V (DC Common) | PZEM logic ground return |
| **5V Isolated Supply** | GND Output | **I2C LCD 1602** | GND Pin | 22 AWG Black | 0V (DC Common) | LCD controller ground return |
| **PZEM-004T Module** | TX (Opto-Isolated)| **ESP32 NodeMCU** | GPIO 16 (RX2) | 24 AWG Yellow | 3.3V/5V Serial | UART2 Data: PZEM sends Modbus-RTU frames to ESP32 |
| **PZEM-004T Module** | RX (Opto-Isolated)| **ESP32 NodeMCU** | GPIO 17 (TX2) | 24 AWG Green | 3.3V/5V Serial | UART2 Data: ESP32 sends polling commands to PZEM |
| **I2C LCD 1602** | SDA Pin | **ESP32 NodeMCU** | GPIO 21 (SDA) | 24 AWG Blue | 3.3V I2C Data | I2C Serial Data Bus communication at address `0x27` |
| **I2C LCD 1602** | SCL Pin | **ESP32 NodeMCU** | GPIO 22 (SCL) | 24 AWG Yellow | 3.3V I2C Clock | I2C Serial Clock Bus synchronization |
| **Passive Buzzer** | Positive (+) | **ESP32 NodeMCU** | GPIO 18 | 24 AWG Purple | PWM Pulse | Acoustic alarm: 800W Caution / 1000W Critical Overload |
| **Passive Buzzer** | Negative (-) | **ESP32 NodeMCU** | GND Pin | 24 AWG Black | 0V (DC Common) | Buzzer ground return |

---

## 5. Step-by-Step Hardware Assembly Runbook

### Phase 1: High-Voltage AC Mains & WAGO Lever-Nut Splicing
1. Strip 50 mm of outer jacket from the AC mains power cord.
2. Strip **exactly 11 mm** of insulation from the Red (Live) and Black (Neutral) conductors. Use the molded 11 mm strip gauge on the rear of the WAGO 221 housing to verify strip length.
3. Open the orange lever of **WAGO 221-413 Nut #1 (Live)**. Insert the stripped mains Red Live conductor fully into Terminal 1 until visible through the clear housing. Push the lever down until it snaps flush. Pull gently to confirm clamp engagement.
4. Prepare two 18 AWG Red jumpers (11 mm strip length). Insert jumper #1 into Terminal 2 (feeding PZEM Line screw) and jumper #2 into Terminal 3 (feeding AC-DC converter AC-L). Snap both levers shut.
5. Repeat for **WAGO 221-413 Nut #2 (Neutral)** using the Black Neutral conductor and two 18 AWG Black jumpers.

### Phase 2: PZEM-004T Metrology & Split-Core CT Clamping
1. Secure the Red jumper from WAGO Nut #1 into PZEM-004T screw terminal `L`.
2. Secure the Black jumper from WAGO Nut #2 into PZEM-004T screw terminal `N`.
3. Unlatch the 100A split-core current transformer.
   > **CRITICAL RULE**: Clamp the CT around **ONLY the single Live (Red) wire** feeding the appliance outlet. Never clamp both Live and Neutral conductors inside the CT—opposing magnetic fields will cancel out and read 0 Amperes.
4. Snap the CT core shut until it clicks. Connect the secondary wires to the PZEM CT terminal block.

### Phase 3: Isolated AC-DC Power Converter & DC Power Rail Distribution
1. Connect AC-L and AC-N from WAGO Nut #1 and Nut #2 to the isolated converter AC input terminals.
2. Route regulated +5.0V DC to ESP32 `VIN`, PZEM `VCC`, and I2C LCD `VCC`.
3. Connect all low-voltage GND lines to a star ground point on ESP32 `GND`.

### Phase 4: PZEM-004T to ESP32 UART2 Interconnection
1. Connect PZEM `TX` to ESP32 `GPIO 16` (`RX2`).
2. Connect PZEM `RX` to ESP32 `GPIO 17` (`TX2`).
3. Modbus-RTU communication runs at 9600 baud, 8 data bits, no parity, 1 stop bit (8-N-1).

### Phase 5: I2C LCD 1602 Display Wiring & Contrast Tuning
1. Connect PCF8574 backpack `SDA` to ESP32 `GPIO 21`.
2. Connect PCF8574 backpack `SCL` to ESP32 `GPIO 22`.
3. Verify the 2-pin backlight jumper is seated.
4. Rotate the blue trimmer potentiometer on the rear of the PCF8574 board until alphanumeric characters appear sharp and crisp against the blue backlight.

### Phase 6: Passive Buzzer Watchdog Integration
1. Connect buzzer positive (+) to ESP32 `GPIO 18`.
2. Connect buzzer negative (-) to digital `GND`.
3. PWM frequency: 1000 Hz pulsed for 800W Caution; 2500 Hz siren for 1000W Critical Overload.

### Phase 7: IP65 ABS Enclosure Packaging
1. Secure high-voltage components (WAGO nuts, PZEM high-voltage side, AC-DC converter) in the bottom compartment.
2. Secure low-voltage electronics (ESP32, LCD, buzzer) in the upper compartment, maintaining at least **15 mm physical clearance** from AC mains terminals.
3. Tighten PG9/PG11 cable glands until internal rubber bushings seal tightly around cables.

---

## 6. I2C LCD 1602 Display Operating State Machine

```
+---------------------------------------------------------------------------------------+
| State 1: Boot & System Initialization                                                 |
| Shows initial firmware loading, FreeRTOS boot, and peripheral checks.                |
+---------------------------------------------------------------------------------------+
| Starting                                                                              |
| WattWatch...                                                                          |
+---------------------------------------------------------------------------------------+

+---------------------------------------------------------------------------------------+
| State 2: Wi-Fi Setup Captive Portal Mode                                              |
| Displayed when Wi-Fi credentials are unset. Directs user to the setup AP.            |
+---------------------------------------------------------------------------------------+
| Wi-Fi setup                                                                           |
| WattWatch-Setup                                                                       |
+---------------------------------------------------------------------------------------+

+---------------------------------------------------------------------------------------+
| State 3: Autonomous Offline Monitoring Mode                                          |
| Activated after 60s blackout grace period. Operates fully offline without Wi-Fi.      |
+---------------------------------------------------------------------------------------+
| V: 228.4V [Off]                                                                       |
| 0.58A    132.5W                                                                       |
+---------------------------------------------------------------------------------------+

+---------------------------------------------------------------------------------------+
| State 4: Online Ready / Awaiting User Direct Account Pairing                          |
| Connected to Wi-Fi, waiting for 1-Click Direct Pairing in the web app.                |
+---------------------------------------------------------------------------------------+
| WattWatch Ready                                                                       |
| ID:smart-wire-01                                                                      |
+---------------------------------------------------------------------------------------+

+---------------------------------------------------------------------------------------+
| State 5: Cloud Active Synchronized Telemetry Mode                                     |
| Normal paired operation. 2-second cloud telemetry sync to Supabase.                  |
+---------------------------------------------------------------------------------------+
| V: 230.1V [Cld]                                                                       |
| 1.25A    287.0W                                                                       |
+---------------------------------------------------------------------------------------+

+---------------------------------------------------------------------------------------+
| State 6: Metrology Sensor Diagnostic Fault State                                      |
| Displayed when PZEM returns NaN or UART communication fails.                          |
+---------------------------------------------------------------------------------------+
| PZEM not detect                                                                       |
| Check wiring                                                                          |
+---------------------------------------------------------------------------------------+
```

---

## 7. Electrical Safety, Code Compliance & Thermal Standards

- **Philippine Electrical Code (PEC Part 1)**: Conductor ampacity of 18 AWG copper (10A continuous / 2300W @ 230V) safely exceeds the 1000W maximum system safety threshold.
- **WAGO CAGE CLAMP Technology**: Gas-tight, spring-loaded clamping provides constant contact pressure regardless of temperature cycling or mechanical vibration.
- **Optical Isolation (IEC 61010-1)**: 3000V AC dielectric isolation between high-voltage AC mains and low-voltage digital processing protects human users and computer USB ports.
- **Edge Watchdog Safety Alarms**:
  - **800W Caution Threshold**: Intermittent pulsed audio chirp (1.0 kHz, 150 ms pulse every 1.0s).
  - **1000W Critical Overload**: Continuous 2.5 kHz emergency siren.

---

## 8. Hardware Acceptance Testing & Diagnostic Checklist

| Test Phase | Procedure | Nominal Pass Condition | Corrective Action If Failed |
| :--- | :--- | :--- | :--- |
| **1. Cold Continuity** | Measure DC resistance between Line and Neutral with DMM while unplugged | Open circuit (> 10 MΩ) | Check for shorted strands in WAGO splices or AC-DC converter input |
| **2. Isolation Test** | Measure DC resistance between AC Line and ESP32 GND / USB shell | Infinite resistance (Open circuit) | Immediate stop. Inspect optical isolation barrier on PZEM and converter |
| **3. WAGO Conductor Check** | Visually verify 11 mm strip seating through transparent WAGO case | Zero bare copper exposed outside housing | Re-strip wire to 11 mm and re-clamp lever |
| **4. CT Clamp Check** | Verify CT is clamped around ONLY the single Red Line wire | Single conductor enclosed; latch snapped | Unclamp and remove Neutral wire if enclosed together |
| **5. USB Logic Pre-Test** | Power via Micro-USB with AC mains unplugged | ESP32 boots; LCD backlight illuminates | Adjust PCF8574 contrast potentiometer if text is not visible |
| **6. AC Mains Test** | Plug into 230V outlet with no load connected | LCD shows ~230V, 0.00A, 0.0W | If 'PZEM not detect', verify GPIO16 (RX2) and GPIO17 (TX2) wiring |
| **7. Calibration Load** | Connect known 60W bulb or fan | Measured power within ±1.5% of reference meter | Run 10-second zero-load baseline subtraction in web dashboard |
"""
    out_md = os.path.join(HARDWARE_DIR, "HARDWARE_SPECIFICATIONS_AND_WIRING.md")
    with open(out_md, "w", encoding="utf-8") as f:
        f.write(md_content)
    print(f"Successfully generated: {out_md}")

    # Generate README.md
    readme_content = """# WattWatch Hardware Documentation

This folder contains the complete engineering documentation, bill of materials (BOM), pinout configurations, and wiring runbooks for the physical **WattWatch Smart Electricity Meter** prototype (Hardware Revision 2.0).

## Available Documents

1. **[`WattWatch_Hardware_Specification_and_Wiring_Guide.docx`](WattWatch_Hardware_Specification_and_Wiring_Guide.docx)**
   - Official publication-formatted Microsoft Word document with styled tables, metadata headers, and complete wiring schematics. Ready for submission or printing.
2. **[`HARDWARE_SPECIFICATIONS_AND_WIRING.md`](HARDWARE_SPECIFICATIONS_AND_WIRING.md)**
   - Full GitHub Flavored Markdown version for immediate reading in the repository, VS Code, or web browsers.

## Key Hardware Specifications (Rev 2.0)

- **Microcontroller**: Espressif ESP32 NodeMCU-32S (Dual-Core 240 MHz, 4MB Flash)
- **Metrology Front-End**: Peacefair PZEM-004T v3.0 (True-RMS, Optically Isolated UART)
- **Current Sensor**: 100A Split-Core Current Transformer (Clamped on Live Line only)
- **Mains Splicing**: Genuine WAGO 221-413 3-Conductor Lever Nuts (450V, 32A, CAGE CLAMP)
- **Mains Wiring**: 18 AWG Stranded Copper (Red = Live/Line, Black = Neutral)
- **Display**: I2C LCD 1602 Character Display (16x2 characters, PCF8574 backpack @ `0x27`, GPIO21/22)
- **Power Supply**: Isolated 5V 2A AC-DC Step-Down Converter (3000V AC galvanic isolation)
- **Acoustic Watchdog**: 5V Passive Piezo Buzzer on GPIO18 (800W Caution / 1000W Critical Overload)
- **Enclosure**: IP65 Waterproof ABS Plastic Box with PG9/PG11 cable glands
"""
    out_readme = os.path.join(HARDWARE_DIR, "README.md")
    with open(out_readme, "w", encoding="utf-8") as f:
        f.write(readme_content)
    print(f"Successfully generated: {out_readme}")

if __name__ == "__main__":
    generate_docx()
    generate_markdown_docs()
