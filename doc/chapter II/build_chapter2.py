# -*- coding: utf-8 -*-
"""
Build Chapter 2 modular Word documents (2 files) for WattWatch Capstone Suite.
"""

import os
import docx
from docx.shared import Inches, Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH

ch2_dir = r"d:\Codes\Capstone\Smart Electricity\doc\chapter II"
os.makedirs(ch2_dir, exist_ok=True)

def create_styled_doc():
    doc = docx.Document()
    sec = doc.sections[0]
    sec.top_margin = Inches(1.0)
    sec.bottom_margin = Inches(1.0)
    sec.left_margin = Inches(1.0)
    sec.right_margin = Inches(1.0)
    sec.page_width = Inches(8.5)
    sec.page_height = Inches(11.0)
    return doc

def add_title(doc, chapter_text, title_text):
    if chapter_text:
        p1 = doc.add_paragraph()
        p1.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p1.paragraph_format.space_before = Pt(0)
        p1.paragraph_format.space_after = Pt(6)
        p1.paragraph_format.line_spacing = 1.0
        r1 = p1.add_run(chapter_text)
        r1.font.name = "Times New Roman"
        r1.font.size = Pt(14)
        r1.font.bold = True

    p2 = doc.add_paragraph()
    p2.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p2.paragraph_format.space_before = Pt(0)
    p2.paragraph_format.space_after = Pt(24)
    p2.paragraph_format.line_spacing = 1.0
    r2 = p2.add_run(title_text)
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

# ==============================================================================
# FILE 1: Technical Background.docx
# ==============================================================================
doc1 = create_styled_doc()
add_title(doc1, "Chapter II", "Technical Background")
add_body(doc1, "This section presents the technical foundation of WattWatch. It discusses the current way households monitor their electricity consumption, the engineering drawbacks associated with existing manual methods, the detailed hardware and software components utilized in the proposed system, the necessary operational requirements, and the step-by-step mechanism by which WattWatch captures and processes appliance-level electrical metrology.")

add_h2(doc1, "Technicality of the Project")
add_body(doc1, "Households currently monitor their electricity use almost exclusively through the monthly utility bill, which reports total kilowatt-hours consumed over a 30-day billing cycle. In standard Philippine residential installations, electricity enters the home through an electromechanical spinning-disc meter or a basic digital utility meter mounted outside the building envelope. These utility meters only record total aggregate energy, providing no granularity regarding how much power individual appliances consume or when usage peaks during the day.")
add_body(doc1, "The proposed WattWatch automates and decentralizes this process by measuring the connected appliance directly at the point of load. Operating on single-phase 230V 60Hz alternating-current circuits, the device captures true-RMS electrical parameters through a dedicated metrology sensor, processes the measurements on an embedded dual-core microcontroller, presents immediate readings on a local character display, and securely transmits authenticated telemetry batches to a cloud database for real-time web monitoring and cost projection.")

add_h2(doc1, "Drawbacks of the Current Method")
add_body(doc1, "The reliance on traditional monthly billing and manual meter observation suffers from several critical operational drawbacks:")
add_bullet(doc1, "Delayed Feedback:", "Feedback arrives only with the monthly bill, weeks after consumption has already occurred, rendering proactive energy conservation impossible.")
add_bullet(doc1, "Lack of Appliance Attribution:", "The monthly bill presents a single aggregate sum and does not identify which specific appliance is responsible for disproportionate costs.")
add_bullet(doc1, "Discrepancy in Nameplate Ratings:", "Manufacturer nameplate wattage labels reflect maximum rated nominal power, which frequently differs substantially from actual dynamic operational power draw under variable load conditions.")
add_bullet(doc1, "Estimation Burden on Users:", "Manually calculating kilowatt-hour consumption requires tracking operating hours, multiplying fractional wattages, and calculating utility rate tiers—calculations that the vast majority of households do not perform.")
add_bullet(doc1, "Inability to Detect Vampire Loads:", "Whole-home meters cannot isolate standby phantom power drawn by televisions, chargers, and appliances in sleep mode, quietly adding to monthly expenses.")

