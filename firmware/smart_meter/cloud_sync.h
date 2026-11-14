#pragma once

#include <HTTPClient.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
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

#ifdef WATTWATCH_ROOT_CA_PEM
    tlsClient_.setCACert(WATTWATCH_ROOT_CA_PEM);
#else
    tlsClient_.setInsecure();
#endif
    tlsClient_.setTimeout(3500);
  }

  void resetSocket() { tlsClient_.stop(); }

  bool sendFrame(const TelemetryFrame &frame) {
    if (WiFi.status() != WL_CONNECTED) return false;

    HTTPClient https;
    https.setReuse(true);
    https.setTimeout(3500);

    if (!https.begin(tlsClient_, endpointUrl_)) {
      serialLock();
      Serial.println("Supabase HTTPS begin failed");
      serialUnlock();
      return false;
    }

    https.addHeader("Content-Type", "application/json");
    https.addHeader("apikey", anonKey_);
    https.addHeader("Authorization", authHeader_);

    char payload[512];
    snprintf(
      payload,
      sizeof(payload),
      "{\"p_device_id\":\"%s\",\"p_device_key\":\"%s\",\"p_voltage\":%.2f,\"p_current\":%.3f,\"p_power\":%.2f,\"p_energy\":%.4f,\"p_frequency\":%.1f,\"p_pf\":%.2f,\"p_pairing_code\":null,\"p_updated_at_ms\":%llu,\"p_timestamp_source\":\"%s\"}",
      deviceId_,
      deviceApiKey_,
      isnan(frame.voltage) ? 0.0f : frame.voltage,
      isnan(frame.current) ? 0.0f : frame.current,
      isnan(frame.power) ? 0.0f : frame.power,
      isnan(frame.energy) ? 0.0f : frame.energy,
      isnan(frame.frequency) ? 60.0f : frame.frequency,
      isnan(frame.pf) ? 0.0f : frame.pf,
      static_cast<unsigned long long>(frame.tsMs),
      frame.isNtp ? "ntp" : "uptime"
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
      sharedState.isPaired = pairedNow;
      portEXIT_CRITICAL(&stateMux);

      serialLock();
      Serial.printf("Supabase telemetry sync OK (%d) | Cloud status: %s\n", httpCode, pairedNow ? "active" : "synced");
      serialUnlock();
      https.end();
      return true;
    }

    serialLock();
    Serial.printf("Supabase telemetry sync failed (%d)\n", httpCode);
    serialUnlock();
    https.end();
    if (httpCode <= 0) {
      tlsClient_.stop();
    }
    return false;
  }

  void processFrame(const TelemetryFrame &frame, bool isOnline, OfflineQueue &queue) {
    if (!isOnline) {
      queue.maybeEnqueue(frame);
      return;
    }

    // Flush at most 1 queued sample per cycle before sending live telemetry
    TelemetryFrame buffered;
    if (queue.peek(buffered)) {
      if (!sendFrame(buffered)) {
        queue.maybeEnqueue(frame);
        return;
      }
      queue.commitDequeue();
    }

    if (!sendFrame(frame)) {
      queue.maybeEnqueue(frame);
    }
  }

 private:
  WiFiClientSecure tlsClient_;
  char endpointUrl_[256] = {0};
  char authHeader_[256] = {0};
  const char *anonKey_ = nullptr;
  const char *deviceId_ = nullptr;
  const char *deviceApiKey_ = nullptr;
};
