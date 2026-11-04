# Appendix I – System Implementation Plan

**Project Title:** WattWatch: An IoT-Based Electrical Energy Monitoring and Appliance-Level Consumption Awareness System  
**Institution:** Saint Joseph College | College of Computer Studies (BSIT)  

---

## 1. Overview and Deployment Objectives

This implementation plan provides structured standard operating procedures for deploying, configuring, testing, and maintaining the **WattWatch** system in residential and institutional environments. The plan ensures electrical safety, data integrity, and optimal user adoption.

---

## 2. Hardware Deployment and Safety Procedures

### 2.1 Environmental and Placement Criteria
* The WattWatch monitoring unit must be positioned on a dry, stable surface adjacent to the monitored electrical wall outlet.
* Operating temperature should remain within $10^\circ\text{C}$ to $40^\circ\text{C}$, away from direct sunlight, liquids, or high-humidity bathroom areas.
* The monitoring rig should be situated within 20 meters of the home Wi-Fi access point to maintain high signal strength ($RSSI > -75\text{dBm}$).

### 2.2 Electrical Safety & Installation Checklist
1. **Zero-Power Inspection**: Ensure the power switch is OFF and the wall plug is disconnected before inspecting internal terminals.
2. **Current Transformer (CT) Orientation**: Ensure the primary live conductor passes cleanly through the center of the CT toroid coil without pinching or insulation abrasion.
3. **High-Voltage Enclosure Seal**: Verify that all 220V AC screw terminals are tightened to 0.5 N·m torque and enclosed within the flame-retardant casing before plugging into AC mains.

---

## 3. Software Setup and Cloud Provisioning

### 3.1 Cloud Database Initialization
1. Navigate to the Supabase SQL Editor for your project instance.
2. Execute the schema migration script (`supabase/schema.sql`) to initialize all tables (`devices`, `device_owners`, `user_devices`, `user_settings`, `user_calibrations`, `user_history`, `user_sessions`) and Row-Level Security policies.
3. Verify that Realtime replication is enabled for the `devices` and `user_devices` tables.

### 3.2 Permanent Key Provisioning
1. Run the key generator: `npm run provision`.
2. Flash the generated `DEVICE_API_KEY` into `firmware/smart_meter/secrets.h`.
3. Confirm that the corresponding SHA-256 hash digest is present in the `public.devices` table.

---

## 4. End-to-End Testing and Verification SOP

1. **Power-On Verification**:
   - Plug the WattWatch unit into AC mains.
   - Confirm that the SSD1306 OLED illuminates within 2 seconds.
2. **Fast-Boot & Local Mode Check**:
   - Verify that the OLED displays `Connecting Wi-Fi... (Timeout: 8s)`.
   - If Wi-Fi connects, confirm that the local IP address appears (`192.168.x.x`).
   - If Wi-Fi is unavailable, verify that the OLED displays `[Offline]` and renders live voltage and baseline wattage.
3. **Device Pairing Verification**:
   - Note the 6-digit PIN on the OLED (e.g., `Pair PIN: 123456`).
   - Open the web dashboard on a smartphone or computer, log in via Supabase Auth, and enter the PIN in the pairing modal.
   - Confirm that the pairing modal confirms successful 24-hour lease acquisition.
4. **Preflight Zero-Load Baseline Subtraction**:
   - Ensure no appliance is plugged into the monitored socket.
   - Open the Baseline Calibration modal and run a 10-second test.
   - Verify that the baseline power ($1.8\text{--}2.5\text{W}$) is recorded and saved to user settings.
5. **Appliance Calibration and Active Monitoring**:
   - Plug an appliance (e.g., stand fan) into the monitored socket.
   - Execute an appliance calibration run. Confirm that net wattage ($P_{\text{corrected}}$) accurately subtracts the baseline.
   - Turn the appliance on and off during daily monitoring to verify that the NILM active load badge dynamically appears and disappears within $\pm 15\%$ tolerance.

---

## 5. Training and User Orientation

A brief 10-minute orientation is recommended for household users:
* **Reading the Dashboard**: Explain the distinction between measured power (live Watts) and projected cost (monthly Pesos based on assumed hours).
* **Interpreting Budget Warnings**:
  - *Emerald Progress Bar*: Usage is well within budget ($<80\%$).
  - *Amber Progress Bar*: Approaching monthly spending target ($80\%\text{--}100\%$).
  - *Red Alert Banner*: Target budget has been exceeded ($>100\%$).
* **Generating PDF Reports**: Demonstrate how to navigate to the Analysis tab and click "Print Summary" to save monthly energy records.

---

## 6. Preventive Maintenance and Troubleshooting Schedule

| Component | Maintenance Task | Frequency | Action / Standard |
|---|---|---|---|
| **Enclosure & Terminals** | Visual inspection for heat discoloration, dust accumulation, or loose cords | Quarterly | Clean dust with dry brush; re-tighten terminals if loose. |
| **PZEM Sensor** | Cross-check voltage and power against a trusted reference meter | Semi-Annually | Re-run acceptance test report protocol (`acceptance-test-report.md`). |
| **Firmware & Wi-Fi** | Verify NTP time synchronization and non-blocking reconnect | As needed | Cycle power or reconfigure Wi-Fi via `WattWatch-Setup` portal. |
| **Cloud Leases** | Verify that `public.device_owners` active leases refresh properly | Monthly | Confirm client 15-minute keep-alive heartbeat in browser console. |
| **Database Backups** | Export appliance profiles (`user_devices`) and history (`user_history`) | Monthly | Download CSV backup via the web dashboard. |
