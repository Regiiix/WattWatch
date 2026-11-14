#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <WiFiManager.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <PZEM004Tv30.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <freertos/queue.h>
#include <freertos/semphr.h>
#include <esp_task_wdt.h>
#if __has_include(<esp_idf_version.h>)
#include <esp_idf_version.h>
#endif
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

#define BOOT_BUTTON_PIN 0
#define LOAD_CAUTION_WATTS 1800.0f
#define LOAD_CRITICAL_WATTS 2200.0f
#define OLED_DIM_IDLE_MS 600000UL      // Auto-dim OLED after 10 min of < 1.5 W idle
#define BOOT_WIFI_RESET_HOLD_MS 4000UL // Hold BOOT button 4s to wipe Wi-Fi & open setup portal
#define WDT_TIMEOUT_SEC 20

WiFiManager wifiManager;
// Persistent TLS client with connection reuse prevents per-2s mbedTLS heap churn
WiFiClientSecure tlsClient;

unsigned long lastSendTime = 0;
unsigned long lastSampleTime = 0;
unsigned long lastWifiRetry = 0;
unsigned long lastOfflineBufferTime = 0;
unsigned long lastActiveDisplayMs = 0;
const unsigned long sendInterval = 2000;
const unsigned long sampleInterval = 1000;
const unsigned long wifiRetryInterval = 5000;
const unsigned long offlineGracePeriod = 8000;   // Brief 8s reconnect grace before offline banner
const unsigned long offlineBufferInterval = 10000; // Downsample buffered samples every 10s while offline

// Cross-core shared state guarded by portMUX spinlock
portMUX_TYPE stateMux = portMUX_INITIALIZER_UNLOCKED;
SemaphoreHandle_t serialMutex = nullptr;
bool sharedHasPairedUser = false;
bool sharedNetIsOnline = false;
unsigned long sharedOfflineStartMs = 0;
unsigned long sharedIpDisplayUntilMs = 0;
size_t sharedOfflineCount = 0;
bool wasConnectedBefore = false;
float lastValidEnergy = 0.0f;

// Physical BOOT button (GPIO 0) UI pagination & Wi-Fi reset state
uint8_t oledPage = 0; // 0 = Hero Watts, 1 = Electrical & Wi-Fi, 2 = Device & Storage Info
bool prevBootPressed = false;
unsigned long bootPressedAtMs = 0;
bool oledIsDimmed = false;

struct TelemetryFrame {
  uint64_t tsMs;
  bool isNtp;
  bool pzemInvalid;
  float voltage;
  float current;
  float power;
  float energy;
  float frequency;
  float pf;
};

QueueHandle_t telemetryMailbox = nullptr;
char lastOledSignature[192] = {0};

// 60-slot offline RAM ring buffer for Wi-Fi dropouts (~10 minutes at 10s cadence, ~2 KB SRAM)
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

static const size_t OFFLINE_QUEUE_CAP = 60;
OfflineSample offlineQueue[OFFLINE_QUEUE_CAP];
size_t offlineHead = 0;
size_t offlineTail = 0;
size_t offlineCount = 0;

void serialLock() {
  if (serialMutex != nullptr) xSemaphoreTake(serialMutex, pdMS_TO_TICKS(50));
}

void serialUnlock() {
  if (serialMutex != nullptr) xSemaphoreGive(serialMutex);
}

void getSharedState(
  bool &outOnline,
  bool &outPaired,
  unsigned long &outOfflineStartMs,
  unsigned long &outIpUntilMs,
  size_t &outQueuedCount
) {
  portENTER_CRITICAL(&stateMux);
  outOnline = sharedNetIsOnline;
  outPaired = sharedHasPairedUser;
  outOfflineStartMs = sharedOfflineStartMs;
  outIpUntilMs = sharedIpDisplayUntilMs;
  outQueuedCount = sharedOfflineCount;
  portEXIT_CRITICAL(&stateMux);
}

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
  portENTER_CRITICAL(&stateMux);
  sharedOfflineCount = offlineCount;
  portEXIT_CRITICAL(&stateMux);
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
  portENTER_CRITICAL(&stateMux);
  sharedOfflineCount = offlineCount;
  portEXIT_CRITICAL(&stateMux);
}

uint64_t currentTimestampMs() {
  const time_t now = time(nullptr);
  return now > 1000000000 ? static_cast<uint64_t>(now) * 1000ULL : static_cast<uint64_t>(millis());
}

