#pragma once

#include <IPAddress.h>
#include <LiquidCrystal_I2C.h>
#include <Wire.h>
#include "config.h"

// ============================================================================
// Differential 20x4 I2C Character LCD (HD44780 + PCF8574 backpack, 0x27) UI
//
//  * Fixed-column layout: labels flush left, values flush right (no jitter).
//  * Custom glyphs: 5-step load bar (slots 1-5), 2-level Wi-Fi icon (6-7).
//    IMPORTANT: Slot 0 is never written to screen. The HD44780 custom char at
//    slot 0 is byte 0x00; writing it via lcd_.write() causes garbled output on
//    many LiquidCrystal_I2C builds because 0x00 is also the C-string null
//    terminator and some internal paths truncate there. Slots 1-7 are safe.
//  * Span-level diffing: only the characters that changed are written.
//  * Header row: status text | page "n/3" | Wi-Fi icon (alerts use full width).
//  * Mode tracking: showStatus vs renderTelemetry invalidate on transition so
//    stale characters from the previous mode never bleed through.
// ============================================================================

// CGRAM slot assignments — slot 0 intentionally left unused (never written)
#define LCD_GLYPH_BAR_1       1   // 1/5-filled cell  (rem==1)
#define LCD_GLYPH_BAR_2       2   // 2/5-filled cell  (rem==2)
#define LCD_GLYPH_BAR_3       3   // 3/5-filled cell  (rem==3)
#define LCD_GLYPH_BAR_4       4   // 4/5-filled cell  (rem==4)
#define LCD_GLYPH_BAR_FULL    5   // fully filled cell
#define LCD_GLYPH_WIFI_WEAK   6   // 1-bar Wi-Fi / weak signal
#define LCD_GLYPH_WIFI_STRONG 7   // 3-bar Wi-Fi / strong signal

// Render mode — used to detect transitions and force a full redraw
enum class LcdMode : uint8_t { None, Status, Telemetry };

class LcdUi {
 public:
  LcdUi() : lcd_(LCD_I2C_ADDR, LCD_COLS, LCD_ROWS) {}

