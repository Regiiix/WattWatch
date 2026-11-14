#include <WiFi.h>
#include <WiFiManager.h>
#include <Preferences.h>
#include <esp_wifi.h>
#include <Adafruit_SSD1306.h>
#include <PZEM004Tv30.h>
#include <freertos/task.h>
#include <esp_task_wdt.h>
#if __has_include(<esp_idf_version.h>)
#include <esp_idf_version.h>
#endif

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

#define TELEMETRY_RPC_PATH "/rest/v1/rpc/ingest_device_telemetry"

#include "config.h"
#include "offline_queue.h"
#include "oled_ui.h"
#include "cloud_sync.h"

// ============================================================================
// Hardware Peripherals & Cross-Core Runtime State
// ============================================================================
Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, -1);
OledUi oled(display);
PZEM004Tv30 pzem(Serial2, PZEM_RX_PIN, PZEM_TX_PIN);
WiFiManager wifiManager;
Preferences wifiPrefs;
CloudSyncClient cloudSync;
OfflineQueue offlineQueue;

portMUX_TYPE stateMux = portMUX_INITIALIZER_UNLOCKED;
SemaphoreHandle_t serialMutex = nullptr;
SharedRuntimeState sharedState = {false, false, 0, 0, 0};
QueueHandle_t telemetryMailbox = nullptr;

const unsigned long sendInterval = 2000;
unsigned long lastSendTime = 0;
unsigned long lastSampleTime = 0;
unsigned long lastWifiRetry = 0;
float lastValidEnergy = 0.0f;

// Cached NVS Wi-Fi credentials prevent cold-unplug loss or empty WiFi.SSID()
char cachedWifiSsid[33] = {0};
char cachedWifiPass[65] = {0};
uint8_t consecutiveWifiRetries = 0;
bool wasConnectedBefore = false;
volatile bool wifiStaConnected = false;
volatile bool wifiGotIp = false;
volatile uint8_t lastWifiDisconnectReason = 0;
unsigned long wifiAssocStartedMs = 0;

// Physical BOOT button (GPIO 0) UI pagination & Wi-Fi reset tracking
uint8_t oledPage = 0;  // 0 = Hero Watts, 1 = Electrical & Wi-Fi, 2 = Device Info
bool prevBootPressed = false;
uint8_t bootLowStreak = 0;
unsigned long bootPressedAtMs = 0;

// ============================================================================
// Persistent Wi-Fi NVS Credentials & Radio Stability
// ============================================================================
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
    wifiPrefs.end();
  }
}

bool loadSavedWifiCredentials() {
  cachedWifiSsid[0] = '\0';
  cachedWifiPass[0] = '\0';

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
    snprintf(cachedWifiSsid, sizeof(cachedWifiSsid), "%.*s", 32, reinterpret_cast<const char *>(conf.sta.ssid));
    snprintf(cachedWifiPass, sizeof(cachedWifiPass), "%.*s", 64, reinterpret_cast<const char *>(conf.sta.password));
    saveWifiCredentials(cachedWifiSsid, cachedWifiPass);
    return true;
  }

  if (WiFi.SSID().length() > 0) {
    saveWifiCredentials(WiFi.SSID().c_str(), WiFi.psk().c_str());
    return true;
  }
  return false;
}

void clearSavedWifiCredentials() {
  cachedWifiSsid[0] = '\0';
  cachedWifiPass[0] = '\0';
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
    return;
  }
  if (WiFi.SSID().length() > 0) {
    saveWifiCredentials(WiFi.SSID().c_str(), WiFi.psk().c_str());
  }
}