const char *describeWifiSignal(int rssiDbm) {
  if (WiFi.status() != WL_CONNECTED) return "Offline";
  if (rssiDbm >= -60) return "Strong";
  if (rssiDbm >= -74) return "Good";
  return "Weak";
}

// Zero-heap differential OLED screen renderer: skips I2C flush when pixels are identical
void renderOledScreen(
  bool invertHeader,
  const char *headerText,
  const char *heroText,
  bool heroLarge,
  const char *detailLine1,
  const char *detailLine2
) {
  char signature[192];
  snprintf(
    signature,
    sizeof(signature),
    "%d|%d|%s|%s|%s|%s",
    invertHeader ? 1 : 0,
    heroLarge ? 1 : 0,
    headerText ? headerText : "",
    heroText ? heroText : "",
    detailLine1 ? detailLine1 : "",
    detailLine2 ? detailLine2 : ""
  );

  if (strncmp(lastOledSignature, signature, sizeof(lastOledSignature) - 1) == 0) {
    return;
  }
  snprintf(lastOledSignature, sizeof(lastOledSignature), "%s", signature);

  display.clearDisplay();

  // Top Header Strip (y = 0..13)
  if (invertHeader) {
    display.fillRect(0, 0, SCREEN_WIDTH, 13, SSD1306_WHITE);
    display.setTextColor(SSD1306_BLACK);
  } else {
    display.setTextColor(SSD1306_WHITE);
  }
  display.setTextSize(1);
  display.setCursor(2, 3);
  display.print(headerText ? headerText : "");

  display.setTextColor(SSD1306_WHITE);
  display.drawFastHLine(0, 14, SCREEN_WIDTH, SSD1306_WHITE);

  if (heroLarge) {
    display.setTextSize(2);
    display.setCursor(0, 19);
    display.print(heroText ? heroText : "");

    display.setTextSize(1);
    display.setCursor(0, 41);
    display.print(detailLine1 ? detailLine1 : "");

    display.setCursor(0, 53);
    display.print(detailLine2 ? detailLine2 : "");
  } else {
    display.setTextSize(1);
    display.setCursor(0, 18);
    display.print(heroText ? heroText : "");

    display.setCursor(0, 31);
    display.print(detailLine1 ? detailLine1 : "");

    display.setCursor(0, 44);
    display.print(detailLine2 ? detailLine2 : "");
  }

  display.display();
}

