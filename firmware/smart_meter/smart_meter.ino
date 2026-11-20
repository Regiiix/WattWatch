#include <WiFi.h>
#include <WiFiManager.h>
#include <Preferences.h>
#include <esp_wifi.h>
#include <esp_system.h>
#include <PZEM004Tv30.h>
#include <freertos/task.h>
#include <esp_task_wdt.h>
#if __has_include(<esp_idf_version.h>)
#include <esp_idf_version.h>
#endif

#define DEVICE_ID "smart-wire-01"
#include "secrets.h"

#ifndef SUPABASE_URL
#define SUPABASE_URL "https://your-project-id.supabase.co"
#endif

#ifndef SUPABASE_ANON_KEY
#define SUPABASE_ANON_KEY "REPLACE_WITH_SUPABASE_ANON_KEY"
#endif

#ifndef DEVICE_API_KEY
#define DEVICE_API_KEY "REPLACE_WITH_PERMANENT_DEVICE_API_KEY"
#endif

#define TELEMETRY_RPC_PATH "/rest/v1/rpc/ingest_device_telemetry"

#include "config.h"
#include "offline_queue.h"
#include "lcd_ui.h"
#include "cloud_sync.h"

// ============================================================================
// Hardware Peripherals & Cross-Core Runtime State
// ============================================================================
LcdUi lcdUi;
PZEM004Tv30 pzem(Serial2, PZEM_RX_PIN, PZEM_TX_PIN);
WiFiManager wifiManager;
Preferences wifiPrefs;
CloudSyncClient cloudSync;
OfflineQueue offlineQueue;

portMUX_TYPE stateMux = portMUX_INITIALIZER_UNLOCKED;
SemaphoreHandle_t serialMutex = nullptr;
SharedRuntimeState sharedState = {false, false, 0, 0, 0, -100, "0.0.0.0"};
QueueHandle_t telemetryMailbox = nullptr;
TaskHandle_t cloudSyncTaskHandle = nullptr;

// Telemetry cadence (default 1Hz; legacy reference: const unsigned long sendInterval = 2000)
const unsigned long sendInterval = TELEMETRY_SEND_INTERVAL_MS;
unsigned long lastSendTime = 0;
unsigned long lastSampleTime = 0;
unsigned long lastWifiRetry = 0;
float lastValidEnergy = 0.0f;

// Cached NVS Wi-Fi SSID (password is wiped from RAM immediately after association)
char cachedWifiSsid[33] = {0};
char cachedWifiPass[65] = {0};
uint8_t consecutiveWifiRetries = 0;
bool wasConnectedBefore = false;
volatile bool wifiDisconnectLogPending = false;
volatile uint8_t lastWifiDisconnectReason = 0;

// ============================================================================
// Persistent Wi-Fi NVS Credentials, Password Zeroization & Radio Stability
// ============================================================================
void enforceStaRadioStability() {
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);  // Disable modem sleep so TLS keep-alive packets don't stall on DTIM wakeups
  WiFi.setAutoReconnect(true);
}

void saveWifiCredentials(const char *ssid, const char *pass) {
  if (ssid == nullptr || ssid[0] == '\0') return;
  snprintf(cachedWifiSsid, sizeof(cachedWifiSsid), "%s", ssid);
  snprintf(cachedWifiPass, sizeof(cachedWifiPass), "%s", pass ? pass : "");

  if (wifiPrefs.begin("ww_wifi", false)) {
    char prevSsid[33] = {0};
    char prevPass[65] = {0};
    wifiPrefs.getString("ssid", prevSsid, sizeof(prevSsid));
    wifiPrefs.getString("pass", prevPass, sizeof(prevPass));
    if (strcmp(prevSsid, cachedWifiSsid) != 0 || strcmp(prevPass, cachedWifiPass) != 0) {
      wifiPrefs.putString("ssid", cachedWifiSsid);
      wifiPrefs.putString("pass", cachedWifiPass);
      serialLock();
      Serial.printf("Saved Wi-Fi credentials to NVS ('%s')\n", cachedWifiSsid);
      serialUnlock();
    }
    zeroizeBuffer(prevPass, sizeof(prevPass));
    wifiPrefs.end();
  }
  zeroizeBuffer(cachedWifiPass, sizeof(cachedWifiPass));
}