  bool begin() {
    Wire.begin();               // ESP32 default: GPIO 21 (SDA), GPIO 22 (SCL)
    Wire.setClock(100000);      // PCF8574 backpacks rated for 100 kHz std mode

    Wire.beginTransmission(LCD_I2C_ADDR);
    const bool found = (Wire.endTransmission() == 0);

    lcd_.init();
    lcd_.backlight();
    loadGlyphs();
    lcd_.clear();
    backlightOn_  = true;
    lastActiveMs_ = millis();
    mode_         = LcdMode::None;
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

  // Force next render to rewrite every character (called on mode transitions)
  void invalidate() {
    for (uint8_t r = 0; r < LCD_ROWS; r++) {
      memset(lastRows_[r], 0xFE, LCD_COLS);  // 0xFE never matches any real byte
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
    if (!isOnline)       return "Offline";
    if (rssiDbm >= -60)  return "Strong";
    if (rssiDbm >= -74)  return "Good";
    return "Weak";
  }

  // Generic 4-row status screen. Every line is centered; >20 chars truncated.
  void showStatus(
    const char *header,
    const char *line1,
    const char *line2 = "",
    const char *line3 = "",
    bool alert = false
  ) {
    (void)alert;  // No inverse video on character LCD; '!' markers carry it

    // Invalidate when transitioning from telemetry → status
    if (mode_ != LcdMode::Status) {
      mode_ = LcdMode::Status;
      invalidate();
    }

    wake();
    const char *rows[LCD_ROWS] = {header, line1, line2, line3};
    uint8_t buf[LCD_COLS];
    for (uint8_t r = 0; r < LCD_ROWS; r++) {
      centerText(buf, rows[r] ? rows[r] : "");
      commitRow(r, buf);
    }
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

    // Invalidate when transitioning from status → telemetry
    if (mode_ != LcdMode::Telemetry) {
      mode_ = LcdMode::Telemetry;
      invalidate();
    }

    uint8_t buf[LCD_COLS];
    char value[24];
    char text[32];

    // ---- Wi-Fi grace window: show live power while reconnecting ----
    if (!state.isOnline &&
        (millis() - state.offlineStartMs < OFFLINE_GRACE_PERIOD_MS) &&
        !frame.pzemInvalid) {
      const unsigned int remSec = static_cast<unsigned int>(
        (OFFLINE_GRACE_PERIOD_MS - (millis() - state.offlineStartMs)) / 1000
      );
      composeHeader(buf, "Reconnecting", page, state);
      commitRow(0, buf);
      formatWattsHero(frame.power, value, sizeof(value));
      labelValue(buf, "Power", value);
      commitRow(1, buf);
      snprintf(text, sizeof(text), "Local mode in %us", remSec > 0 ? remSec : 1);
      leftText(buf, text);
      commitRow(2, buf);
      snprintf(text, sizeof(text), "%.0fV %.2fA %.3fkWh",
               frame.voltage, frame.current, frame.energy);
      leftText(buf, text);
      commitRow(3, buf);
      return;
    }

    const bool isCritical = !frame.pzemInvalid && frame.power >= LOAD_CRITICAL_WATTS;
    const bool isCaution  = !frame.pzemInvalid && frame.power >= LOAD_CAUTION_WATTS;

    // ---- Row 0: header ----
    if (isCritical) {
      leftText(buf, "! UNPLUG NOW >2200W!");
      wake();
    } else if (isCaution) {
      leftText(buf, "! HIGH LOAD >=1800W!");
      wake();
    } else {
      const char *status;
      if (!state.isOnline) {
        status = "Local Offline";
      } else if (frame.pzemInvalid) {
        status = "Plug 0V Online";
      } else if (!state.isPaired) {
        status = "Pair via App";
      } else {
        status = "LIVE Synced";
      }
      composeHeader(buf, status, page, state);
    }
    commitRow(0, buf);

    if (page == 0) {
      // ---- Page 1/3: power, load bar, summary ----
      if (frame.pzemInvalid) {
        labelValue(buf, "Power", "0.0 W");
        commitRow(1, buf);
        drawLoadBar(buf, 0.0f);
        commitRow(2, buf);
        if (state.isPaired) {
          leftText(buf, "Connect wall outlet");
        } else {
          snprintf(text, sizeof(text), "Pair: %s", deviceId);
          leftText(buf, text);
        }
        commitRow(3, buf);
        return;
      }

      formatWattsHero(frame.power, value, sizeof(value));
      labelValue(buf, "Power", value);
      commitRow(1, buf);

      drawLoadBar(buf, frame.power / LOAD_CRITICAL_WATTS);
      commitRow(2, buf);

      if (!state.isOnline && state.offlineCount > 0) {
        snprintf(text, sizeof(text), "Saved offline %u/%u",
                 static_cast<unsigned>(state.offlineCount),
                 static_cast<unsigned>(OFFLINE_QUEUE_CAP));
      } else if (!state.isPaired && state.isOnline) {
        snprintf(text, sizeof(text), "Pair: %s", deviceId);
      } else if (frame.energy >= 100.0f) {
        snprintf(text, sizeof(text), "%.0fV %.2fA %.2fkWh",
                 frame.voltage, frame.current, frame.energy);
      } else {
        snprintf(text, sizeof(text), "%.0fV %.2fA %.3fkWh",
                 frame.voltage, frame.current, frame.energy);
      }
      leftText(buf, text);
      commitRow(3, buf);

    } else if (page == 1) {
      // ---- Page 2/3: electrical detail ----
      snprintf(value, sizeof(value), "%.1f V", frame.voltage);
      labelValue(buf, "Voltage", value);
      commitRow(1, buf);
      snprintf(value, sizeof(value), "%.3f A", frame.current);
      labelValue(buf, "Current", value);
      commitRow(2, buf);
      snprintf(text, sizeof(text), "PF %.2f    %.0f Hz", frame.pf, frame.frequency);
      leftText(buf, text);
      commitRow(3, buf);

    } else {
      // ---- Page 3/3: device + network ----
      snprintf(text, sizeof(text), "ID %s", deviceId);
      leftText(buf, text);
      commitRow(1, buf);
      if (state.isOnline) {
        snprintf(text, sizeof(text), "IP %s", state.ipStr);
      } else {
        snprintf(text, sizeof(text), "Offline buf %u/%u",
                 static_cast<unsigned>(state.offlineCount),
                 static_cast<unsigned>(OFFLINE_QUEUE_CAP));
      }
      leftText(buf, text);
      commitRow(2, buf);
      leftText(buf, "Hold BOOT 4s=WiFiRst");
      commitRow(3, buf);
    }
  }

 private:
  // ---- Glyph definitions --------------------------------------------------
  void loadGlyphs() {
    // Slot 0 intentionally unused — never create or write byte 0x00 to screen.
    // Bar glyphs: each cell is 5 pixels wide. Bars grow left-to-right.
    static uint8_t bar1[8]    = {0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x00};  // 1 px
    static uint8_t bar2[8]    = {0x18, 0x18, 0x18, 0x18, 0x18, 0x18, 0x18, 0x00};  // 2 px
    static uint8_t bar3[8]    = {0x1C, 0x1C, 0x1C, 0x1C, 0x1C, 0x1C, 0x1C, 0x00};  // 3 px
    static uint8_t bar4[8]    = {0x1E, 0x1E, 0x1E, 0x1E, 0x1E, 0x1E, 0x1E, 0x00};  // 4 px
    static uint8_t barFull[8] = {0x1F, 0x1F, 0x1F, 0x1F, 0x1F, 0x1F, 0x1F, 0x00};  // 5 px (full)
    // Wi-Fi glyphs: ascending dots pattern
    static uint8_t wifiWeak[8]   = {0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x04, 0x04};
    static uint8_t wifiStrong[8] = {0x00, 0x01, 0x05, 0x05, 0x15, 0x15, 0x15, 0x15};
    lcd_.createChar(LCD_GLYPH_BAR_1,       bar1);
    lcd_.createChar(LCD_GLYPH_BAR_2,       bar2);
    lcd_.createChar(LCD_GLYPH_BAR_3,       bar3);
    lcd_.createChar(LCD_GLYPH_BAR_4,       bar4);
    lcd_.createChar(LCD_GLYPH_BAR_FULL,    barFull);
    lcd_.createChar(LCD_GLYPH_WIFI_WEAK,   wifiWeak);
    lcd_.createChar(LCD_GLYPH_WIFI_STRONG, wifiStrong);
    // Reload DDRAM address to row 0 col 0 after createChar (some HD44780 glitch)
    lcd_.setCursor(0, 0);
  }

  // ---- Row composition helpers (all produce exactly LCD_COLS bytes) --------
  static void fillSpaces(uint8_t *buf) { memset(buf, ' ', LCD_COLS); }

  static void leftText(uint8_t *buf, const char *text) {
    fillSpaces(buf);
    for (uint8_t i = 0; i < LCD_COLS && text[i] != '\0'; i++)
      buf[i] = static_cast<uint8_t>(text[i]);
  }

  static void centerText(uint8_t *buf, const char *text) {
    fillSpaces(buf);
    size_t len = strlen(text);
    if (len > LCD_COLS) len = LCD_COLS;
    const size_t start = (LCD_COLS - len) / 2;
    for (size_t i = 0; i < len; i++)
      buf[start + i] = static_cast<uint8_t>(text[i]);
  }

  // Label flush left, value flush right  e.g. "Power         1234.5 W"
  static void labelValue(uint8_t *buf, const char *label, const char *value) {
    fillSpaces(buf);
    size_t vLen = strlen(value);
    if (vLen > LCD_COLS) vLen = LCD_COLS;
    const size_t vStart = LCD_COLS - vLen;
    for (size_t i = 0; i < vLen; i++)
      buf[vStart + i] = static_cast<uint8_t>(value[i]);
    for (size_t i = 0; label[i] != '\0' && i + 1 < vStart; i++)
      buf[i] = static_cast<uint8_t>(label[i]);
  }

  // Header: status text (cols 0-13), page "n/3" (cols 15-17), Wi-Fi (col 19)
  void composeHeader(uint8_t *buf, const char *status, uint8_t page,
                     const SharedRuntimeState &state) {
    fillSpaces(buf);
    for (uint8_t i = 0; i < 14 && status[i] != '\0'; i++)
      buf[i] = static_cast<uint8_t>(status[i]);
    buf[15] = static_cast<uint8_t>('1' + (page % 3));
    buf[16] = '/';
    buf[17] = '3';
    // Wi-Fi icon: col 19.  Offline → 'x', weak/mid → slot 6, strong → slot 7
    if (!state.isOnline) {
      buf[19] = 'x';
    } else if (state.rssiDbm >= -65) {
      buf[19] = LCD_GLYPH_WIFI_STRONG;   // slot 7 — safe
    } else {
      buf[19] = LCD_GLYPH_WIFI_WEAK;     // slot 6 — safe
    }
  }

  // 20-cell × 5-px load bar (100 steps). fraction 0..1 maps to 0..CRITICAL.
  // Uses custom char slots 1-5 (rem 1-4 → slots 1-4; full cells → slot 5).
  // Slot 0 is NEVER written here.
  static void drawLoadBar(uint8_t *buf, float fraction) {
    if (fraction < 0.0f) fraction = 0.0f;
    if (fraction > 1.0f) fraction = 1.0f;
    const int px        = static_cast<int>(fraction * (LCD_COLS * 5) + 0.5f);
    const int fullCells = px / 5;
    const int rem       = px % 5;
    for (uint8_t i = 0; i < LCD_COLS; i++) {
      if (i < static_cast<uint8_t>(fullCells)) {
        buf[i] = LCD_GLYPH_BAR_FULL;             // slot 5 — safe
      } else if (i == static_cast<uint8_t>(fullCells) && rem > 0) {
        buf[i] = static_cast<uint8_t>(rem);       // rem 1→slot1, 2→slot2 … 4→slot4 — safe
      } else {
        buf[i] = '-';                             // empty cell: plain ASCII dash
      }
    }
  }

  // ---- Span-level diff writer ---------------------------------------------
  // Finds first..last changed column and rewrites only that contiguous span.
  void commitRow(uint8_t row, const uint8_t *buf) {
    int first = -1;
    int last  = -1;
    for (int i = 0; i < LCD_COLS; i++) {
      if (lastRows_[row][i] != buf[i]) {
        if (first < 0) first = i;
        last = i;
      }
    }
    if (first < 0) return;  // nothing changed

    lcd_.setCursor(first, row);
    for (int i = first; i <= last; i++) {
      lcd_.write(buf[i]);
      lastRows_[row][i] = buf[i];
    }
  }

  LiquidCrystal_I2C  lcd_;
  uint8_t            lastRows_[LCD_ROWS][LCD_COLS];  // diff shadow
  unsigned long      lastActiveMs_ = 0;
  bool               backlightOn_  = true;
  LcdMode            mode_         = LcdMode::None;
};
