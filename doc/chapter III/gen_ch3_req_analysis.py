# -*- coding: utf-8 -*-
"""
Generate Chapter 3 - Requirements Analysis.docx
Modeled strictly on the approved senior thesis (CAPSTONE-GRAND_FINALE.pdf pages 55-57).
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

add_title(doc, "Chapter III", "Requirements Analysis")

add_body(doc, "Before developing the WattWatch Smart Electricity Monitoring System, the proponents conducted a comprehensive requirements analysis to understand the practical challenges faced by residential electricity consumers in Southern Leyte and the severe limitations of their current energy monitoring practices. This analysis is essential to ensure that the proposed system addresses real-world operational problems, aligns with local electrical infrastructure, and provides genuine budgeting and safety value to households.")

add_h2(doc, "1. The Current System Function")
add_body(doc, "To rigorously analyze the current situation, the proponents examined the existing workflow of electricity monitoring through the classic journalistic framework of Who, What, Where, When, and How:")

add_h3(doc, "Who")
add_body(doc, "Electricity monitoring at present is carried out primarily by household heads, residential tenants, boarding house occupants, and small-scale business owners, alongside authorized utility meter readers dispatched monthly by distribution cooperatives such as the Southern Leyte Electric Cooperative (SOLECO). These household consumers are responsible for paying monthly utility bills and attempting to keep household expenditures within their monthly income, but possess no technical instrumentation to monitor daily energy draw.")

add_h3(doc, "What")
add_body(doc, "The key activity involves passive reliance on post-billing monthly electric bills and occasional manual inspection of the mechanical spinning-disc or basic digital LCD utility meter mounted on the exterior post of the house. Household members engage in uncalibrated guesswork regarding which appliances use the most electricity, often relying on nominal manufacturer wattage labels that fail to reflect actual dynamic operating power or standby phantom draws.")

add_h3(doc, "Where")
add_body(doc, "Monitoring occurs within residential dwellings, rental units, and micro-enterprises in Southern Leyte, where single-phase 230V 60Hz alternating-current circuits supply various household loads. Physical observation takes place either at the outdoor service entrance meter or at individual wall receptacles where high-draw appliances—such as electric kettles, refrigerators, air conditioners, and electric irons—are connected.")

add_h3(doc, "When")
add_body(doc, "There is currently no continuous, real-time monitoring in place. Information is received only once per month, typically 25 to 30 days after electricity has already been consumed, when the physical paper bill is hand-delivered or an SMS billing notification is received. Manual meter checks occur only sporadically or irregularly, usually after a resident experiences 'bill shock' from an unexpectedly high monthly statement.")

add_h3(doc, "How")
add_body(doc, "At present, utility meter readers manually record the cumulative kilowatt-hour index from the outdoor meter once a month. The utility calculates the bill by subtracting the previous month's reading and applying the current tariff rate (often exceeding PHP 11.00 to PHP 12.00 per kWh). When consumers attempt to reduce costs, they do so retrospectively by arbitrarily unplugging appliances or restricting usage based on intuition, without any empirical feedback to verify whether their actions are effective.")

add_h2(doc, "2. Why Target Users Use the Current System")
add_body(doc, "Residential consumers and small-scale business operators continue to rely on the traditional monthly billing method primarily because no accessible, affordable, and easy-to-use alternative has been available in the local market. While commercial smart plugs exist in e-commerce channels, they are predominantly designed for 120V foreign markets, rely on proprietary closed clouds, feature internal mechanical relays that present fire hazards under heavy inductive loads, and lack local character displays.")
add_body(doc, "Furthermore, unfamiliarity with complex sub-metering hardware and the high cost of industrial power analyzers have reinforced consumer inertia. Traditional manual billing remains the status quo simply because it is familiar and established by the utility provider. However, because this method provides zero real-time visibility and no appliance-level breakdown, consumers remain permanently vulnerable to unexpected expenses, unmitigated electrical overloads, and vampire energy waste—demonstrating a clear and urgent necessity for an accessible, edge-calibrated smart electricity monitoring system like WattWatch.")

out_path = os.path.join(ch3_dir, "Requirements Analysis.docx")
doc.save(out_path)
print("Saved Requirements Analysis.docx")
