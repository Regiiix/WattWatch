#pragma once

#include <IPAddress.h>
#include <LiquidCrystal_I2C.h>
#include <Wire.h>
#include "config.h"

// ============================================================================
// Differential 20x4 I2C Character LCD (HD44780 + PCF8574 backpack, 0x27) UI
// Only rows whose text changed are rewritten, so the panel never flickers and
// the I2C bus stays quiet between PZEM samples.
// ============================================================================
class LcdUi {
 public:
  LcdUi() : lcd_(LCD_I2C_ADDR, LCD_COLS, LCD_ROWS) {}

  bool begin() {
    Wire.begin();  // ESP32 default I2C: GPIO 21 (SDA), GPIO 22 (SCL)
    Wire.setClock(100000);  // PCF8574 backpacks are rated for 100 kHz standard mode

    Wire.beginTransmission(LCD_I2C_ADDR);
    const bool found = (Wire.endTransmission() == 0);

    lcd_.init();
    lcd_.backlight();
    lcd_.clear();
    backlightOn_ = true;
    lastActiveMs_ = millis();
    invalidate();
    return found;
  }

  void wake() {
    lastActiveMs_ = millis();
    if (!backlightOn_) {
      backlightOn_ = true;
      lcd_.backlight();
    }
  }

  void updateIdleDim(bool hasActiveLoad) {
    if (hasActiveLoad) {
      wake();
    } else if (backlightOn_ && (millis() - lastActiveMs_ >= LCD_BACKLIGHT_IDLE_MS)) {
      backlightOn_ = false;
      lcd_.noBacklight();
    }
  }

  void invalidate() {
    for (uint8_t r = 0; r < LCD_ROWS; r++) {
      lastRows_[r][0] = '\0';
      rowValid_[r] = false;
    }
  }

  static void formatIp(IPAddress ip, char *outBuf, size_t len) {
    snprintf(outBuf, len, "%u.%u.%u.%u", ip[0], ip[1], ip[2], ip[3]);
  }

  static void formatWattsHero(float watts, char *outBuf, size_t len) {
    if (watts >= 1000.0f) {
      snprintf(outBuf, len, "%.0f W", watts);
    } else {
      snprintf(outBuf, len, "%.1f W", watts);
    }
  }

  static const char *describeSignal(int rssiDbm, bool isOnline) {
    if (!isOnline) return "Offline";
    if (rssiDbm >= -60) return "Strong";
    if (rssiDbm >= -74) return "Good";
    return "Weak";
  }

  // Generic 4-row status screen (header + 3 lines). Lines longer than 20 chars are truncated.
  void showStatus(
    const char *header,
    const char *line1,
    const char *line2 = "",
    const char *line3 = "",
    bool alert = false
  ) {
    wake();
    renderRows(header, line1, line2, line3);
    (void)alert;  // Character LCD has no inverse video; alert text already carries '!' markers
  }

