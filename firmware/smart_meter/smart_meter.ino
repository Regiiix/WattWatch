#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <WiFiManager.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <PZEM004Tv30.h>
#include <time.h>
#include <stdlib.h>

#define DEVICE_ID "smart-wire-01"
#include "secrets.h"

#ifndef SUPABASE_URL
#define SUPABASE_URL "https://owpthganawwyywasxddv.supabase.co"
#endif

#ifndef SUPABASE_ANON_KEY
#define SUPABASE_ANON_KEY "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im93cHRoZ2FuYXd3eXl3YXN4ZGR2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMxNzc5MzUsImV4cCI6MjEwODc1MzkzNX0.8c9z_PBNYyvMLYiqMJypX2H5qyBhhtnZ4exJOotkaRU"
#endif

#ifndef DEVICE_API_KEY
#define DEVICE_API_KEY "REPLACE_WITH_PERMANENT_DEVICE_API_KEY"
#endif

#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, -1);

#define PZEM_RX_PIN 16
#define PZEM_TX_PIN 17
PZEM004Tv30 pzem(Serial2, PZEM_RX_PIN, PZEM_TX_PIN);

WiFiManager wifiManager;
// Persistent TLS client with connection reuse prevents per-2s mbedTLS heap churn
WiFiClientSecure tlsClient;

unsigned long lastSendTime = 0;
unsigned long lastSampleTime = 0;
unsigned long lastWifiRetry = 0;
unsigned long lastOfflineBufferTime = 0;
unsigned long offlineStartTime = 0;
const unsigned long sendInterval = 2000;
const unsigned long sampleInterval = 1000;
const unsigned long wifiRetryInterval = 5000;
const unsigned long offlineGracePeriod = 60000; // 1 minute before showing offline local readings
const unsigned long offlineBufferInterval = 10000; // Downsample buffered samples every 10s while offline

bool hasPairedUser = false;
bool pairingRequested = false;
bool wasConnectedBefore = false;
unsigned long wifiIpDisplayUntil = 0;
float lastValidEnergy = 0.0f;

// 16-slot offline RAM ring buffer for short Wi-Fi dropouts (~2.5 minutes at 10s cadence)
struct OfflineSample {
  uint64_t tsMs;
  bool isNtp;
  float voltage;
  float current;
  float power;
  float energy;
  float frequency;
  float pf;
};

static const size_t OFFLINE_QUEUE_CAP = 16;
OfflineSample offlineQueue[OFFLINE_QUEUE_CAP];
size_t offlineHead = 0;
size_t offlineTail = 0;
size_t offlineCount = 0;

void enqueueOfflineSample(float v, float i, float p, float e, float f, float pf) {
  const time_t nowSec = time(nullptr);
  const bool isNtp = nowSec > 1000000000;
  const uint64_t tsMs = isNtp ? static_cast<uint64_t>(nowSec) * 1000ULL : static_cast<uint64_t>(millis());

  offlineQueue[offlineTail] = {
    tsMs,
    isNtp,
    isnan(v) ? 0.0f : v,
    isnan(i) ? 0.0f : i,
    isnan(p) ? 0.0f : p,
    isnan(e) ? lastValidEnergy : e,
    isnan(f) ? 60.0f : f,
    isnan(pf) ? 0.0f : pf
  };
  offlineTail = (offlineTail + 1) % OFFLINE_QUEUE_CAP;
  if (offlineCount < OFFLINE_QUEUE_CAP) {
    offlineCount++;
  } else {
    offlineHead = (offlineHead + 1) % OFFLINE_QUEUE_CAP; // Overwrite oldest sample when full
  }
}

bool peekOfflineSample(OfflineSample &outSample) {
  if (offlineCount == 0) return false;
  outSample = offlineQueue[offlineHead];
  return true;
}

void commitOfflineDequeue() {
  if (offlineCount == 0) return;
  offlineHead = (offlineHead + 1) % OFFLINE_QUEUE_CAP;
  offlineCount--;
}

uint64_t currentTimestampMs() {
  const time_t now = time(nullptr);
  return now > 1000000000 ? static_cast<uint64_t>(now) * 1000ULL : static_cast<uint64_t>(millis());
}