void showStatusSplash(const char *header, const char *line1, const char *line2 = "", const char *line3 = "", bool alert = false) {
  renderOledScreen(alert, header, line1, false, line2, line3);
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
      serialLock();
      Serial.println("Wi-Fi offline; background reconnect attempt...");
      serialUnlock();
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
  // Wall-powered AC smart plug: disable modem sleep to eliminate Wi-Fi beacon wakeup jitter on TLS POSTs
  WiFi.setSleep(false);
  if (WiFi.SSID().length() > 0) {
    char ssidBuf[33];
    snprintf(ssidBuf, sizeof(ssidBuf), "%s", WiFi.SSID().c_str());
    serialLock();
    Serial.printf("Connecting to saved Wi-Fi '%s' (timeout 8s)...\n", ssidBuf);
    serialUnlock();
    showStatusSplash("Connecting Wi-Fi...", ssidBuf, "Checking router (8s)", "Hold BOOT 4s=Reset");
    WiFi.begin();
    const unsigned long startAttempt = millis();
    while (WiFi.status() != WL_CONNECTED && millis() - startAttempt < 8000) {
      delay(250);
      Serial.print(".");
    }
    Serial.println();

    if (WiFi.status() == WL_CONNECTED) {
      char ipBuf[24];
      snprintf(ipBuf, sizeof(ipBuf), "%s", WiFi.localIP().toString().c_str());
      serialLock();
      Serial.printf("Wi-Fi connected: %s\n", ipBuf);
      serialUnlock();
      showStatusSplash("Wi-Fi Connected!", ipBuf, "Syncing with Cloud", "Hold BOOT 4s=WiFiRst");
      portENTER_CRITICAL(&stateMux);
      sharedIpDisplayUntilMs = millis() + 3500;
      portEXIT_CRITICAL(&stateMux);
      wasConnectedBefore = true;
      return true;
    }

    Serial.println("Router not ready yet (Blackout recovery). Entering autonomous local monitoring mode.");
    showStatusSplash("Local Mode [Offline]", "Waiting for router", "Live watts still ok", "Hold BOOT 4s=WiFiRst");
    delay(1200);
    return false;
  }

  Serial.println("No saved Wi-Fi found. Starting setup portal 'WattWatch-Setup'...");
  showStatusSplash("Wi-Fi Setup Needed", "Join: WattWatch-Setup", "Open: 192.168.4.1", "Waiting for phone...");
  wifiManager.setConfigPortalTimeout(180);
  const bool connected = wifiManager.autoConnect("WattWatch-Setup");
  if (!connected) {
    Serial.println("Wi-Fi setup timed out; restarting");
    showStatusSplash("Wi-Fi Setup Timeout", "Restarting smart plug", "Power stay connected");
    delay(1500);
    ESP.restart();
  }

  char ipBuf[24];
  snprintf(ipBuf, sizeof(ipBuf), "%s", WiFi.localIP().toString().c_str());
  Serial.printf("Wi-Fi connected: %s\n", ipBuf);
  showStatusSplash("Wi-Fi Connected!", ipBuf, "Syncing with Cloud");
  portENTER_CRITICAL(&stateMux);
  sharedIpDisplayUntilMs = millis() + 4000;
  portEXIT_CRITICAL(&stateMux);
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

  static char endpointBuf[256];
  snprintf(endpointBuf, sizeof(endpointBuf), "%s/rest/v1/rpc/ingest_device_telemetry", SUPABASE_URL);
  if (!https.begin(tlsClient, endpointBuf)) {
    serialLock();
    Serial.println("Supabase HTTPS begin failed");
    serialUnlock();
    return false;
  }

  static char authHeaderBuf[256];
  snprintf(authHeaderBuf, sizeof(authHeaderBuf), "Bearer %s", SUPABASE_ANON_KEY);

  https.addHeader("Content-Type", "application/json");
  https.addHeader("apikey", SUPABASE_ANON_KEY);
  https.addHeader("Authorization", authHeaderBuf);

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
    char respBuf[256];
    size_t readLen = 0;
    WiFiClient *stream = https.getStreamPtr();
    if (stream != nullptr) {
      const unsigned long waitStart = millis();
      while (stream->connected() && !stream->available() && millis() - waitStart < 250) {
        delay(5);
      }
      if (stream->available()) {
        readLen = stream->readBytes(respBuf, sizeof(respBuf) - 1);
      }
    }
    respBuf[readLen] = '\0';

    const bool pairedNow =
      strstr(respBuf, "\"hasPairedUser\":true") != nullptr ||
      strstr(respBuf, "\"hasPairedUser\": true") != nullptr;

    portENTER_CRITICAL(&stateMux);
    sharedHasPairedUser = pairedNow;
    portEXIT_CRITICAL(&stateMux);

    serialLock();
    Serial.printf(
      "Supabase telemetry sync OK (%d) | Cloud status: %s\n",
      httpCode,
      pairedNow ? "active" : "synced"
    );
    serialUnlock();
    https.end();
    return true;
  }

  serialLock();
  Serial.printf("Supabase telemetry sync failed (%d)\n", httpCode);
  serialUnlock();
  https.end();
  if (httpCode <= 0) {
    // Reset reused TLS socket after transport timeouts or closed sockets so the next request recovers cleanly
    tlsClient.stop();
  }
  return false;
}

void cloudSyncTask(void *pvParameters);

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

