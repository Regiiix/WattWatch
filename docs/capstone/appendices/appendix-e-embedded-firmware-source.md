# Appendix E – Embedded Firmware Source Code

**Project Title:** WattWatch: An IoT-Based Electrical Energy Monitoring and Appliance-Level Consumption Awareness System  
**Institution:** Saint Joseph College | College of Computer Studies (BSIT)  
**File Path:** `firmware/smart_meter/smart_meter.ino`  

---

## Listing E1. WattWatch ESP32 Main Firmware (`smart_meter.ino`)

```cpp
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
#define SUPABASE_URL "https://[YOUR-PROJECT-ID].supabase.co"
#endif

#ifndef SUPABASE_ANON_KEY
#define SUPABASE_ANON_KEY "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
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

unsigned long lastSendTime = 0;
unsigned long lastSampleTime = 0;
unsigned long lastWifiRetry = 0;
const unsigned long sendInterval = 2000;
const unsigned long sampleInterval = 1000;
const unsigned long wifiRetryInterval = 5000;
uint32_t pairingCode = 100000 + (esp_random() % 900000);
bool hasPairedUser = false;
bool pairingRequested = false;
bool wasConnectedBefore = false;
unsigned long wifiIpDisplayUntil = 0;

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
 * - On boot: attempts fast 8s connection to saved credentials.
 *   If router is still booting from blackout, gracefully enters autonomous local mode
 *   without freezing in a 3-minute captive portal.
 * - In loop: non-blockingly retries WiFi.reconnect() every 5 seconds.
 */
bool connectWiFi(bool allowPortal = false) {
  if (WiFi.status() == WL_CONNECTED) return true;

  if (!allowPortal) {
    if (millis() - lastWifiRetry >= wifiRetryInterval) {
      lastWifiRetry = millis();
      Serial.println("Wi-Fi offline; background reconnect attempt...");
      WiFi.reconnect();
    }
    return false;
  }

  // Fast boot attempt using saved NVS credentials (e.g. after blackout recovery)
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
      return true;
    }
    Serial.println("Fast-boot Wi-Fi timeout. Entering Autonomous Local Mode...");
    showDisplay("Router lag/offline", "Starting Local Mode", "Will retry in bg...");
    delay(1500);
    return false;
  }

  // First-time setup fallback portal
  showDisplay("Config Portal Mode", "SSID: WattWatch-Setup", "IP: 192.168.4.1");
  wifiManager.setConfigPortalTimeout(180);
  const bool portalSuccess = wifiManager.autoConnect("WattWatch-Setup");
  if (!portalSuccess) {
    Serial.println("Portal timeout. Proceeding in Autonomous Local Mode...");
    showDisplay("Portal Timeout", "Running Offline Mode");
    delay(1500);
    return false;
  }
  return true;
}

void setup() {
  Serial.begin(115200);
  Wire.begin();

  if (!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
    Serial.println("SSD1306 allocation failed");
  } else {
    display.setTextSize(1);
    display.setTextColor(SSD1306_WHITE);
    display.clearDisplay();
    display.display();
  }

  showDisplay("WattWatch", "Starting up...", "Reading sensor...");
  delay(1000);

  connectWiFi(true);
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");
}

void loop() {
  const bool wifiOk = connectWiFi(false);

  if (wifiOk && !wasConnectedBefore) {
    wasConnectedBefore = true;
    wifiIpDisplayUntil = millis() + 4000;
  } else if (!wifiOk) {
    wasConnectedBefore = false;
  }

  if (millis() - lastSampleTime >= sampleInterval) {
    lastSampleTime = millis();

    float voltage = pzem.voltage();
    float current = pzem.current();
    float power = pzem.power();
    float energy = pzem.energy();
    float frequency = pzem.frequency();
    float pf = pzem.pf();

    if (isnan(voltage)) voltage = 0.0f;
    if (isnan(current)) current = 0.0f;
    if (isnan(power)) power = 0.0f;
    if (isnan(energy)) energy = 0.0f;
    if (isnan(frequency)) frequency = 60.0f;
    if (isnan(pf)) pf = 1.0f;

    // Display logic
    if (millis() < wifiIpDisplayUntil) {
      showDisplay("Wi-Fi Connected", WiFi.localIP().toString().c_str(), "Status: Ready");
    } else if (!hasPairedUser) {
      char pinBuf[20];
      snprintf(pinBuf, sizeof(pinBuf), "Pair PIN: %06u", pairingCode);
      showDisplay("WattWatch Active", pinBuf, wifiOk ? "Status: Online" : "Status: [Offline]");
    } else {
      char vBuf[24], pBuf[24], eBuf[24];
      snprintf(vBuf, sizeof(vBuf), "V: %.1fV %s", voltage, wifiOk ? "" : "[Off]");
      snprintf(pBuf, sizeof(pBuf), "P: %.1fW (%.2fA)", power, current);
      snprintf(eBuf, sizeof(eBuf), "E: %.3fkWh PF:%.2f", energy, pf);
      showDisplay("Live Telemetry", vBuf, pBuf, eBuf);
    }
  }

  // Cloud Ingestion logic every 2 seconds
  if (wifiOk && (millis() - lastSendTime >= sendInterval)) {
    lastSendTime = millis();
    sendTelemetry();
  }

  delay(20);
}

void sendTelemetry() {
  WiFiClientSecure client;
  client.setInsecure();
  HTTPClient https;

  String url = String(SUPABASE_URL) + "/rest/v1/rpc/ingest_device_telemetry";
  if (https.begin(client, url)) {
    https.addHeader("Content-Type", "application/json");
    https.addHeader("apikey", SUPABASE_ANON_KEY);
    https.addHeader("Authorization", String("Bearer ") + SUPABASE_ANON_KEY);

    char payload[300];
    snprintf(payload, sizeof(payload),
      "{\"device_id\":\"%s\",\"device_key\":\"%s\",\"pair_pin\":\"%06u\","
      "\"voltage\":%.2f,\"current\":%.3f,\"power\":%.2f,\"energy\":%.3f,"
      "\"frequency\":%.1f,\"power_factor\":%.2f}",
      DEVICE_ID, DEVICE_API_KEY, pairingCode,
      pzem.voltage(), pzem.current(), pzem.power(), pzem.energy(),
      pzem.frequency(), pzem.pf()
    );

    int httpCode = https.POST(payload);
    if (httpCode == 200) {
      String response = https.getString();
      if (response.indexOf("\"has_owner\":true") >= 0) {
        hasPairedUser = true;
      }
    }
    https.end();
  }
}
```
