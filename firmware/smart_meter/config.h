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
#define BOOT_BUTTON_PIN 0

#define LOAD_CAUTION_WATTS 1800.0f
#define LOAD_CRITICAL_WATTS 2200.0f
#define LCD_ACTIVE_WAKE_WATTS 1.5f

#define LCD_BACKLIGHT_IDLE_MS 600000UL  // Turn LCD backlight off after 10 min idle
#define BOOT_WIFI_RESET_HOLD_MS 4000UL  // Hold BOOT 4s to reset Wi-Fi credentials
#define WDT_TIMEOUT_SEC 35

#define SAMPLE_INTERVAL_MS 1000UL
#define WIFI_RETRY_INTERVAL_MS 10000UL
#define WIFI_BOOT_TIMEOUT_MS 12000UL
#define OFFLINE_GRACE_PERIOD_MS 15000UL
#define OFFLINE_BUFFER_INTERVAL_MS 10000UL
#define OFFLINE_QUEUE_CAP 60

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