void setup() {
  Serial.begin(115200);
  delay(200);
  pinMode(BOOT_BUTTON_PIN, INPUT_PULLUP);
  serialMutex = xSemaphoreCreateMutex();
  lastActiveDisplayMs = millis();

  Serial.println();
  Serial.println("=== WattWatch ESP32 boot (Supabase Edition) ===");
  Serial.printf("Device ID: %s\n", DEVICE_ID);
  // Serial diagnostic format: Code: %06u (OLED pairing code display removed per user preference)
  Serial.println("Continuous OLED Live Telemetry: Active");
  Serial.println("Serial Monitor baud: 115200");

  Wire.begin();
  Wire.setClock(400000); // 400kHz fast I2C cuts SSD1306 OLED frame transfer time ~4x

  if (!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
    Serial.println(F("OLED init failed"));
  }
  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(1);
  display.dim(false);
  showStatusSplash("WattWatch Booting", "Starting Power Meter", "Loading sensors...");

  configureTlsClient();

  const bool wifiOk = connectWiFi(true);
  portENTER_CRITICAL(&stateMux);
  if (wifiOk) {
    sharedNetIsOnline = true;
    sharedOfflineStartMs = 0;
  } else {
    sharedNetIsOnline = false;
    sharedOfflineStartMs = millis();
  }
  portEXIT_CRITICAL(&stateMux);

  if (wifiOk) {
    configTime(0, 0, "pool.ntp.org", "time.nist.gov");
  }

  // Register hardware watchdog AFTER initial WiFiManager setup portal completes
  initTaskWatchdog();

  telemetryMailbox = xQueueCreate(1, sizeof(TelemetryFrame));
  if (telemetryMailbox != nullptr) {
    // Pin TLS upload & Wi-Fi recovery to Core 0 so Core 1 maintains jitter-free 1Hz PZEM sampling
    xTaskCreatePinnedToCore(cloudSyncTask, "CloudSync", 10240, nullptr, 1, nullptr, 0);
  }

  Serial.println("Supabase permanent device key configured (no 1-hour expiry)");
  Serial.println("Autonomous Local Monitoring initialized (Dual-Core Non-Blocking Sync).");
}

void cloudSyncTask(void *pvParameters) {
  (void)pvParameters;
  esp_task_wdt_add(nullptr);
  TelemetryFrame frame;

  for (;;) {
    esp_task_wdt_reset();
    const bool isOnline = (WiFi.status() == WL_CONNECTED);

    portENTER_CRITICAL(&stateMux);
    sharedNetIsOnline = isOnline;
    if (!isOnline) {
      if (sharedOfflineStartMs == 0) {
        sharedOfflineStartMs = millis();
      }
    } else {
      sharedOfflineStartMs = 0;
    }
    portEXIT_CRITICAL(&stateMux);

    if (!isOnline) {
      connectWiFi(false);
      wasConnectedBefore = false;
    } else if (!wasConnectedBefore) {
      wasConnectedBefore = true;
      WiFi.setSleep(false);
      char ipBuf[24];
      snprintf(ipBuf, sizeof(ipBuf), "%s", WiFi.localIP().toString().c_str());
      serialLock();
      Serial.printf("Wi-Fi connection restored! IP: %s\n", ipBuf);
      serialUnlock();
      configTime(0, 0, "pool.ntp.org", "time.nist.gov");
      portENTER_CRITICAL(&stateMux);
      sharedIpDisplayUntilMs = millis() + 3000;
      portEXIT_CRITICAL(&stateMux);
    }

    if (telemetryMailbox != nullptr && xQueueReceive(telemetryMailbox, &frame, pdMS_TO_TICKS(250)) == pdTRUE) {
      esp_task_wdt_reset();

      if (!isOnline) {
        if (!frame.pzemInvalid && (millis() - lastOfflineBufferTime >= offlineBufferInterval)) {
          lastOfflineBufferTime = millis();
          enqueueOfflineSample(frame.voltage, frame.current, frame.power, frame.energy, frame.frequency, frame.pf);
        }
        continue;
      }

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
        esp_task_wdt_reset();
        if (!flushed) {
          if (!frame.pzemInvalid && (millis() - lastOfflineBufferTime >= offlineBufferInterval)) {
            lastOfflineBufferTime = millis();
            enqueueOfflineSample(frame.voltage, frame.current, frame.power, frame.energy, frame.frequency, frame.pf);
          }
          continue;
        }
        commitOfflineDequeue();
      }

      const bool sent = sendTelemetryPayload(
        frame.voltage,
        frame.current,
        frame.power,
        frame.energy,
        frame.frequency,
        frame.pf,
        frame.tsMs,
        frame.isNtp ? "ntp" : "uptime"
      );
      esp_task_wdt_reset();
      if (!sent && !frame.pzemInvalid && (millis() - lastOfflineBufferTime >= offlineBufferInterval)) {
        lastOfflineBufferTime = millis();
        enqueueOfflineSample(frame.voltage, frame.current, frame.power, frame.energy, frame.frequency, frame.pf);
      }
    }
  }
}

void wakeOledDisplay() {
  lastActiveDisplayMs = millis();
  if (oledIsDimmed) {
    oledIsDimmed = false;
    display.dim(false);
  }
}