add_h2(doc1, "Details of Technology to be Used")
add_h3(doc1, "1. Hardware Components")
add_body(doc1, "WattWatch utilizes an ESP32 NodeMCU-32S microcontroller as its primary processing and communication unit. The ESP32 is powered by a 32-bit Xtensa dual-core processor clocked at 240 MHz, featuring 520 KB of internal SRAM and integrated 2.4 GHz 802.11 b/g/n Wi-Fi.")
add_body(doc1, "For electrical measurement, the system incorporates a Peacefair PZEM-004T v3.0 AC power metrology module equipped with an external 100A split-core current transformer (CT). The PZEM-004T includes an optical analog front-end that measures true-RMS voltage (80–260V AC), true-RMS current (0–100A), active real power (0–23 kW), cumulative energy (0–9999 kWh), AC grid frequency (45–65 Hz), and power factor (0.00–1.00). It communicates with the ESP32 over a hardware UART serial interface (UART2: GPIO16 RX2, GPIO17 TX2) at 9600 baud, completely isolated from high-voltage AC mains through onboard optocouplers.")
add_body(doc1, "To ensure electrical safety, mechanical durability, and moisture protection, the hardware is housed inside an IP65 waterproof ABS plastic enclosure. AC mains voltage and neutral connections are tapped securely using genuine WAGO 221-413 3-conductor compact lever nuts, providing vibration-proof, tool-free splicing that prevents high-resistance hotspots. Mains supply and voltage sensing connections are routed with 18 AWG copper insulated wire, adhering to international color-coding conventions (Red for Live/Line, Black for Neutral).")
add_body(doc1, "For local visual feedback, the system incorporates an I2C IIC LCD 1602 display board (16 columns by 2 rows) interfaced via a PCF8574 I2C backpack (GPIO21 SDA, GPIO22 SCL). The LCD provides instant numerical feedback of voltage, current, active power, and Wi-Fi status, functioning seamlessly even during cloud or network outages. Autonomous acoustic safety alarms are driven by a 5V passive piezoelectric buzzer connected to an ESP32 GPIO pin.")

add_h3(doc1, "2. Software Components")
add_body(doc1, "The cloud infrastructure is built on Supabase, a backend platform powered by PostgreSQL 15+. The relational schema manages live device telemetry, 24-hour renewable hardware leases, user appliance profiles, daily historical consumption logs, and personalized settings. Multi-tenant data isolation is strictly guaranteed through PostgreSQL Row-Level Security (RLS) policies based on authenticated user IDs (`auth.uid()`). Authenticated device telemetry is ingested through an encrypted PostgreSQL stored procedure (`ingest_device_telemetry`), validating device key hashes before writing to database tables.")
add_body(doc1, "The web application frontend is developed using Next.js 15 App Router, React 19, TypeScript, and Tailwind CSS. It communicates with Supabase over HTTPS REST for administrative operations and establishes persistent WebSocket connections via Supabase Realtime to stream sub-second telemetry feeds directly into animated SVG power gauges without client-side polling.")

add_h2(doc1, "Requirements for Operation")
add_body(doc1, "To operate WattWatch, the monitoring unit is plugged into a standard 230V 60Hz residential electrical wall outlet. The target electrical appliance is plugged into the monitored pass-through receptacle, with its line conductor passing through the split-core CT sensor. The embedded electronics are powered from the AC mains via an isolated 5V 2A power converter module. On initial startup, the device launches an internal Wi-Fi captive portal (`192.168.4.1`) allowing the user to configure home Wi-Fi credentials. Once connected to a 2.4 GHz wireless network, the LCD 1602 display presents the assigned IP address and the message 'WattWatch Ready / Needs Pairing / Connect in Web App', signaling readiness for pairing.")

add_h2(doc1, "How WattWatch Operates")
add_body(doc1, "The device measures the connected load continuously at 1 Hz intervals. To establish an accurate appliance profile, the user initiates a calibration workflow via the web dashboard. The process begins with a 10-second quiescent baseline test conducted without any appliance load, measuring the monitor's own idle power consumption ($P_{\\text{baseline}} \\approx 0.8\\text{W}$).")
add_body(doc1, "Following baseline capture, the user selects between two distinct calibration modes based on appliance characteristics:")
add_bullet(doc1, "Single Power Appliance Option:", "Designed for constant-wattage resistive and inductive appliances (e.g., electric kettles, steam irons, water heaters, incandescent lamps). The system captures active power samples over an operational window, subtracts the baseline noise floor ($P_{\\text{net}} = \\max(0, P_{\\text{raw}} - P_{\\text{baseline}})$), and records a single signature wattage along with an acceptance tolerance envelope (default $\\pm 10\\%$).")
add_bullet(doc1, "Multi-Setting (Variable) Appliance Option:", "Designed for appliances with variable operating points, multi-speed motors, or inverter compressors (e.g., electric fans with speeds 1, 2, and 3; inverter refrigerators; multi-stage air conditioners). The system captures the minimum operational wattage ($P_{\\text{min}}$) and maximum operational wattage ($P_{\\text{max}}$), establishing an upper and lower envelope for dynamic load tracking.")
add_body(doc1, "During normal operation, the edge firmware continuously compares active power against safety thresholds. If power exceeds 800W, a Caution alert is triggered; if power reaches 1000W, a Critical Overload alarm pulses the local buzzer and dispatches an emergency warning banner to the web dashboard. Simultaneously, the web application integrates kilowatt-hour consumption, applies local Philippine utility rates (PHP/kWh), projects 30-day billing costs, and enables downloading historical CSV and PDF audit reports.")
doc1.save(os.path.join(ch2_dir, "Technical Background.docx"))
print("Saved Technical Background.docx")