void enforceStaRadioStability(bool fullRadioReset = false) {
  // Keep runtime STA flash writes disabled (NVS credentials are persisted safely in ww_wifi Preferences)
  WiFi.persistent(false);
  WiFi.softAPdisconnect(true);
  if (fullRadioReset || WiFi.getMode() != WIFI_STA) {
    WiFi.mode(WIFI_OFF);
    vTaskDelay(pdMS_TO_TICKS(150));
    WiFi.mode(WIFI_STA);
    vTaskDelay(pdMS_TO_TICKS(150));
  }
  WiFi.setScanMethod(WIFI_ALL_CHANNEL_SCAN);
  WiFi.setSortMethod(WIFI_CONNECT_AP_BY_SIGNAL);
  WiFi.setMinSecurity(WIFI_AUTH_OPEN);
  WiFi.setTxPower(WIFI_POWER_18_5dBm);
  WiFi.setAutoReconnect(true);
  WiFi.setSleep(false);
  esp_wifi_set_ps(WIFI_PS_NONE);
}

void onWiFiEvent(WiFiEvent_t event, WiFiEventInfo_t info) {
  if (event == ARDUINO_EVENT_WIFI_STA_CONNECTED) {
    wifiStaConnected = true;
    wifiGotIp = false;
    wifiAssocStartedMs = millis();
    WiFi.setSleep(false);
    esp_wifi_set_ps(WIFI_PS_NONE);
  } else if (event == ARDUINO_EVENT_WIFI_STA_GOT_IP) {
    wifiStaConnected = true;
    wifiGotIp = true;
    consecutiveWifiRetries = 0;
    lastWifiDisconnectReason = 0;
    WiFi.setSleep(false);
    esp_wifi_set_ps(WIFI_PS_NONE);
  } else if (event == ARDUINO_EVENT_WIFI_STA_DISCONNECTED) {
    wifiStaConnected = false;
    wifiGotIp = false;
    wifiAssocStartedMs = 0;
    lastWifiDisconnectReason = info.wifi_sta_disconnected.reason;
    serialLock();
    Serial.printf("Wi-Fi event: disconnected (reason=%u)\n", static_cast<unsigned>(lastWifiDisconnectReason));
    serialUnlock();
  }
}

void beginSavedWifiConnection(bool fullRadioReset = false) {
  enforceStaRadioStability(fullRadioReset);
  if (cachedWifiSsid[0] != '\0') {
    // Explicit channel=0, bssid=nullptr clears stale AP BSSID/channel cache after cold power-off
    WiFi.begin(
      cachedWifiSsid,
      cachedWifiPass[0] != '\0' ? cachedWifiPass : nullptr,
      0,
      nullptr,
      true
    );
  } else {
    WiFi.begin();
  }
}