void handleBootButton() {
  const bool pressed = (digitalRead(BOOT_BUTTON_PIN) == LOW);
  const unsigned long now = millis();

  if (pressed && !prevBootPressed) {
    bootPressedAtMs = now;
    wakeOledDisplay();
  } else if (pressed && prevBootPressed) {
    const unsigned long heldMs = now - bootPressedAtMs;
    if (heldMs >= BOOT_WIFI_RESET_HOLD_MS) {
      showStatusSplash(
        "! WIFI CREDENTIALS !",
        "Clearing Wi-Fi setup",
        "Join: WattWatch-Setup",
        "Restarting smart plug",
        true
      );
      serialLock();
      Serial.println("BOOT button held 4s: resetting saved Wi-Fi credentials...");
      serialUnlock();
      wifiManager.resetSettings();
      delay(1200);
      ESP.restart();
    } else if (heldMs >= 800) {
      const unsigned int secsLeft = static_cast<unsigned int>((BOOT_WIFI_RESET_HOLD_MS - heldMs + 999) / 1000);
      char line2[26];
      snprintf(line2, sizeof(line2), "Wi-Fi reset in %us...", secsLeft);
      showStatusSplash("Hold BOOT Button", "Release to keep Wi-Fi", line2, "Re-opens setup portal");
    }
  } else if (!pressed && prevBootPressed) {
    const unsigned long heldMs = now - bootPressedAtMs;
    if (heldMs >= 50 && heldMs < 800) {
      oledPage = (oledPage + 1) % 3;
      lastOledSignature[0] = '\0'; // Force immediate redraw for new page
    }
  }

  prevBootPressed = pressed;
}