  void renderTelemetry(
    uint8_t page,
    const SharedRuntimeState &state,
    const TelemetryFrame &frame,
    const char *deviceId
  ) {
    if (millis() < state.ipDisplayUntilMs) {
      showStatus("Wi-Fi Connected!", state.ipStr, "Live sync active", "Tap BOOT for details");
      return;
    }

    char header[24];
    char row1[40];
    char row2[40];
    char row3[40];

    if (!state.isOnline && (millis() - state.offlineStartMs < OFFLINE_GRACE_PERIOD_MS) && !frame.pzemInvalid) {
      const unsigned int remSec = static_cast<unsigned int>(
        (OFFLINE_GRACE_PERIOD_MS - (millis() - state.offlineStartMs)) / 1000
      );
      char watts[16];
      formatWattsHero(frame.power, watts, sizeof(watts));
      snprintf(header, sizeof(header), "Reconnecting Wi-Fi..");
      snprintf(row1, sizeof(row1), "Power: %s", watts);
      snprintf(row2, sizeof(row2), "Local [Offline] %us", remSec > 0 ? remSec : 1);
      snprintf(row3, sizeof(row3), "%.0fV %.2fA %.3fkWh", frame.voltage, frame.current, frame.energy);
      renderRows(header, row1, row2, row3);
      return;
    }

    const bool isCritical = !frame.pzemInvalid && frame.power >= LOAD_CRITICAL_WATTS;
    const bool isCaution = !frame.pzemInvalid && frame.power >= LOAD_CAUTION_WATTS;

    if (isCritical) {
      snprintf(header, sizeof(header), "! UNPLUG NOW >2200W!");
      wake();  // Keep the warning visible even after idle backlight timeout
    } else if (isCaution) {
      snprintf(header, sizeof(header), "! HIGH LOAD >=1800W!");
      wake();
    } else if (!state.isOnline) {
      snprintf(header, sizeof(header), "Local [Offline]");
    } else if (frame.pzemInvalid) {
      snprintf(header, sizeof(header), "Online | Plug 0V");
    } else if (!state.isPaired) {
      snprintf(header, sizeof(header), "Pair Plug in Web App");
    } else {
      snprintf(header, sizeof(header), "LIVE | Cloud Synced");
    }

    if (page == 0) {
      if (frame.pzemInvalid) {
        snprintf(row1, sizeof(row1), "Power: 0.0 W");
        snprintf(row2, sizeof(row2), "Plug Unpowered (0V)");
        snprintf(row3, sizeof(row3), state.isPaired ? "Connect wall outlet" : "Pair: %s", deviceId);
      } else {
        char watts[16];
        formatWattsHero(frame.power, watts, sizeof(watts));
        snprintf(row1, sizeof(row1), "Power: %s", watts);
        if (frame.power < LCD_ACTIVE_WAKE_WATTS) {
          snprintf(row2, sizeof(row2), "%.0fV | Ready (Idle)", frame.voltage);
        } else {
          snprintf(row2, sizeof(row2), "%.0fV %.2fA PF %.2f", frame.voltage, frame.current, frame.pf);
        }

        if (!state.isOnline && state.offlineCount > 0) {
          snprintf(row3, sizeof(row3), "Saved offline:%u/%u", static_cast<unsigned>(state.offlineCount), static_cast<unsigned>(OFFLINE_QUEUE_CAP));
        } else if (!state.isPaired && state.isOnline) {
          snprintf(row3, sizeof(row3), "Pair: %s", deviceId);
        } else {
          snprintf(row3, sizeof(row3), "Total: %.3f kWh", frame.energy);
        }
      }
    } else if (page == 1) {
      snprintf(row1, sizeof(row1), "Volt:%.1fV  %.0fHz", frame.voltage, frame.frequency);
      snprintf(row2, sizeof(row2), "Load:%.2fA PF:%.2f", frame.current, frame.pf);
      if (state.isOnline) {
        snprintf(row3, sizeof(row3), "WiFi:%s (%ddBm)", describeSignal(state.rssiDbm, true), state.rssiDbm);
      } else {
        snprintf(row3, sizeof(row3), "WiFi: Offline/Retry");
      }
    } else {
      snprintf(row1, sizeof(row1), "ID: %s", deviceId);
      if (state.isOnline) {
        snprintf(row2, sizeof(row2), "IP: %s", state.ipStr);
      } else {
        snprintf(row2, sizeof(row2), "Buf: %u/%u offline", static_cast<unsigned>(state.offlineCount), static_cast<unsigned>(OFFLINE_QUEUE_CAP));
      }
      snprintf(row3, sizeof(row3), "Hold BOOT 4s=WiFiRst");
    }

    renderRows(header, row1, row2, row3);
  }

 private:
  void renderRows(const char *r0, const char *r1, const char *r2, const char *r3) {
    const char *rows[LCD_ROWS] = {r0, r1, r2, r3};
    for (uint8_t r = 0; r < LCD_ROWS; r++) {
      writeRow(r, rows[r] ? rows[r] : "");
    }
  }

  void writeRow(uint8_t row, const char *text) {
    char padded[LCD_COLS + 1];
    size_t i = 0;
    for (; i < LCD_COLS && text[i] != '\0'; i++) padded[i] = text[i];
    for (; i < LCD_COLS; i++) padded[i] = ' ';
    padded[LCD_COLS] = '\0';

    if (rowValid_[row] && strncmp(lastRows_[row], padded, LCD_COLS) == 0) return;
    memcpy(lastRows_[row], padded, LCD_COLS + 1);
    rowValid_[row] = true;

    lcd_.setCursor(0, row);
    lcd_.print(padded);
  }

  LiquidCrystal_I2C lcd_;
  char lastRows_[LCD_ROWS][LCD_COLS + 1] = {{0}};
  bool rowValid_[LCD_ROWS] = {false};
  unsigned long lastActiveMs_ = 0;
  bool backlightOn_ = true;
};