bool connectWiFi(bool allowPortal = false) {
  if (WiFi.status() == WL_CONNECTED) return true;

  if (!allowPortal) {
    if (wifiStaConnected && !wifiGotIp && wifiAssocStartedMs != 0 && (millis() - wifiAssocStartedMs < 12000UL)) {
      return false;
    }
    if (millis() - lastWifiRetry >= WIFI_RETRY_INTERVAL_MS) {
      lastWifiRetry = millis();
      if (cachedWifiSsid[0] == '\0') {
        loadSavedWifiCredentials();
      }
      consecutiveWifiRetries++;
      serialLock();
      Serial.printf(
        "Wi-Fi offline; background reconnect #%u (last reason=%u)...\n",
        static_cast<unsigned>(consecutiveWifiRetries),
        static_cast<unsigned>(lastWifiDisconnectReason)
      );
      serialUnlock();

      bool needFullReset = false;
      if (consecutiveWifiRetries >= 3) {
        consecutiveWifiRetries = 0;
        WiFi.disconnect(false, false);
        vTaskDelay(pdMS_TO_TICKS(150));
        needFullReset = true;
      }
      beginSavedWifiConnection(needFullReset);
    }
    return false;
  }

  enforceStaRadioStability(true);

  if (loadSavedWifiCredentials()) {
    serialLock();
    Serial.printf("Connecting to saved Wi-Fi '%s' (timeout 20s)...\n", cachedWifiSsid);
    serialUnlock();
    oled.showStatus("Connecting Wi-Fi...", cachedWifiSsid, "Checking router (20s)", "Hold BOOT 4s=Reset");
    lastWifiRetry = millis();
    beginSavedWifiConnection(false);

    const unsigned long startAttempt = millis();
    while (WiFi.status() != WL_CONNECTED && millis() - startAttempt < WIFI_BOOT_TIMEOUT_MS) {
      delay(250);
      Serial.print(".");
    }
    Serial.println();

    if (WiFi.status() == WL_CONNECTED) {
      enforceStaRadioStability(false);
      persistConnectedWifiCredentials();
      char ipBuf[24];
      OledUi::formatIp(WiFi.localIP(), ipBuf, sizeof(ipBuf));
      serialLock();
      Serial.printf("Wi-Fi connected: %s\n", ipBuf);
      serialUnlock();
      oled.showStatus("Wi-Fi Connected!", ipBuf, "Syncing with Cloud", "Hold BOOT 4s=WiFiRst");
      portENTER_CRITICAL(&stateMux);
      sharedState.ipDisplayUntilMs = millis() + 3500;
      portEXIT_CRITICAL(&stateMux);
      wasConnectedBefore = true;
      consecutiveWifiRetries = 0;
      lastWifiRetry = millis();
      return true;
    }

    // Prevent Core 0 cloudSyncTask from aborting an active DHCP handshake right after setup()
    lastWifiRetry = millis();
    Serial.printf(
      "Router not ready yet (Blackout recovery, reason=%u). Entering autonomous local monitoring mode.\n",
      static_cast<unsigned>(lastWifiDisconnectReason)
    );
    oled.showStatus("Local Mode [Offline]", "Waiting for router", "Live watts still ok", "Hold BOOT 4s=WiFiRst");
    delay(1200);
    return false;
  }

  Serial.println("No saved Wi-Fi found. Starting setup portal 'WattWatch-Setup'...");
  oled.showStatus("Wi-Fi Setup Portal", "Join: WattWatch-Setup", "Open: 192.168.4.1", "Enter Wi-Fi details");
  WiFi.persistent(true);
  wifiManager.setConfigPortalTimeout(180);
  if (!wifiManager.autoConnect("WattWatch-Setup")) {
    Serial.println("Wi-Fi setup timed out; restarting");
    oled.showStatus("Wi-Fi Setup Timeout", "Restarting smart plug", "Please keep plugged");
    delay(1500);
    ESP.restart();
  }

  enforceStaRadioStability(true);
  persistConnectedWifiCredentials();
  beginSavedWifiConnection(false);

  const unsigned long portalWaitStart = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - portalWaitStart < 10000UL) {
    delay(200);
  }

  char ipBuf[24];
  OledUi::formatIp(WiFi.localIP(), ipBuf, sizeof(ipBuf));
  Serial.printf("Wi-Fi connected: %s\n", ipBuf);
  oled.showStatus("Wi-Fi Connected!", ipBuf, "Syncing with Cloud");
  portENTER_CRITICAL(&stateMux);
  sharedState.ipDisplayUntilMs = millis() + 4000;
  portEXIT_CRITICAL(&stateMux);
  wasConnectedBefore = true;
  consecutiveWifiRetries = 0;
  lastWifiRetry = millis();
  return true;
}