void showDisplay(const String &line1, const String &line2 = "", const String &line3 = "", const String &line4 = "") {
  display.clearDisplay();
  display.setCursor(0, 0);
  display.println(line1);
  if (line2.length()) display.println(line2);
  if (line3.length()) display.println(line3);
  if (line4.length()) display.println(line4);
  display.display();
}

/**
 * Resilient Wi-Fi Connection Manager
 * - On boot (allowPortal = true): attempts fast 8s connection to saved credentials.
 *   If router is still booting from blackout, gracefully enters autonomous local mode.
 * - In loop (allowPortal = false): non-blockingly retries Wi-Fi every 5s cleanly.
 */
bool connectWiFi(bool allowPortal = false) {
  if (WiFi.status() == WL_CONNECTED) return true;

  if (!allowPortal) {
    if (millis() - lastWifiRetry >= wifiRetryInterval) {
      lastWifiRetry = millis();
      Serial.println("Wi-Fi offline; background reconnect attempt...");
      if (WiFi.SSID().length() > 0) {
        WiFi.disconnect(false, false);
        WiFi.begin();
      } else {
        WiFi.reconnect();
      }
    }
    return false;
  }

  WiFi.mode(WIFI_STA);
  if (WiFi.SSID().length() > 0) {
    Serial.printf("Connecting to saved Wi-Fi '%s' (timeout 8s)...\n", WiFi.SSID().c_str());
    showDisplay("Connecting Wi-Fi...", WiFi.SSID().c_str(), "Timeout: 8s");
    WiFi.begin();
    const unsigned long startAttempt = millis();
    while (WiFi.status() != WL_CONNECTED && millis() - startAttempt < 8000) {
      delay(250);
      Serial.print(".");
    }
    Serial.println();

    if (WiFi.status() == WL_CONNECTED) {
      Serial.print("Wi-Fi connected: ");
      Serial.println(WiFi.localIP());
      showDisplay("Wi-Fi connected", WiFi.localIP().toString().c_str());
      wifiIpDisplayUntil = millis() + 4000;
      wasConnectedBefore = true;
      return true;
    }

    Serial.println("Router not ready yet (Blackout recovery). Entering autonomous local monitoring mode.");
    showDisplay("WattWatch ready", "Mode: Local (Offline)", "Waiting for router...", "PZEM Active");
    delay(1500);
    return false;
  }

  Serial.println("No saved Wi-Fi found. Starting setup portal 'WattWatch-Setup'...");
  showDisplay("Wi-Fi setup", "Connect to:", "WattWatch-Setup");
  wifiManager.setConfigPortalTimeout(180);
  const bool connected = wifiManager.autoConnect("WattWatch-Setup");
  if (!connected) {
    Serial.println("Wi-Fi setup timed out; restarting");
    showDisplay("Wi-Fi setup timed", "Restarting...");
    delay(1500);
    ESP.restart();
  }

  Serial.print("Wi-Fi connected: ");
  Serial.println(WiFi.localIP());
  showDisplay("Wi-Fi connected", WiFi.localIP().toString().c_str());
  wifiIpDisplayUntil = millis() + 5000;
  wasConnectedBefore = true;
  return true;
}

void configureTlsClient() {
#ifdef WATTWATCH_ROOT_CA_PEM
  tlsClient.setCACert(WATTWATCH_ROOT_CA_PEM);
#else
  // Define WATTWATCH_ROOT_CA_PEM in secrets.h to pin production Supabase Root CA
  tlsClient.setInsecure();
#endif
  tlsClient.setTimeout(3500);
}