bool loadSavedWifiCredentials() {
  cachedWifiSsid[0] = '\0';
  zeroizeBuffer(cachedWifiPass, sizeof(cachedWifiPass));

  if (wifiPrefs.begin("ww_wifi", true)) {
    wifiPrefs.getString("ssid", cachedWifiSsid, sizeof(cachedWifiSsid));
    wifiPrefs.getString("pass", cachedWifiPass, sizeof(cachedWifiPass));
    wifiPrefs.end();
    if (cachedWifiSsid[0] != '\0') return true;
  }

  // Upgrade fallback: recover credentials directly from ESP-IDF STA NVS
  wifi_config_t conf;
  memset(&conf, 0, sizeof(conf));
  if (esp_wifi_get_config(WIFI_IF_STA, &conf) == ESP_OK && conf.sta.ssid[0] != '\0') {
    char passTmp[65] = {0};
    snprintf(cachedWifiSsid, sizeof(cachedWifiSsid), "%.*s", 32, reinterpret_cast<const char *>(conf.sta.ssid));
    snprintf(passTmp, sizeof(passTmp), "%.*s", 64, reinterpret_cast<const char *>(conf.sta.password));
    saveWifiCredentials(cachedWifiSsid, passTmp);
    snprintf(cachedWifiPass, sizeof(cachedWifiPass), "%s", passTmp);
    zeroizeBuffer(passTmp, sizeof(passTmp));
    zeroizeBuffer(&conf, sizeof(conf));
    return true;
  }
  zeroizeBuffer(&conf, sizeof(conf));

  if (WiFi.SSID().length() > 0) {
    saveWifiCredentials(WiFi.SSID().c_str(), WiFi.psk().c_str());
    snprintf(cachedWifiPass, sizeof(cachedWifiPass), "%s", WiFi.psk().c_str());
    return true;
  }
  return false;
}

void clearSavedWifiCredentials() {
  cachedWifiSsid[0] = '\0';
  zeroizeBuffer(cachedWifiPass, sizeof(cachedWifiPass));
  if (wifiPrefs.begin("ww_wifi", false)) {
    wifiPrefs.clear();
    wifiPrefs.end();
  }
  wifiManager.resetSettings();
  WiFi.disconnect(true, true);
}

void persistConnectedWifiCredentials() {
  wifi_config_t conf;
  memset(&conf, 0, sizeof(conf));
  if (esp_wifi_get_config(WIFI_IF_STA, &conf) == ESP_OK && conf.sta.ssid[0] != '\0') {
    char ssidTmp[33];
    char passTmp[65];
    snprintf(ssidTmp, sizeof(ssidTmp), "%.*s", 32, reinterpret_cast<const char *>(conf.sta.ssid));
    snprintf(passTmp, sizeof(passTmp), "%.*s", 64, reinterpret_cast<const char *>(conf.sta.password));
    saveWifiCredentials(ssidTmp, passTmp);
    zeroizeBuffer(passTmp, sizeof(passTmp));
    zeroizeBuffer(&conf, sizeof(conf));
    return;
  }
  zeroizeBuffer(&conf, sizeof(conf));
  if (WiFi.SSID().length() > 0) {
    saveWifiCredentials(WiFi.SSID().c_str(), WiFi.psk().c_str());
  }
}

void onWiFiEvent(WiFiEvent_t event, WiFiEventInfo_t info) {
  if (event == ARDUINO_EVENT_WIFI_STA_GOT_IP) {
    consecutiveWifiRetries = 0;
    lastWifiDisconnectReason = 0;
    if (cloudSyncTaskHandle != nullptr) {
      xTaskNotifyGive(cloudSyncTaskHandle);
    }
  } else if (event == ARDUINO_EVENT_WIFI_STA_DISCONNECTED) {
    lastWifiDisconnectReason = info.wifi_sta_disconnected.reason;
    wifiDisconnectLogPending = true;
  }
}