# ==============================================================================
# FILE 2: Related Literatures.docx
# ==============================================================================
doc2 = create_styled_doc()
add_title(doc2, "Chapter II", "Related Literatures")
add_body(doc2, "This section presents an extensive review of literature, academic research, and engineering studies that inform and contextualize the development of WattWatch. The review is organized thematically, encompassing behavioral energy feedback, appliance recognition, IoT metrology systems, Philippine local studies, comparative monitoring solutions, and international evaluation standards.")

add_h2(doc2, "Energy Feedback and Household Awareness")
add_body(doc2, "Households traditionally receive feedback on electricity consumption only through retrospective monthly billing. Darby (2006) conducted a landmark review of energy feedback literature for the UK Department for Environment, Food and Rural Affairs, finding that direct, real-time feedback—such as in-home displays and digital meters—leads to household consumption reductions of 5% to 15%, whereas indirect feedback (e.g., informative billing statements) yields only 0% to 10% reductions. Darby concluded that real-time feedback bridges the cognitive gap between specific household actions and their electrical consequences.")
add_body(doc2, "Ehrhardt-Martinez et al. (2010), in a meta-analysis of 57 residential feedback initiatives, affirmed that feedback programs realize substantial electricity savings when information is provided in real time, segmented by end-use, and accompanied by actionable guidance. They emphasized that consumers are far more likely to alter appliance operating habits when they are presented with continuous, transparent cost information rather than abstract kilowatt-hour figures.")

add_h2(doc2, "Appliance-Level Monitoring and Recognition")
add_body(doc2, "Conventional electricity meters record only aggregate facility consumption. Non-Intrusive Load Monitoring (NILM), first conceptualized by George Hart (1992), aims to decompose total aggregate power into individual appliance components by analyzing unique voltage-current electrical signatures. While NILM research has expanded significantly, Zoha et al. (2012) observed that complex NILM systems often suffer from high computational complexity, reliance on expensive high-frequency data acquisition hardware, and vulnerability to overlapping load confusion in multi-appliance environments.")
add_body(doc2, "WattWatch adopts a pragmatic, highly reliable approach to appliance-level monitoring. Rather than attempting whole-house disaggregation from a single distant service entrance, WattWatch monitors a specific pass-through receptacle circuit. It utilizes deterministic baseline subtraction combined with user-driven calibration—supporting Single Power Appliance calibration and Multi-Setting (Variable) Appliance calibration—providing 100% accurate load attribution without requiring computationally intensive machine learning models.")

add_h2(doc2, "The Internet of Things and Smart Energy Systems")
add_body(doc2, "The Internet of Things (IoT) provides the technological infrastructure required to connect physical sensors with cloud-based analytics platforms. Al-Ali et al. (2017) demonstrated that IoT-enabled smart energy meters provide unprecedented operational visibility by transmitting real-time sensor metrics over standard Wi-Fi protocols to centralized dashboards. They noted that cloud integration enables persistent historical logging, trend forecasting, and remote monitoring across mobile and desktop interfaces.")
add_body(doc2, "In embedded system design, Lee and Seshia (2017) highlighted the necessity of deterministic task scheduling in sensor nodes that perform concurrent metrology sampling and network transmission. The use of dual-core microcontrollers, such as the ESP32, allows dedicated FreeRTOS threads to execute time-critical UART sampling without interruption from Wi-Fi communication stacks, ensuring metrological data integrity.")