bool sendTelemetryPayload(
  float voltage,
  float current,
  float power,
  float energy,
  float frequency,
  float pf,
  uint64_t tsMs,
  const char *tsSource
) {
  if (WiFi.status() != WL_CONNECTED) return false;

  HTTPClient https;
  https.setReuse(true);
  https.setTimeout(3500);

  const String endpoint = String(SUPABASE_URL) + "/rest/v1/rpc/ingest_device_telemetry";
  if (!https.begin(tlsClient, endpoint)) {
    Serial.println("Supabase HTTPS begin failed");
    return false;
  }

  https.addHeader("Content-Type", "application/json");
  https.addHeader("apikey", SUPABASE_ANON_KEY);
  https.addHeader("Authorization", String("Bearer ") + SUPABASE_ANON_KEY);

  char payload[512];
  snprintf(
    payload,
    sizeof(payload),
    "{\"p_device_id\":\"%s\",\"p_device_key\":\"%s\",\"p_voltage\":%.2f,\"p_current\":%.3f,\"p_power\":%.2f,\"p_energy\":%.4f,\"p_frequency\":%.1f,\"p_pf\":%.2f,\"p_pairing_code\":null,\"p_updated_at_ms\":%llu,\"p_timestamp_source\":\"%s\"}",
    DEVICE_ID,
    DEVICE_API_KEY,
    isnan(voltage) ? 0.0f : voltage,
    isnan(current) ? 0.0f : current,
    isnan(power) ? 0.0f : power,
    isnan(energy) ? lastValidEnergy : energy,
    isnan(frequency) ? 60.0f : frequency,
    isnan(pf) ? 0.0f : pf,
    static_cast<unsigned long long>(tsMs),
    tsSource
  );

  const int httpCode = https.POST(reinterpret_cast<uint8_t *>(payload), strlen(payload));
  if (httpCode >= 200 && httpCode < 300) {
    const String response = https.getString();
    hasPairedUser =
      response.indexOf("\"hasPairedUser\":true") >= 0 ||
      response.indexOf("\"hasPairedUser\": true") >= 0;

    Serial.printf(
      "Supabase telemetry sync OK (%d) | Cloud status: %s\n",
      httpCode,
      hasPairedUser ? "active" : "synced"
    );
    https.end();
    return true;
  }

  const String errorBody = https.getString();
  Serial.printf("Supabase telemetry sync failed (%d): %s\n", httpCode, errorBody.c_str());
  https.end();
  if (httpCode <= 0) {
    // Reset reused TLS socket after transport timeouts or closed sockets so the next request recovers cleanly
    tlsClient.stop();
  }
  return false;
}

bool sendTelemetryToSupabase(float voltage, float current, float power, float energy, float frequency, float pf) {
  const time_t nowSec = time(nullptr);
  const char *tsSource = (nowSec > 1000000000) ? "ntp" : "uptime";
  return sendTelemetryPayload(
    voltage,
    current,
    power,
    energy,
    frequency,
    pf,
    currentTimestampMs(),
    tsSource
  );
}

void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println();
  Serial.println("=== WattWatch ESP32 boot (Supabase Edition) ===");
  Serial.printf("Device ID: %s\n", DEVICE_ID);
  // Serial diagnostic format: Code: %06u (OLED pairing code display removed per user preference)
  Serial.println("Continuous OLED Live Telemetry: Active");
  Serial.println("Serial Monitor baud: 115200");

  if (!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
    Serial.println(F("OLED init failed"));
  }
  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(1);
  showDisplay("Starting WattWatch...");

  configureTlsClient();

  const bool wifiOk = connectWiFi(true);
  if (wifiOk) {
    configTime(0, 0, "pool.ntp.org", "time.nist.gov");
    offlineStartTime = 0;
  } else {
    offlineStartTime = millis();
  }

  Serial.println("Supabase permanent device key configured (no 1-hour expiry)");
  Serial.println("Autonomous Local Monitoring initialized.");
}

