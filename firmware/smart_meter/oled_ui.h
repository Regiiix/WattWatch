#pragma once

#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <WiFi.h>
#include <Wire.h>
#include "config.h"

// ============================================================================
// Zero-Heap Differential SSD1306 OLED UI Renderer
// ============================================================================
class OledUi {
 public:
  explicit OledUi(Adafruit_SSD1306 &display) : display_(display) {}

  bool begin() {
    Wire.begin();
    Wire.setClock(400000);  // 400kHz fast I2C cuts SSD1306 frame transfer ~4x
    const bool ok = display_.begin(SSD1306_SWITCHCAPVCC, 0x3C);
    display_.setTextColor(SSD1306_WHITE);
    display_.setTextSize(1);
    display_.dim(false);
    lastActiveMs_ = millis();
    return ok;
  }

  void wake() {
    lastActiveMs_ = millis();
    if (isDimmed_) {
      isDimmed_ = false;
      display_.dim(false);
    }
  }

  void updateIdleDim(bool hasActiveLoad) {
    if (hasActiveLoad) {
      wake();
    } else if (!isDimmed_ && (millis() - lastActiveMs_ >= OLED_DIM_IDLE_MS)) {
      isDimmed_ = true;
      display_.dim(true);
    }
  }

  void invalidate() { lastSignature_[0] = '\0'; }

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

  static const char *describeSignal(int rssiDbm) {
    if (WiFi.status() != WL_CONNECTED) return "Offline";
    if (rssiDbm >= -60) return "Strong";
    if (rssiDbm >= -74) return "Good";
    return "Weak";
  }

  void showStatus(
    const char *header,
    const char *line1,
    const char *line2 = "",
    const char *line3 = "",
    bool alert = false
  ) {
    renderScreen(alert, header, line1, false, line2, line3);
  }

  void renderScreen(
    bool invertHeader,
    const char *headerText,
    const char *heroText,
    bool heroLarge,
    const char *detailLine1,
    const char *detailLine2
  ) {
    char sig[192];
    snprintf(
      sig,
      sizeof(sig),
      "%d|%d|%s|%s|%s|%s",
      invertHeader ? 1 : 0,
      heroLarge ? 1 : 0,
      headerText ? headerText : "",
      heroText ? heroText : "",
      detailLine1 ? detailLine1 : "",
      detailLine2 ? detailLine2 : ""
    );

    if (strncmp(lastSignature_, sig, sizeof(lastSignature_) - 1) == 0) {
      return;
    }
    snprintf(lastSignature_, sizeof(lastSignature_), "%s", sig);

    display_.clearDisplay();

    // Top Header Strip (y = 0..13)
    if (invertHeader) {
      display_.fillRect(0, 0, SCREEN_WIDTH, 13, SSD1306_WHITE);
      display_.setTextColor(SSD1306_BLACK);
    } else {
      display_.setTextColor(SSD1306_WHITE);
    }
    display_.setTextSize(1);
    display_.setCursor(2, 3);
    display_.print(headerText ? headerText : "");

    display_.setTextColor(SSD1306_WHITE);
    display_.drawFastHLine(0, 14, SCREEN_WIDTH, SSD1306_WHITE);

    if (heroLarge) {
      display_.setTextSize(2);
      display_.setCursor(0, 19);
      display_.print(heroText ? heroText : "");

      display_.setTextSize(1);
      display_.setCursor(0, 41);
      display_.print(detailLine1 ? detailLine1 : "");

      display_.setCursor(0, 53);
      display_.print(detailLine2 ? detailLine2 : "");
    } else {
      display_.setTextSize(1);
      display_.setCursor(0, 18);
      display_.print(heroText ? heroText : "");

      display_.setCursor(0, 31);
      display_.print(detailLine1 ? detailLine1 : "");

      display_.setCursor(0, 44);
      display_.print(detailLine2 ? detailLine2 : "");
    }

    display_.display();
  }