bool connectWiFi(bool allowPortal = false) {
  if (WiFi.status() == WL_CONNECTED) return true;

  if (!allowPortal) {
    if (millis() - lastWifiRetry >= WIFI_RETRY_INTERVAL_MS) {
      lastWifiRetry = millis();
      // Do not interrupt an active L2 association while DHCP handshake is in flight
      if (WiFi.STA.connected()) {
        return false;
      }
      consecutiveWifiRetries++;
      serialLock();
      Serial.printf(
        "Wi-Fi offline; background reconnect #%u (last reason=%u)...\n",
        static_cast<unsigned>(consecutiveWifiRetries),
        static_cast<unsigned>(lastWifiDisconnectReason)
      );
      serialUnlock();

      if (WiFi.SSID().length() > 0 && (consecutiveWifiRetries % 3 != 0)) {
        WiFi.reconnect();
      } else if (loadSavedWifiCredentials()) {
        // Force a fresh full-channel scan every 3rd retry to recover from stale BSSID/channel steering
        WiFi.disconnect(false, false);
        WiFi.begin(cachedWifiSsid, cachedWifiPass[0] != '\0' ? cachedWifiPass : nullptr);
        zeroizeBuffer(cachedWifiPass, sizeof(cachedWifiPass));
      } else {
        WiFi.reconnect();
      }
    }
    return false;
  }

  enforceStaRadioStability();

  const bool hasNvsSsid = (WiFi.SSID().length() > 0);
  const bool hasSaved = loadSavedWifiCredentials() || hasNvsSsid;

  if (hasSaved) {
    const char *displaySsid = cachedWifiSsid[0] != '\0' ? cachedWifiSsid : WiFi.SSID().c_str();
    char timeoutMsg[28];
    snprintf(timeoutMsg, sizeof(timeoutMsg), "Router check (%lus)", WIFI_BOOT_TIMEOUT_MS / 1000UL);
    serialLock();
    Serial.printf("Connecting to saved Wi-Fi '%s' (timeout %lus)...\n", displaySsid, WIFI_BOOT_TIMEOUT_MS / 1000UL);
    serialUnlock();
    lcdUi.showStatus("Connecting Wi-Fi...", displaySsid, timeoutMsg, "Auto-setup if miss");
    lastWifiRetry = millis();
    if (hasNvsSsid) {
      WiFi.begin();
    } else {
      WiFi.begin(cachedWifiSsid, cachedWifiPass[0] != '\0' ? cachedWifiPass : nullptr);
    }
    zeroizeBuffer(cachedWifiPass, sizeof(cachedWifiPass));

    const unsigned long startAttempt = millis();
    while (WiFi.status() != WL_CONNECTED && millis() - startAttempt < WIFI_BOOT_TIMEOUT_MS) {
      delay(250);
      Serial.print(".");
    }
    Serial.println();

    if (WiFi.status() == WL_CONNECTED) {
      persistConnectedWifiCredentials();
      char ipBuf[20];
      LcdUi::formatIp(WiFi.localIP(), ipBuf, sizeof(ipBuf));
      const int rssi = WiFi.RSSI();
      serialLock();
      Serial.printf("Wi-Fi connected: %s (RSSI: %d dBm)\n", ipBuf, rssi);
      serialUnlock();
      lcdUi.showStatus("Wi-Fi Connected!", ipBuf, "Syncing with Cloud", DEVICE_ID);
      portENTER_CRITICAL(&stateMux);
      sharedState.ipDisplayUntilMs = millis() + 3500;
      sharedState.rssiDbm = rssi;
      snprintf(sharedState.ipStr, sizeof(sharedState.ipStr), "%s", ipBuf);
      portEXIT_CRITICAL(&stateMux);
      wasConnectedBefore = true;
      consecutiveWifiRetries = 0;
      lastWifiRetry = millis();
      return true;
    }

    // Never trap the device in a 5-minute AP setup portal after an unexpected WDT/brownout reset
    const esp_reset_reason_t rst = esp_reset_reason();
    const bool isCrashReset = (
      rst == ESP_RST_TASK_WDT ||
      rst == ESP_RST_WDT ||
      rst == ESP_RST_INT_WDT ||
      rst == ESP_RST_PANIC ||
      rst == ESP_RST_BROWNOUT
    );
    if (isCrashReset) {
      enforceStaRadioStability();
      lastWifiRetry = millis();
      Serial.printf(
        "Crash/WDT reset recovery (reason=%d); skipping setup portal so live monitoring and background Wi-Fi retry resume immediately.\n",
        static_cast<int>(rst)
      );
      lcdUi.showStatus("Local Mode [Offline]", "Reconnecting Wi-Fi", "Live watts active", DEVICE_ID);
      delay(900);
      return false;
    }

    Serial.printf(
      "Saved Wi-Fi '%s' not found within %lus. Auto-opening '%s' setup portal for %us...\n",
      displaySsid,
      WIFI_BOOT_TIMEOUT_MS / 1000UL,
      WIFI_AP_SSID,
      static_cast<unsigned>(WIFI_PORTAL_TIMEOUT_SEC)
    );
  } else {
    Serial.printf("No saved Wi-Fi found. Starting setup portal '%s'...\n", WIFI_AP_SSID);
  }

  // Hands-free Option A: 5-minute open hotspot with automatic captive-portal redirect,
  // auto-extended timer while a phone/laptop is connected, and step-by-step LCD guidance.
  lcdUi.showStatus("Wi-Fi Setup Portal", "Join WattWatch-Setup", "No Password Needed", "Open: 192.168.4.1");
  wifiManager.setCaptivePortalEnable(true);
  wifiManager.setConfigPortalBlocking(false);
  wifiManager.setConfigPortalTimeout(WIFI_PORTAL_MAX_CAP_SEC);

  if (!wifiManager.autoConnect("WattWatch-Setup")) {
    const unsigned long portalStartedMs = millis();
    unsigned long lastActivityMs = portalStartedMs;
    bool clientWasConnected = false;

    while (WiFi.status() != WL_CONNECTED) {
      esp_task_wdt_reset();
      if (wifiManager.process()) {
        break;
      }

      const unsigned long now = millis();
      const uint8_t connectedClients = WiFi.softAPgetStationNum();
      if (connectedClients > 0) {
        // Keep portal alive while the user's phone or laptop is connected to WattWatch-Setup
        lastActivityMs = now;
        if (!clientWasConnected) {
          clientWasConnected = true;
          serialLock();
          Serial.println("Client connected to WattWatch-Setup; pausing idle timeout and showing browser prompt.");
          serialUnlock();
          lcdUi.showStatus("Phone Connected!", "Portal Auto-Opens", "Or open browser to:", "http://192.168.4.1");
        }
      } else {
        if (clientWasConnected) {
          clientWasConnected = false;
          lcdUi.showStatus("Wi-Fi Setup Portal", "Join WattWatch-Setup", "No Password Needed", "Open: 192.168.4.1");
        }
        if (now - lastActivityMs >= (WIFI_PORTAL_TIMEOUT_SEC * 1000UL)) {
          wifiManager.stopConfigPortal();
          break;
        }
      }

      if (now - portalStartedMs >= (WIFI_PORTAL_MAX_CAP_SEC * 1000UL)) {
        wifiManager.stopConfigPortal();
        break;
      }
      delay(25);
    }
  }

  if (WiFi.status() != WL_CONNECTED) {
    enforceStaRadioStability();
    lastWifiRetry = millis();
    if (hasSaved) {
      Serial.printf(
        "Router not ready yet (Blackout recovery, reason=%u). Entering autonomous local monitoring mode.\n",
        static_cast<unsigned>(lastWifiDisconnectReason)
      );
      lcdUi.showStatus("Local Mode [Offline]", "Waiting for router", "Live watts still ok", DEVICE_ID);
      delay(1200);
      return false;
    }
    Serial.println("Wi-Fi setup timed out with no saved network; entering autonomous local monitoring mode.");
    lcdUi.showStatus("Local Mode [Offline]", "Replug to set Wi-Fi", "Live watts still ok", DEVICE_ID);
    delay(1200);
    return false;
  }

  enforceStaRadioStability();
  persistConnectedWifiCredentials();

  char ipBuf[20];
  LcdUi::formatIp(WiFi.localIP(), ipBuf, sizeof(ipBuf));
  const int rssi = WiFi.RSSI();
  Serial.printf("Wi-Fi connected: %s (RSSI: %d dBm)\n", ipBuf, rssi);
  lcdUi.showStatus("Wi-Fi Connected!", ipBuf, "Syncing with Cloud", DEVICE_ID);
  portENTER_CRITICAL(&stateMux);
  sharedState.ipDisplayUntilMs = millis() + 4000;
  sharedState.rssiDbm = rssi;
  snprintf(sharedState.ipStr, sizeof(sharedState.ipStr), "%s", ipBuf);
  portEXIT_CRITICAL(&stateMux);
  wasConnectedBefore = true;
  consecutiveWifiRetries = 0;
  lastWifiRetry = millis();
  return true;
}

