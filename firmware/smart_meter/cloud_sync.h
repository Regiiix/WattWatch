#pragma once

#include <HTTPClient.h>
#include <Preferences.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <esp_task_wdt.h>
#include "config.h"
#include "offline_queue.h"

// ============================================================================
// Persistent TLS Cloud Sync Client & Offline Flushing Engine
// ============================================================================
class CloudSyncClient {
 public:
  void begin(
    const char *supabaseUrl,
    const char *rpcPath,
    const char *anonKey,
    const char *deviceId,
    const char *deviceApiKey
  ) {
    anonKey_ = anonKey;
    deviceId_ = deviceId;
    deviceApiKey_ = deviceApiKey;
    snprintf(endpointUrl_, sizeof(endpointUrl_), "%s%s", supabaseUrl, rpcPath);
    snprintf(authHeader_, sizeof(authHeader_), "Bearer %s", anonKey);

    Preferences statePrefs;
    if (statePrefs.begin("ww_state", true)) {
      cachedPaired_ = statePrefs.getBool("paired", false);
      statePrefs.end();
    }
    portENTER_CRITICAL(&stateMux);
    sharedState.isPaired = cachedPaired_;
    portEXIT_CRITICAL(&stateMux);

#ifdef WATTWATCH_ROOT_CA_PEM
    tlsClient_.setCACert(WATTWATCH_ROOT_CA_PEM);
#else
    tlsClient_.setInsecure();
#endif
    tlsClient_.setHandshakeTimeout(3);      // Seconds: fail fast on stalled TLS handshakes
    tlsClient_.setConnectionTimeout(2000);  // Milliseconds
    tlsClient_.setTimeout(2000);            // Milliseconds stream read timeout

    https_.setReuse(true);
    https_.setConnectTimeout(2000);
    https_.setTimeout(2000);
  }

  void resetSocket() {
    https_.end();
    tlsClient_.stop();
  }

  bool sendFrame(const TelemetryFrame &frame) {
    if (WiFi.status() != WL_CONNECTED) return false;

    int httpCode = 0;
    if (sendFrameOnce(frame, useKeepAlive_, httpCode)) {
      consecutiveConnErrors_ = 0;
      if (!useKeepAlive_ && ++nonKeepAliveSuccess_ >= 5) {
        nonKeepAliveSuccess_ = 0;
        useKeepAlive_ = true;
      }
      return true;
    }

    // Reused TLS keep-alive sockets silently drop behind Cloudflare/NAT; reset & retry once cleanly
    tlsClient_.stop();
    if (httpCode <= 0 && WiFi.status() == WL_CONNECTED) {
      esp_task_wdt_reset();
      vTaskDelay(pdMS_TO_TICKS(60));
      int retryCode = 0;
      if (sendFrameOnce(frame, false, retryCode)) {
        consecutiveConnErrors_ = 0;
        nonKeepAliveSuccess_ = 0;
        useKeepAlive_ = true;
        return true;
      }
      httpCode = retryCode;
    }

    if (httpCode <= 0) {
      consecutiveConnErrors_++;
      if (consecutiveConnErrors_ >= 2) {
        useKeepAlive_ = false;
        nonKeepAliveSuccess_ = 0;
      }
    }
    return false;
  }

  void processFrame(const TelemetryFrame &frame, bool isOnline, OfflineQueue &queue) {
    if (!isOnline) {
      queue.maybeEnqueue(frame);
      return;
    }

    // Send live telemetry FIRST so cloud presence and pairing state update immediately
    const unsigned long sendStartMs = millis();
    esp_task_wdt_reset();
    if (!sendFrame(frame)) {
      queue.maybeEnqueue(frame);
      return;
    }
    const unsigned long liveSendElapsedMs = millis() - sendStartMs;

    // Only flush 1 queued offline sample when the live upload completed briskly (<1500ms)
    TelemetryFrame buffered;
    if (liveSendElapsedMs < 1500UL && WiFi.status() == WL_CONNECTED && queue.peek(buffered)) {
      // Convert pre-NTP uptime timestamps once NTP locks so Postgres backfill accepts them
      const time_t nowSec = time(nullptr);
      if (!buffered.isNtp && nowSec > 1000000000) {
        const unsigned long nowUptimeMs = millis();
        const uint64_t ageMs = nowUptimeMs >= buffered.tsMs
          ? static_cast<uint64_t>(nowUptimeMs - buffered.tsMs)
          : 0ULL;
        const uint64_t nowEpochMs = static_cast<uint64_t>(nowSec) * 1000ULL;
        buffered.tsMs = nowEpochMs > ageMs ? (nowEpochMs - ageMs) : nowEpochMs;
        buffered.isNtp = true;
      }
      esp_task_wdt_reset();
      if (sendFrame(buffered)) {
        queue.commitDequeue();
      }
      esp_task_wdt_reset();
    }
  }

 private:
  void persistPairedStateIfChanged(bool paired) {
    if (paired == cachedPaired_) return;
    cachedPaired_ = paired;
    Preferences statePrefs;
    if (statePrefs.begin("ww_state", false)) {
      statePrefs.putBool("paired", paired);
      statePrefs.end();
    }
  }

