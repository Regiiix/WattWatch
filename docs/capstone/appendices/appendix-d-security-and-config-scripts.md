# Appendix D – Security and Module Configuration Scripts

**Project Title:** WattWatch: An IoT-Based Electrical Energy Monitoring and Appliance-Level Consumption Awareness System  
**Institution:** Saint Joseph College | College of Computer Studies (BSIT)  

---

## Listing D1. Device API Key Generation and SHA-256 Hashing Script (`scripts/generate_device_key.js`)

```javascript
/**
 * WattWatch Permanent Device API Key Provisioning Utility
 * Generates a high-entropy cryptographically secure device key
 * and outputs the SHA-256 hash digest required by Supabase PostgreSQL.
 */
const crypto = require('crypto');

function provisionDeviceKey(deviceId) {
  // 1. Generate 32 bytes of secure random entropy
  const rawKey = 'ww_dev_' + crypto.randomBytes(24).toString('hex');

  // 2. Compute SHA-256 digest
  const hashDigest = crypto.createHash('sha256').update(rawKey).digest('hex');

  console.log('========================================================');
  console.log(`PROVISIONING CREDENTIALS FOR DEVICE: ${deviceId}`);
  console.log('========================================================');
  console.log('Flash to ESP32 Firmware (DEVICE_API_KEY):');
  console.log(`  "${rawKey}"`);
  console.log('\nInsert into Supabase devices table (device_key_hash):');
  console.log(`  "${hashDigest}"`);
  console.log('========================================================');
  console.log('SQL Provisioning Statement:');
  console.log(`INSERT INTO public.devices (id, device_key_hash, device_name)`);
  console.log(`VALUES ('${deviceId}', '${hashDigest}', 'WattWatch Benchtop Unit #1')`);
  console.log(`ON CONFLICT (id) DO UPDATE SET device_key_hash = EXCLUDED.device_key_hash;`);
  console.log('========================================================');
}

// Generate key for primary prototype
provisionDeviceKey('ww-esp32-01');
```

---

## Listing D2. Supabase Environment Configuration (`.env.local`)

```bash
# ========================================================
# WattWatch Next.js & Supabase Environment Configuration
# ========================================================

# Supabase Project URL
NEXT_PUBLIC_SUPABASE_URL=https://[YOUR-PROJECT-ID].supabase.co

# Supabase Anonymous Public API Key (Enforces RLS)
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...

# Monitored Hardware Device Identifier
NEXT_PUBLIC_DEVICE_ID=ww-esp32-01

# Telemetry Refresh Watchdog Interval (milliseconds)
NEXT_PUBLIC_TELEMETRY_WATCHDOG_MS=25000

# Client Lease Keep-Alive Heartbeat Interval (milliseconds)
NEXT_PUBLIC_HEARTBEAT_INTERVAL_MS=900000
```

---

## Listing D3. Dynamic 6-Digit Pairing PIN Generation (ESP32 Firmware Snippet)

```cpp
/**
 * Generates an ephemeral 6-digit dynamic pairing PIN on device boot
 * using hardware entropy from the ESP32 True Random Number Generator (TRNG).
 */
uint32_t generatePairingPin() {
  // Read true hardware noise from unconnected analog pin ADC0 (GPIO 36)
  uint32_t seed = esp_random() ^ analogRead(36);
  // Constrain to 6-digit numeric range: 100000 to 999999
  uint32_t pin = 100000 + (seed % 900000);
  return pin;
}
```