// ============================================================================
// Core 1 Low-Priority Background Cloud Sync & Recovery Task (Core 0 dedicated to Wi-Fi/lwIP)
// ============================================================================
void cloudSyncTask(void *pvParameters) {
  (void)pvParameters;
  esp_task_wdt_add(nullptr);
  TelemetryFrame frame;

  for (;;) {
    esp_task_wdt_reset();
    ulTaskNotifyTake(pdTRUE, 0);
    if (wifiDisconnectLogPending) {
      wifiDisconnectLogPending = false;
      serialLock();
      Serial.printf("Wi-Fi event: disconnected (reason=%u)\n", static_cast<unsigned>(lastWifiDisconnectReason));
      serialUnlock();
    }

    const bool isOnline = (WiFi.status() == WL_CONNECTED);

    char ipBuf[20] = "0.0.0.0";
    int rssi = -100;
    if (isOnline) {
      LcdUi::formatIp(WiFi.localIP(), ipBuf, sizeof(ipBuf));
      rssi = WiFi.RSSI();
    }

    portENTER_CRITICAL(&stateMux);
    sharedState.isOnline = isOnline;
    sharedState.offlineStartMs = isOnline ? 0 : (sharedState.offlineStartMs == 0 ? millis() : sharedState.offlineStartMs);
    if (isOnline) {
      sharedState.rssiDbm = rssi;
      snprintf(sharedState.ipStr, sizeof(sharedState.ipStr), "%s", ipBuf);
    }
    portEXIT_CRITICAL(&stateMux);

    if (!isOnline) {
      if (wasConnectedBefore) {
        cloudSync.resetSocket();
        wasConnectedBefore = false;
      }
      connectWiFi(false);
    } else if (!wasConnectedBefore) {
      wasConnectedBefore = true;
      consecutiveWifiRetries = 0;
      if (cachedWifiSsid[0] == '\0') {
        persistConnectedWifiCredentials();
      }
      serialLock();
      Serial.printf("Wi-Fi connection restored! IP: %s (RSSI: %d dBm)\n", ipBuf, rssi);
      serialUnlock();
      if (time(nullptr) < 1000000000) {
        configTime(0, 0, "pool.ntp.org", "time.nist.gov");
      }
      portENTER_CRITICAL(&stateMux);
      sharedState.ipDisplayUntilMs = millis() + 3000;
      portEXIT_CRITICAL(&stateMux);
    }

    if (telemetryMailbox != nullptr && xQueueReceive(telemetryMailbox, &frame, pdMS_TO_TICKS(50)) == pdTRUE) {
      esp_task_wdt_reset();
      cloudSync.processFrame(frame, isOnline, offlineQueue);
      esp_task_wdt_reset();
    }
  }
}