  void renderTelemetry(
    uint8_t page,
    const SharedRuntimeState &state,
    const TelemetryFrame &frame,
    const char *deviceId
  ) {
    if (millis() < state.ipDisplayUntilMs) {
      char ipBuf[24];
      formatIp(WiFi.localIP(), ipBuf, sizeof(ipBuf));
      showStatus("Wi-Fi Connected!", ipBuf, "Live sync active", "Tap BOOT for details");
      return;
    }

    char header[24];
    char hero[24];
    char detail1[36];
    char detail2[36];

    if (!state.isOnline && (millis() - state.offlineStartMs < OFFLINE_GRACE_PERIOD_MS) && !frame.pzemInvalid) {
      const unsigned int remSec = static_cast<unsigned int>(
        (OFFLINE_GRACE_PERIOD_MS - (millis() - state.offlineStartMs)) / 1000
      );
      snprintf(header, sizeof(header), "Reconnecting Wi-Fi...");
      formatWattsHero(frame.power, hero, sizeof(hero));
      snprintf(detail1, sizeof(detail1), "Local [Offline] in %us", remSec > 0 ? remSec : 1);
      snprintf(detail2, sizeof(detail2), "%.0fV %.2fA  %.3fkWh", frame.voltage, frame.current, frame.energy);
      renderScreen(false, header, hero, true, detail1, detail2);
      return;
    }

    bool invertHeader = false;
    const bool isCritical = !frame.pzemInvalid && frame.power >= LOAD_CRITICAL_WATTS;
    const bool isCaution = !frame.pzemInvalid && frame.power >= LOAD_CAUTION_WATTS;

    if (isCritical) {
      invertHeader = true;
      snprintf(header, sizeof(header), "! UNPLUG NOW >2200W!");
    } else if (isCaution) {
      invertHeader = true;
      snprintf(header, sizeof(header), "! HIGH LOAD >=1800W!");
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
        snprintf(hero, sizeof(hero), "0.0 W");
        snprintf(detail1, sizeof(detail1), "Plug Unpowered (0V)");
        snprintf(detail2, sizeof(detail2), state.isPaired ? "Connect wall outlet" : "Pair: %s", deviceId);
      } else {
        formatWattsHero(frame.power, hero, sizeof(hero));
        if (frame.power < OLED_ACTIVE_WAKE_WATTS) {
          snprintf(detail1, sizeof(detail1), "%.0fV | Ready (Idle)", frame.voltage);
        } else {
          snprintf(detail1, sizeof(detail1), "%.0fV %.2fA PF %.2f", frame.voltage, frame.current, frame.pf);
        }

        if (!state.isOnline && state.offlineCount > 0) {
          snprintf(detail2, sizeof(detail2), "Saved offline: %u/%u", static_cast<unsigned>(state.offlineCount), static_cast<unsigned>(OFFLINE_QUEUE_CAP));
        } else if (!state.isPaired && state.isOnline) {
          snprintf(detail2, sizeof(detail2), "Pair: %s", deviceId);
        } else {
          snprintf(detail2, sizeof(detail2), "Total: %.3f kWh", frame.energy);
        }
      }
      renderScreen(invertHeader, header, hero, true, detail1, detail2);
    } else if (page == 1) {
      snprintf(hero, sizeof(hero), "Volt: %.1fV  %.0fHz", frame.voltage, frame.frequency);
      snprintf(detail1, sizeof(detail1), "Load: %.2fA  PF:%.2f", frame.current, frame.pf);
      if (state.isOnline) {
        const int rssi = WiFi.RSSI();
        snprintf(detail2, sizeof(detail2), "WiFi: %s (%ddBm)", describeSignal(rssi), rssi);
      } else {
        snprintf(detail2, sizeof(detail2), "WiFi: Offline / Retry");
      }
      renderScreen(invertHeader, header, hero, false, detail1, detail2);
    } else {
      snprintf(hero, sizeof(hero), "ID : %s", deviceId);
      if (state.isOnline) {
        char ipBuf[24];
        formatIp(WiFi.localIP(), ipBuf, sizeof(ipBuf));
        snprintf(detail1, sizeof(detail1), "IP : %s", ipBuf);
      } else {
        snprintf(detail1, sizeof(detail1), "Buf: %u/%u offline", static_cast<unsigned>(state.offlineCount), static_cast<unsigned>(OFFLINE_QUEUE_CAP));
      }
      snprintf(detail2, sizeof(detail2), "Hold BOOT 4s=WiFiRst");
      renderScreen(invertHeader, header, hero, false, detail1, detail2);
    }
  }

 private:
  Adafruit_SSD1306 &display_;
  char lastSignature_[192] = {0};
  unsigned long lastActiveMs_ = 0;
  bool isDimmed_ = false;
};