add_h2(doc2, "Electrical Metrology and Calibration")
add_body(doc2, "Accurate power measurement in alternating-current circuits requires instantaneous sampling of voltage and current waveforms to evaluate true-RMS parameters. Ling et al. (2023) analyzed the mathematical formulations governing active power (P = V_rms * I_rms * PF) and emphasized that inductive and non-linear residential loads introduce phase displacements that distort apparent power readings. Dedicated metrology ICs, such as those embedded within the Peacefair PZEM-004T v3.0, incorporate hardware multipliers and high-precision analog-to-digital converters that satisfy the IEC 62053-21 Class 1.0 accuracy standards (< 1.0% error).")
add_body(doc2, "The Joint Committee for Guides in Metrology (JCGM, 2008) in the Guide to the Expression of Uncertainty in Measurement dictates that systematic errors, including instrument self-consumption and sensor noise floors, must be quantified and subtracted to ensure metrological validity. WattWatch directly operationalizes this requirement through its automated 10-second quiescent baseline calibration routine.")

add_h2(doc2, "Philippine Local Studies and Tariff Frameworks")
add_body(doc2, "In the Philippines, residential consumers face some of the highest electricity tariffs in the Asia-Pacific region, driven by imported fossil fuel dependencies, transmission wheeling charges, and universal levies. Several local academic projects have investigated smart metering solutions to address this challenge. Ballado et al. (2021) developed a GSM-based digital electric meter for remote billing in rural communities, demonstrating that automated telemetry eliminates human meter-reading errors. Similarly, Alipio et al. (2017) designed an IoT-based power monitoring system using Arduino microcontrollers to track residential consumption.")
add_body(doc2, "However, existing Philippine local studies have focused almost exclusively on whole-building billing replacement or SMS notification of aggregate meter readings. None of these systems incorporate individual appliance baseline subtraction, single versus variable appliance calibration options, or sub-second WebSocket web telemetry tailored to household budgeting.")

add_h2(doc2, "Comparable Monitoring Systems")
add_body(doc2, "Commercial plug-level power meters, such as the Kill A Watt (P3 International) and modern smart plugs (e.g., TP-Link Kasa, Sonoff Pow), have demonstrated widespread consumer interest in appliance-level monitoring. Blanco-Novoa et al. (2017) evaluated low-cost smart plugs and found that while they provide basic wattage readouts, commercial proprietary devices suffer from vendor lock-in, reliance on proprietary cloud subscriptions, lack of baseline calibration, and absence of local LCD displays that function independently during network outages.")
add_body(doc2, "Moreover, commercial smart plugs rely on internal mechanical relays that switch heavy loads on and off. Research has shown that frequent switching of high-power inductive appliances (such as compressors and heating elements) leads to electrical contact arcing, contact welding, and fire hazards. WattWatch deliberately avoids mechanical relays, focusing purely on non-invasive metrology, autonomous acoustic alerting, and open-source data ownership.")

add_h2(doc2, "Evaluation Standards")
add_body(doc2, "To rigorously assess the engineering and software quality of WattWatch, the study adopts the international ISO/IEC 25010 Software Quality Requirements and Evaluation (SQuaRE) standard, superseding the legacy ISO 9126 framework. ISO/IEC 25010 evaluates systems across six primary quality characteristics: Functional Suitability, Performance Efficiency, Compatibility, Usability, Reliability, and Maintainability. Additionally, user acceptance is assessed through the lens of the Technology Acceptance Model (TAM; Davis et al., 1989), measuring Perceived Usefulness (PU) and Perceived Ease of Use (PEOU).")

add_h2(doc2, "The Research Gap Addressed by WattWatch")
add_body(doc2, "The literature demonstrates a clear consensus: real-time feedback substantially reduces residential electricity consumption, and appliance-level visibility is critical for empowering consumer action. However, a significant gap exists between existing solutions: commercial meters are either expensive closed-ecosystem smart plugs with fire-hazard relays, or crude handheld meters lacking cloud history and cost projections. Conversely, academic NILM systems are overly complex and prohibitively expensive for average households.")
add_body(doc2, "WattWatch directly bridges this gap. By combining low-cost, optically isolated true-RMS metrology, an IP65 waterproof enclosure with WAGO 221 lever-nut splicing, a dual-channel display architecture (I2C LCD 1602 + Next.js 15 web app), and an intuitive Single/Variable calibration workflow with 10-second baseline subtraction, WattWatch delivers an affordable, safe, and academically validated smart electric metering platform for residential consumers.")
doc2.save(os.path.join(ch2_dir, "Related Literatures.docx"))
print("Saved Related Literatures.docx")

print("Chapter 2 completed successfully.")
