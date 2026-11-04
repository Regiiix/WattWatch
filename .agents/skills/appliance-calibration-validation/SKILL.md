---
name: appliance-calibration-validation
description: >-
  Standard operating procedure for calibrating appliances, subtracting the ESP32 baseline,
  and conducting reference-meter comparative validation. Use when conducting experimental trials,
  collecting thesis data, or updating docs/capstone/acceptance-test-report.md.
---

# Appliance Calibration & Validation SOP

This skill defines the standardized protocol for calibrating monitored electrical loads and gathering thesis-grade validation data against a certified reference power meter (e.g., Kill-A-Watt or professional digital wattmeter).

## Calibration Workflow

### 1. ESP32 Idle Baseline Measurement
The ESP32 microcontroller, OLED display, and power supply consume power (~0.5 W to 1.5 W) while operating on the extension circuit. This must be measured and subtracted to isolate the appliance's true draw.
1. Unplug the target appliance from the monitored outlet.
2. Ensure only the ESP32 and meter electronics are powered.
3. In the dashboard (**My Appliances > Add Appliance**), click **Measure ESP32 Baseline**.
4. Allow the 10-second baseline collection to complete.
5. The dashboard records $P_{\text{baseline}}$ and saves it in the calibration session.

### 2. Appliance Load Testing
1. Plug the appliance into the monitored outlet and power it on.
2. Select the appropriate test profile:
   - **Constant Load (10 seconds)**: For resistive or stable loads (incandescent bulbs, electric kettles, resistive heaters, phone chargers).
   - **Variable Load (30–60 seconds)**: For inductive or multi-state appliances (refrigerators during compressor run, electric fans across speed settings, televisions, washing machines).
3. The dashboard collects sample readings and computes:
   $$P_{\text{measured\_avg}} = \frac{1}{N} \sum_{i=1}^{N} P_i$$
4. The true appliance wattage is calculated:
   $$P_{\text{appliance}} = \max(0, P_{\text{measured\_avg}} - P_{\text{baseline}})$$

### 3. Usage & Cost Estimation Formula
Monthly projections are calculated as:
$$\text{Monthly kWh} = \frac{P_{\text{appliance}} \times \text{Hours/Day} \times 30}{1000}$$
$$\text{Monthly Cost (₱)} = \text{Monthly kWh} \times \text{Electricity Rate (₱/kWh)}$$

> [!IMPORTANT]
> Projections are approximations based on user-stated typical daily hours and a confirmed electricity tariff. They are not utility bills and should be documented as projections.

## Reference Meter Comparative Validation

To evaluate sensor accuracy for capstone Chapter 4:
1. Place the certified reference power meter in series with the WattWatch extension cord.
2. Record steady-state power across multiple load tiers (e.g., Low: < 50W, Medium: 100W–500W, High: > 1000W).
3. Record three trials per load tier and calculate relative percentage error:
   $$\text{Error (\%)} = \frac{|P_{\text{WattWatch}} - P_{\text{Reference}}|}{P_{\text{Reference}}} \times 100\%$$
4. Record all experimental results in [docs/capstone/acceptance-test-report.md](../../docs/capstone/acceptance-test-report.md).