void initTaskWatchdog() {
#if defined(ESP_IDF_VERSION_MAJOR) && ESP_IDF_VERSION_MAJOR >= 5
  const esp_task_wdt_config_t wdtCfg = {
    .timeout_ms = WDT_TIMEOUT_SEC * 1000U,
    .idle_core_mask = 0,
    .trigger_panic = true
  };
  if (esp_task_wdt_init(&wdtCfg) == ESP_ERR_INVALID_STATE) {
    esp_task_wdt_reconfigure(&wdtCfg);
  }
#else
  esp_task_wdt_init(WDT_TIMEOUT_SEC, true);
#endif
  esp_task_wdt_add(nullptr);
}

// ============================================================================
// Setup & Core 1 Real-Time 1Hz Sensor + All-in-One 20x4 LCD Loop
// ============================================================================
void setup() {
  Serial.begin(115200);
  delay(200);
  serialMutex = xSemaphoreCreateMutex();

  Serial.println();
  Serial.println("=== WattWatch ESP32 boot (Supabase Edition) ===");
  Serial.printf("Device ID: %s\n", DEVICE_ID);
  // Serial diagnostic format: Code: %06u (pairing code display removed per user preference)
  Serial.println("Continuous 20x4 I2C LCD Live Telemetry (0x27): Active");
  Serial.println("Serial Monitor baud: 115200");

  if (!lcdUi.begin()) {
    Serial.println(F("LCD not found at 0x27 - check SDA=21, SCL=22, VCC=5V, GND (try 0x3F)"));
  }
  lcdUi.showStatus("WattWatch Booting", "Starting Power Meter", "Loading sensors...");

  cloudSync.begin(SUPABASE_URL, TELEMETRY_RPC_PATH, SUPABASE_ANON_KEY, DEVICE_ID, DEVICE_API_KEY);
  WiFi.onEvent(onWiFiEvent);

  const bool wifiOk = connectWiFi(true);
  portENTER_CRITICAL(&stateMux);
  sharedState.isOnline = wifiOk;
  sharedState.offlineStartMs = wifiOk ? 0 : millis();
  portEXIT_CRITICAL(&stateMux);

  if (wifiOk) {
    configTime(0, 0, "pool.ntp.org", "time.nist.gov");
  }

  initTaskWatchdog();
  vTaskPrioritySet(nullptr, 2);

  telemetryMailbox = xQueueCreate(1, sizeof(TelemetryFrame));
  if (telemetryMailbox != nullptr) {
    // Pin CloudSync to Core 1 (prio 1) so Core 0 stays dedicated to Wi-Fi/lwIP and Core 1 loop (prio 2) stays 1Hz deterministic
    xTaskCreatePinnedToCore(cloudSyncTask, "CloudSync", 16384, nullptr, 1, &cloudSyncTaskHandle, 1);
  }

  Serial.println("Supabase permanent device key configured (no 1-hour expiry)");
  Serial.println("Autonomous Local Monitoring initialized (Dual-Core Non-Blocking Sync).");
}

