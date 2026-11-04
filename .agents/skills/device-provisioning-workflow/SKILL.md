---
name: device-provisioning-workflow
description: >-
  Procedures for generating permanent Supabase device credentials and provisioning physical WattWatch ESP32 devices.
  Use when registering a new device, cycling hardware keys, or running npm run provision.
---

# Device Provisioning & Permanent Key Management (Supabase Edition)

This skill covers the generation and lifecycle management of permanent device-level authentication keys for WattWatch ESP32 devices communicating with Supabase PostgreSQL via RPC.

## Overview

WattWatch hardware does not use short-lived tokens or user credentials. Instead, each physical device receives a permanent, cryptographically generated `DEVICE_API_KEY`:
- The raw key is stored only in the microcontroller firmware header (`firmware/smart_meter/secrets.h`).
- Only the SHA-256 hash (`device_key_hash`) is stored in Supabase (`public.devices`).
- The ESP32 authenticates directly via the `SECURITY DEFINER` RPC `public.ingest_device_telemetry`.
- **Zero 1-Hour Expiration**: The key remains valid indefinitely through power outages and network changes.

## Step-by-Step Provisioning Procedure

1. **Environment Configuration**:
   - Ensure `.env.local` contains `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

2. **Run Provisioning Script**:
   Execute the root npm script:
   ```bash
   npm run provision
   ```
   Or rotate the key and print the new SHA-256 database hash:
   ```bash
   node device-provisioning/provision-device.js --rotate
   ```

3. **Verify Output**:
   - The script writes the credentials to `firmware/smart_meter/secrets.h`:
     ```c
     #pragma once
     #define SUPABASE_URL "https://<project-ref>.supabase.co"
     #define SUPABASE_ANON_KEY "<anon-jwt-key>"
     #define DEVICE_API_KEY "ww_live_..."
     ```
   - It outputs the SHA-256 hash to register in `public.devices`.

4. **Flash ESP32 Firmware**:
   - Compile and upload `firmware/smart_meter/smart_meter.ino` via Arduino IDE.
   - Monitor Serial Monitor (115200 baud). Look for:
     `Supabase telemetry sync OK (200) | Paired user: ...`