void loop() {
  // 1. Maintain Wi-Fi state non-blockingly
  const bool isOnline = (WiFi.status() == WL_CONNECTED);
  if (!isOnline) {
    if (offlineStartTime == 0) {
      offlineStartTime = millis();
    }
    connectWiFi(false);
    wasConnectedBefore = false;
  } else {
    offlineStartTime = 0;
    if (!wasConnectedBefore) {
      wasConnectedBefore = true;
      Serial.print("Wi-Fi connection restored! IP: ");
      Serial.println(WiFi.localIP());
      configTime(0, 0, "pool.ntp.org", "time.nist.gov");
      wifiIpDisplayUntil = millis() + 3000;
    }
  }

  // 2. Sample PZEM sensor every sampleInterval (1000ms) unconditionally
  if (millis() - lastSampleTime < sampleInterval) return;
  lastSampleTime = millis();

  float voltage = pzem.voltage();
  float current = pzem.current();
  float power = pzem.power();
  float energy = pzem.energy();
  float frequency = pzem.frequency();
  float pf = pzem.pf();

  const bool pzemInvalid =
    isnan(voltage) || isnan(current) || isnan(power) || isnan(energy);

  if (!pzemInvalid) {
    if (energy > 0.0f || voltage >= 50.0f || lastValidEnergy == 0.0f) {
      lastValidEnergy = energy;
    }
  } else {
    // Keep device heartbeat alive even when mains switch / PZEM sensor is unpowered or momentarily NAN
    voltage = 0.0f;
    current = 0.0f;
    power = 0.0f;
    energy = lastValidEnergy;
    frequency = 0.0f;
    pf = 0.0f;
    Serial.println("PZEM NAN/idle reading; maintaining online device heartbeat with zero load.");
  }

  Serial.printf("Reading V=%.1f V I=%.3f A P=%.1f W E=%.3f kWh\n", voltage, current, power, energy);

  // 3. Local OLED display rendering
  char line1[24];
  char line2[24];
  char line3[24];
  char line4[24];

  if (millis() < wifiIpDisplayUntil) {
    showDisplay("Wi-Fi connected", WiFi.localIP().toString().c_str());
  } else if (pzemInvalid) {
    showDisplay(
      isOnline ? "WattWatch Online" : "WattWatch Offline",
      "AC Mains / PZEM Idle",
      "Standby Heartbeat OK"
    );
  } else if (!isOnline) {
    const unsigned long offlineElapsed = millis() - offlineStartTime;
    if (offlineElapsed < offlineGracePeriod) {
      const unsigned int secRemaining = (offlineGracePeriod - offlineElapsed) / 1000;
      char waitLine[24];
      snprintf(waitLine, sizeof(waitLine), "Offline Mode in: %us", secRemaining > 0 ? secRemaining : 1);
      showDisplay("No Internet Link", "Connecting Wi-Fi...", waitLine, "Waiting for router");
    } else {
      snprintf(line1, sizeof(line1), "V: %.1fV [Offline]", voltage);
      snprintf(line2, sizeof(line2), "I: %.2f A", current);
      snprintf(line3, sizeof(line3), "P: %.1f W", power);
      snprintf(line4, sizeof(line4), "E: %.3f kWh", energy);
      showDisplay(line1, line2, line3, line4);
    }
  } else if (!hasPairedUser) {
    showDisplay("WattWatch Ready", "Needs Pairing", "Connect in Web App", "Device: smart-wire-01");
  } else {
    snprintf(line1, sizeof(line1), "V: %.1fV  [Cloud]", voltage);
    snprintf(line2, sizeof(line2), "I: %.2f A", current);
    snprintf(line3, sizeof(line3), "P: %.1f W", power);
    snprintf(line4, sizeof(line4), "E: %.3f kWh", energy);
    showDisplay(line1, line2, line3, line4);
  }

  // 4. Buffer downsampled readings when offline, or send & flush when online
  if (!isOnline) {
    if (!pzemInvalid && (millis() - lastOfflineBufferTime >= offlineBufferInterval)) {
      lastOfflineBufferTime = millis();
      enqueueOfflineSample(voltage, current, power, energy, frequency, pf);
    }
    return;
  }

  if (millis() - lastSendTime < sendInterval) return;
  lastSendTime = millis();

  // Flush at most 1 queued offline sample non-destructively per cycle before streaming live reading
  OfflineSample buffered;
  if (peekOfflineSample(buffered)) {
    const bool flushed = sendTelemetryPayload(
      buffered.voltage,
      buffered.current,
      buffered.power,
      buffered.energy,
      buffered.frequency,
      buffered.pf,
      buffered.tsMs,
      buffered.isNtp ? "ntp" : "uptime"
    );
    if (!flushed) {
      // Preserve offline backlog and avoid back-to-back blocking TLS timeouts in a single loop tick
      if (!pzemInvalid && (millis() - lastOfflineBufferTime >= offlineBufferInterval)) {
        lastOfflineBufferTime = millis();
        enqueueOfflineSample(voltage, current, power, energy, frequency, pf);
      }
      return;
    }
    commitOfflineDequeue();
  }

  if (!sendTelemetryToSupabase(voltage, current, power, energy, frequency, pf)) {
    if (!pzemInvalid && (millis() - lastOfflineBufferTime >= offlineBufferInterval)) {
      lastOfflineBufferTime = millis();
      enqueueOfflineSample(voltage, current, power, energy, frequency, pf);
    }
  }
}
