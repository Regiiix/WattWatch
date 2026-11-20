#pragma once

#include <Arduino.h>
#include <freertos/FreeRTOS.h>
#include <freertos/queue.h>
#include <freertos/semphr.h>
#include <math.h>
#include <time.h>

// ============================================================================
// Hardware Pins, Electrical Thresholds & Timing Constants
// ============================================================================
#define LCD_I2C_ADDR 0x27  // PCF8574 backpack address (0x3F on some boards)
#define LCD_COLS 20
#define LCD_ROWS 4

#define PZEM_RX_PIN 16
#define PZEM_TX_PIN 17

// Wi-Fi Captive Portal Hotspot (Open 1-tap connect with automatic captive portal redirect; 5m idle + auto-extend while connected)
#define WIFI_AP_SSID "WattWatch-Setup"
#define WIFI_PORTAL_TIMEOUT_SEC 300UL
#define WIFI_PORTAL_MAX_CAP_SEC 900UL

#define LOAD_CAUTION_WATTS 1800.0f
#define LOAD_CRITICAL_WATTS 2200.0f
#define LCD_ACTIVE_WAKE_WATTS 1.5f

#define LCD_BACKLIGHT_IDLE_MS 600000UL  // Turn LCD backlight off after 10 min idle
#define WDT_TIMEOUT_SEC 60

#define SAMPLE_INTERVAL_MS 1000UL
#define TELEMETRY_SEND_INTERVAL_MS 1000UL
#define WIFI_RETRY_INTERVAL_MS 10000UL
#define WIFI_BOOT_TIMEOUT_MS 25000UL
#define WIFI_DHCP_WAIT_TIMEOUT_MS 8000UL
#define WIFI_INACTIVE_TIMEOUT_SEC 15U
#define WIFI_RECOVERY_RESTART_RETRIES 12U
#define CLOUD_CONNECT_TIMEOUT_MS 3000UL
#define CLOUD_HANDSHAKE_TIMEOUT_SEC 5UL
#define CLOUD_HTTP_TIMEOUT_MS 4500U
#define CLOUD_DNS_CACHE_TTL_MS 300000UL
#define CLOUD_DNS_REFRESH_COOLDOWN_MS 15000UL
#define CLOUD_DNS_UDP_TIMEOUT_MS 1200UL
#define CLOUD_OFFLINE_FLUSH_MAX_LIVE_MS 2500UL
#define CLOUD_SELF_HEAL_FAILURE_THRESHOLD 6U
#define CLOUD_SELF_HEAL_HARD_WIFI_THRESHOLD 18U
#define CLOUD_SELF_HEAL_COOLDOWN_MS 60000UL
#define OFFLINE_GRACE_PERIOD_MS 8000UL
#define OFFLINE_BUFFER_INTERVAL_MS 10000UL
#define OFFLINE_QUEUE_CAP 60
#define OFFLINE_FLUSH_BATCH_MAX 5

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

struct SharedRuntimeState {
  bool isOnline;
  bool isPaired;
  bool staAssociated;
  uint8_t wifiDiagCode;
  unsigned long offlineStartMs;
  unsigned long ipDisplayUntilMs;
  size_t offlineCount;
  int rssiDbm;
  char ipStr[20];
};

// Defined in smart_meter.ino (single owner of shared cross-core runtime state)
extern portMUX_TYPE stateMux;
extern SemaphoreHandle_t serialMutex;
extern SharedRuntimeState sharedState;

inline void serialLock() {
  if (serialMutex != nullptr) xSemaphoreTake(serialMutex, pdMS_TO_TICKS(50));
}

inline void serialUnlock() {
  if (serialMutex != nullptr) xSemaphoreGive(serialMutex);
}

inline uint64_t currentTimestampMs(bool *outIsNtp = nullptr) {
  const time_t nowSec = time(nullptr);
  const bool validNtp = (nowSec > 1000000000);
  if (outIsNtp != nullptr) *outIsNtp = validNtp;
  return validNtp ? static_cast<uint64_t>(nowSec) * 1000ULL : static_cast<uint64_t>(millis());
}

inline SharedRuntimeState readSharedState() {
  SharedRuntimeState copy;
  portENTER_CRITICAL(&stateMux);
  copy = sharedState;
  portEXIT_CRITICAL(&stateMux);
  return copy;
}

// Volatile byte wipe prevents compiler dead-store elimination when clearing secrets from RAM
inline void zeroizeBuffer(void *buf, size_t len) {
  if (buf == nullptr || len == 0) return;
  volatile uint8_t *p = static_cast<volatile uint8_t *>(buf);
  while (len--) {
    *p++ = 0;
  }
}