// ============================================================================
// Core 0 Background Cloud Sync & Recovery Task
// ============================================================================
void cloudSyncTask(void *pvParameters) {
  (void)pvParameters;
  esp_task_wdt_add(nullptr);
  TelemetryFrame frame;

  for (;;) {
    esp_task_wdt_reset();
    const bool isOnline = (WiFi.status() == WL_CONNECTED);

    portENTER_CRITICAL(&stateMux);
    sharedState.isOnline = isOnline;
    sharedState.offlineStartMs = isOnline ? 0 : (sharedState.offlineStartMs == 0 ? millis() : sharedState.offlineStartMs);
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
      enforceStaRadioStability();
      if (cachedWifiSsid[0] == '\0') {
        persistConnectedWifiCredentials();
      }
      char ipBuf[24];
      OledUi::formatIp(WiFi.localIP(), ipBuf, sizeof(ipBuf));
      serialLock();
      Serial.printf("Wi-Fi connection restored! IP: %s\n", ipBuf);
      serialUnlock();
      configTime(0, 0, "pool.ntp.org", "time.nist.gov");
      portENTER_CRITICAL(&stateMux);
      sharedState.ipDisplayUntilMs = millis() + 3000;
      portEXIT_CRITICAL(&stateMux);
    }

    if (telemetryMailbox != nullptr && xQueueReceive(telemetryMailbox, &frame, pdMS_TO_TICKS(250)) == pdTRUE) {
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

void handleBootButton() {
  const unsigned long now = millis();
  const bool rawLow = (digitalRead(BOOT_BUTTON_PIN) == LOW);
  if (rawLow && now >= 5000UL) {
    if (bootLowStreak < 4) bootLowStreak++;
  } else {
    bootLowStreak = 0;
  }
  const bool pressed = (bootLowStreak >= 4);

  if (pressed && !prevBootPressed) {
    bootPressedAtMs = now;
    oled.wake();
  } else if (pressed && prevBootPressed) {
    const unsigned long heldMs = now - bootPressedAtMs;
    if (heldMs >= BOOT_WIFI_RESET_HOLD_MS) {
      oled.showStatus("! WIFI CREDENTIALS !", "Clearing Wi-Fi setup", "Join: WattWatch-Setup", "Restarting smart plug", true);
      serialLock();
      Serial.println("BOOT button held 4s: clearing NVS Wi-Fi credentials...");
      serialUnlock();
      clearSavedWifiCredentials();
      delay(1200);
      ESP.restart();
    } else if (heldMs >= 800) {
      const unsigned int secsLeft = static_cast<unsigned int>((BOOT_WIFI_RESET_HOLD_MS - heldMs + 999) / 1000);
      char line2[36];
      snprintf(line2, sizeof(line2), "Wi-Fi reset in %us...", secsLeft);
      oled.showStatus("Hold BOOT Button", "Release to keep Wi-Fi", line2, "Re-opens setup portal");
    }
  } else if (!pressed && prevBootPressed) {
    const unsigned long heldMs = now - bootPressedAtMs;
    if (heldMs >= 50 && heldMs < 800) {
      oledPage = (oledPage + 1) % 3;
      oled.invalidate();
    }
  }
  prevBootPressed = pressed;
}

// ============================================================================
// Setup & Core 1 Real-Time 1Hz Sensor + OLED Loop
// ============================================================================
void setup() {
  Serial.begin(115200);
  delay(200);
  pinMode(BOOT_BUTTON_PIN, INPUT_PULLUP);
  serialMutex = xSemaphoreCreateMutex();

  Serial.println();
  Serial.println("=== WattWatch ESP32 boot (Supabase Edition) ===");
  Serial.printf("Device ID: %s\n", DEVICE_ID);
  // Serial diagnostic format: Code: %06u (OLED pairing code display removed per user preference)
  Serial.println("Continuous OLED Live Telemetry: Active");
  Serial.println("Serial Monitor baud: 115200");

  if (!oled.begin()) {
    Serial.println(F("OLED init failed"));
  }
  oled.showStatus("WattWatch Booting", "Starting Power Meter", "Loading sensors...");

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

  telemetryMailbox = xQueueCreate(1, sizeof(TelemetryFrame));
  if (telemetryMailbox != nullptr) {
    xTaskCreatePinnedToCore(cloudSyncTask, "CloudSync", 12288, nullptr, 1, nullptr, 0);
  }

  Serial.println("Supabase permanent device key configured (no 1-hour expiry)");
  Serial.println("Autonomous Local Monitoring initialized (Dual-Core Non-Blocking Sync).");
}

void loop() {
  esp_task_wdt_reset();
  handleBootButton();

  if (prevBootPressed && (millis() - bootPressedAtMs >= 800)) {
    delay(25);
    return;
  }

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

  oled.updateIdleDim(!pzemInvalid && power >= OLED_ACTIVE_WAKE_WATTS);
  const SharedRuntimeState stateSnapshot = readSharedState();
  oled.renderTelemetry(oledPage, stateSnapshot, frame, DEVICE_ID);

  if (millis() - lastSendTime < sendInterval) return;
  lastSendTime = millis();

  if (telemetryMailbox != nullptr) {
    xQueueOverwrite(telemetryMailbox, &frame);
  }
}