  void updatePairingFromResponse(const char *body) {
    if (body == nullptr || body[0] == '\0') return;
    const bool hasTrue =
      strstr(body, "\"hasPairedUser\":true") != nullptr ||
      strstr(body, "\"hasPairedUser\": true") != nullptr;
    const bool hasFalse =
      strstr(body, "\"hasPairedUser\":false") != nullptr ||
      strstr(body, "\"hasPairedUser\": false") != nullptr;

    if (!hasTrue && !hasFalse) {
      // Incomplete or unrecognized HTTP payload: preserve existing pairing state
      return;
    }

    bool nextPaired = cachedPaired_;
    if (hasTrue) {
      unpairStreak_ = 0;
      nextPaired = true;
    } else {
      unpairStreak_++;
      nextPaired = false;
    }

    portENTER_CRITICAL(&stateMux);
    sharedState.isPaired = nextPaired;
    portEXIT_CRITICAL(&stateMux);
    persistPairedStateIfChanged(nextPaired);
  }

  static void escapeJsonString(const char *src, char *dst, size_t dstLen) {
    if (dst == nullptr || dstLen == 0) return;
    if (src == nullptr) {
      dst[0] = '\0';
      return;
    }
    size_t j = 0;
    for (size_t i = 0; src[i] != '\0' && j + 2 < dstLen; i++) {
      const char c = src[i];
      if (c == '"' || c == '\\') {
        dst[j++] = '\\';
        dst[j++] = c;
      } else if (static_cast<unsigned char>(c) >= 0x20) {
        dst[j++] = c;
      }
    }
    dst[j] = '\0';
  }

  bool sendFrameOnce(const TelemetryFrame &frame, bool reuseSocket, int &outHttpCode) {
#ifdef WATTWATCH_ROOT_CA_PEM
    if (time(nullptr) > 1000000000) {
      tlsClient_.setCACert(WATTWATCH_ROOT_CA_PEM);
    } else {
      tlsClient_.setInsecure();
    }
#endif
    if (reuseSocket && !tlsClient_.connected()) {
      https_.end();
      tlsClient_.stop();
    }
    https_.setReuse(reuseSocket);
    https_.setConnectTimeout(2000);
    https_.setTimeout(2000);

    if (!https_.begin(tlsClient_, endpointUrl_)) {
      outHttpCode = -1;
      https_.end();
      serialLock();
      Serial.println("Supabase HTTPS begin failed");
      serialUnlock();
      return false;
    }

    https_.addHeader("Content-Type", "application/json");
    https_.addHeader("apikey", anonKey_);
    https_.addHeader("Authorization", authHeader_);
    if (!reuseSocket) {
      https_.addHeader("Connection", "close");
    }

    char safeDeviceId[64];
    char safeDeviceKey[128];
    escapeJsonString(deviceId_, safeDeviceId, sizeof(safeDeviceId));
    escapeJsonString(deviceApiKey_, safeDeviceKey, sizeof(safeDeviceKey));

    char payload[512];
    snprintf(
      payload,
      sizeof(payload),
      "{\"p_device_id\":\"%s\",\"p_device_key\":\"%s\",\"p_voltage\":%.2f,\"p_current\":%.3f,\"p_power\":%.2f,\"p_energy\":%.4f,\"p_frequency\":%.1f,\"p_pf\":%.2f,\"p_pairing_code\":null,\"p_updated_at_ms\":%llu,\"p_timestamp_source\":\"%s\"}",
      safeDeviceId,
      safeDeviceKey,
      isnan(frame.voltage) ? 0.0f : frame.voltage,
      isnan(frame.current) ? 0.0f : frame.current,
      isnan(frame.power) ? 0.0f : frame.power,
      isnan(frame.energy) ? 0.0f : frame.energy,
      isnan(frame.frequency) ? 60.0f : frame.frequency,
      isnan(frame.pf) ? 0.0f : frame.pf,
      static_cast<unsigned long long>(frame.tsMs),
      frame.isNtp ? "ntp" : "uptime"
    );

    const int httpCode = https_.POST(reinterpret_cast<uint8_t *>(payload), strlen(payload));
    zeroizeBuffer(safeDeviceKey, sizeof(safeDeviceKey));
    zeroizeBuffer(payload, sizeof(payload));
    outHttpCode = httpCode;
    if (httpCode >= 200 && httpCode < 300) {
      // getString() cleanly drains chunked / Content-Length responses so reused TLS sockets stay synced
      const String resp = https_.getString();
      updatePairingFromResponse(resp.c_str());

      const SharedRuntimeState snap = readSharedState();
      serialLock();
      Serial.printf("Supabase telemetry sync OK (%d) | Cloud status: %s\n", httpCode, snap.isPaired ? "active" : "synced");
      serialUnlock();
      https_.end();
      return true;
    }

    serialLock();
    Serial.printf("Supabase telemetry sync failed (%d)\n", httpCode);
    serialUnlock();
    https_.end();
    // Always drop the TLS socket on any non-2xx error so unread error bodies cannot poison keep-alive framing
    tlsClient_.stop();
    useKeepAlive_ = false;
    nonKeepAliveSuccess_ = 0;
    return false;
  }

  WiFiClientSecure tlsClient_;
  HTTPClient https_;
  char endpointUrl_[384] = {0};
  char authHeader_[512] = {0};
  const char *anonKey_ = nullptr;
  const char *deviceId_ = nullptr;
  const char *deviceApiKey_ = nullptr;
  bool cachedPaired_ = false;
  bool useKeepAlive_ = true;
  uint8_t unpairStreak_ = 0;
  uint8_t consecutiveConnErrors_ = 0;
  uint8_t nonKeepAliveSuccess_ = 0;
};