void loop() {
  esp_task_wdt_reset();

  if (millis() - lastSampleTime < SAMPLE_INTERVAL_MS) {
    delay(25);
    return;
  }
  lastSampleTime = millis();

  // Short-circuit on NAN voltage so unplugged AC checks never stall on 5 more PZEM Modbus timeouts
  float voltage = pzem.voltage();
  bool pzemInvalid = isnan(voltage);
  float current = 0.0f;
  float power = 0.0f;
  float energy = lastValidEnergy;
  float frequency = 0.0f;
  float pf = 0.0f;

  if (!pzemInvalid) {
    current = pzem.current();
    power = pzem.power();
    energy = pzem.energy();
    frequency = pzem.frequency();
    pf = pzem.pf();
    pzemInvalid = isnan(current) || isnan(power) || isnan(energy);
  }

  if (!pzemInvalid) {
    if (energy > 0.0f || voltage >= 50.0f || lastValidEnergy == 0.0f) {
      lastValidEnergy = energy;
    }
  } else {
    voltage = 0.0f;
    current = 0.0f;
    power = 0.0f;
    energy = lastValidEnergy;
    frequency = 0.0f;
    pf = 0.0f;
    serialLock();
    Serial.println("PZEM NAN/idle reading; maintaining online device heartbeat with zero load.");
    serialUnlock();
  }

  serialLock();
  Serial.printf("Reading V=%.1f V I=%.3f A P=%.1f W E=%.3f kWh\n", voltage, current, power, energy);
  serialUnlock();

  bool isNtp = false;
  const TelemetryFrame frame = {
    currentTimestampMs(&isNtp),
    isNtp,
    pzemInvalid,
    voltage,
    current,
    power,
    energy,
    frequency,
    pf
  };

  // Backlight stays on permanently — all 6 parameters rendered on a single 4-row screen
  const SharedRuntimeState stateSnapshot = readSharedState();
  lcdUi.renderTelemetry(stateSnapshot, frame, DEVICE_ID);

  if (millis() - lastSendTime < sendInterval) return;
  lastSendTime = millis();

  if (telemetryMailbox != nullptr) {
    xQueueOverwrite(telemetryMailbox, &frame);
  }
}