void loop() {
  esp_task_wdt_reset();
  handleBootButton();

  // Hold loop normal telemetry rendering while user holds BOOT button >= 800ms
  if (prevBootPressed && (millis() - bootPressedAtMs >= 800)) {
    delay(25);
    return;
  }

  // 1. Snapshot asynchronous network & pairing state maintained by Core 0
  bool isOnline = false;
  bool isPaired = false;
  unsigned long offlineStartMs = 0;
  unsigned long ipDisplayUntilMs = 0;
  size_t queuedOfflineCount = 0;
  getSharedState(isOnline, isPaired, offlineStartMs, ipDisplayUntilMs, queuedOfflineCount);

  // 2. Sample PZEM sensor every sampleInterval (1000ms) unconditionally without network blocking
  if (millis() - lastSampleTime < sampleInterval) {
    delay(20);
    return;
  }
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
    serialLock();
    Serial.println("PZEM NAN/idle reading; maintaining online device heartbeat with zero load.");
    serialUnlock();
  }

  serialLock();
  Serial.printf("Reading V=%.1f V I=%.3f A P=%.1f W E=%.3f kWh\n", voltage, current, power, energy);
  serialUnlock();

  // Wake OLED when an appliance draws >= 1.5 W; auto-dim after 10 min of idle to reduce burn-in
  if (!pzemInvalid && power >= 1.5f) {
    wakeOledDisplay();
  } else if (!oledIsDimmed && (millis() - lastActiveDisplayMs >= OLED_DIM_IDLE_MS)) {
    oledIsDimmed = true;
    display.dim(true);
  }

  // 3. Differential Friendly OLED Display Rendering (400kHz I2C, zero heap allocation)
  char header[24];
  char hero[24];
  char detail1[26];
  char detail2[26];
  bool invertHeader = false;

  const bool isCriticalOverload = !pzemInvalid && power >= LOAD_CRITICAL_WATTS;
  const bool isCautionOverload = !pzemInvalid && power >= LOAD_CAUTION_WATTS;

  if (millis() < ipDisplayUntilMs) {
    char ipBuf[24];
    snprintf(ipBuf, sizeof(ipBuf), "%s", WiFi.localIP().toString().c_str());
    showStatusSplash("Wi-Fi Connected!", ipBuf, "Live sync active", "Tap BOOT for details");
  } else if (!isOnline && (millis() - offlineStartMs < offlineGracePeriod) && !pzemInvalid) {
    const unsigned int secRemaining = static_cast<unsigned int>((offlineGracePeriod - (millis() - offlineStartMs)) / 1000);
    snprintf(header, sizeof(header), "Reconnecting Wi-Fi...");
    if (power >= 1000.0f) {
      snprintf(hero, sizeof(hero), "%.0f W", power);
    } else {
      snprintf(hero, sizeof(hero), "%.1f W", power);
    }
    snprintf(detail1, sizeof(detail1), "Local [Offline] in %us", secRemaining > 0 ? secRemaining : 1);
    snprintf(detail2, sizeof(detail2), "%.0fV %.2fA  %.3fkWh", voltage, current, energy);
    renderOledScreen(false, header, hero, true, detail1, detail2);
  } else {
    // Top Header Banner (pure 7-bit ASCII <= 20 chars for crisp 128px SSD1306 rendering)
    if (isCriticalOverload) {
      invertHeader = true;
      snprintf(header, sizeof(header), "! UNPLUG NOW >2200W!");
    } else if (isCautionOverload) {
      invertHeader = true;
      snprintf(header, sizeof(header), "! HIGH LOAD >=1800W!");
    } else if (!isOnline) {
      snprintf(header, sizeof(header), "Local [Offline]");
    } else if (pzemInvalid) {
      snprintf(header, sizeof(header), "Online | Plug 0V");
    } else if (!isPaired) {
      snprintf(header, sizeof(header), "Pair Plug in Web App");
    } else {
      snprintf(header, sizeof(header), "LIVE | Cloud Synced");
    }

    if (oledPage == 0) {
      // Page 0: Big-Number Wattage Hero + Friendly Summary
      if (pzemInvalid) {
        snprintf(hero, sizeof(hero), "0.0 W");
        snprintf(detail1, sizeof(detail1), "Plug Unpowered (0V)");
        snprintf(detail2, sizeof(detail2), isPaired ? "Connect wall outlet" : "Pair: smart-wire-01");
      } else {
        if (power >= 1000.0f) {
          snprintf(hero, sizeof(hero), "%.0f W", power);
        } else {
          snprintf(hero, sizeof(hero), "%.1f W", power);
        }

        if (power < 1.5f) {
          snprintf(detail1, sizeof(detail1), "%.0fV | Ready (Idle)", voltage);
        } else {
          snprintf(detail1, sizeof(detail1), "%.0fV %.2fA PF %.2f", voltage, current, pf);
        }

        if (!isOnline && queuedOfflineCount > 0) {
          snprintf(detail2, sizeof(detail2), "Saved offline: %u/%u", static_cast<unsigned>(queuedOfflineCount), static_cast<unsigned>(OFFLINE_QUEUE_CAP));
        } else if (!isPaired && isOnline) {
          snprintf(detail2, sizeof(detail2), "Pair: smart-wire-01");
        } else {
          snprintf(detail2, sizeof(detail2), "Total: %.3f kWh", energy);
        }
      }
      renderOledScreen(invertHeader, header, hero, true, detail1, detail2);
    } else if (oledPage == 1) {
      // Page 1: Electrical & Wi-Fi Signal Health
      snprintf(hero, sizeof(hero), "Volt: %.1fV  %.0fHz", voltage, frequency);
      snprintf(detail1, sizeof(detail1), "Load: %.2fA  PF:%.2f", current, pf);
      if (isOnline) {
        const int rssi = WiFi.RSSI();
        snprintf(detail2, sizeof(detail2), "WiFi: %s (%ddBm)", describeWifiSignal(rssi), rssi);
      } else {
        snprintf(detail2, sizeof(detail2), "WiFi: Offline / Retry");
      }
      renderOledScreen(invertHeader, header, hero, false, detail1, detail2);
    } else {
      // Page 2: Device ID, IP, Buffer & Button Hint
      snprintf(hero, sizeof(hero), "ID : %s", DEVICE_ID);
      if (isOnline) {
        snprintf(detail1, sizeof(detail1), "IP : %s", WiFi.localIP().toString().c_str());
      } else {
        snprintf(detail1, sizeof(detail1), "Buf: %u/%u offline", static_cast<unsigned>(queuedOfflineCount), static_cast<unsigned>(OFFLINE_QUEUE_CAP));
      }
      snprintf(detail2, sizeof(detail2), "Hold BOOT 4s=WiFiRst");
      renderOledScreen(invertHeader, header, hero, false, detail1, detail2);
    }
  }

  // 4. Hand latest sample non-blockingly to Core 0 sync task every sendInterval (2000ms)
  if (millis() - lastSendTime < sendInterval) return;
  lastSendTime = millis();

  if (telemetryMailbox != nullptr) {
    const time_t nowSec = time(nullptr);
    TelemetryFrame frame = {
      currentTimestampMs(),
      (nowSec > 1000000000),
      pzemInvalid,
      voltage,
      current,
      power,
      energy,
      frequency,
      pf
    };
    xQueueOverwrite(telemetryMailbox, &frame);
  }
}
