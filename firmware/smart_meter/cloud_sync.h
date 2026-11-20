#pragma once

#include <HTTPClient.h>
#include <Preferences.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <errno.h>
#include <esp_task_wdt.h>
#include <fcntl.h>
#include <lwip/dns.h>
#include <lwip/sockets.h>
#if CONFIG_LWIP_TCPIP_CORE_LOCKING
#include <lwip/priv/tcpip_priv.h>
#endif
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
    parseEndpointHostPort(supabaseUrl);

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
    tlsClient_.setHandshakeTimeout(CLOUD_HANDSHAKE_TIMEOUT_SEC);
    tlsClient_.setConnectionTimeout(CLOUD_CONNECT_TIMEOUT_MS);
    tlsClient_.setTimeout(CLOUD_HTTP_TIMEOUT_MS);

    https_.setReuse(true);
    https_.setConnectTimeout(CLOUD_CONNECT_TIMEOUT_MS);
    https_.setTimeout(CLOUD_HTTP_TIMEOUT_MS);
  }

  void resetSocket() {
    https_.end();
    tlsClient_.stop();
  }

  void invalidateDnsCache() {
    cachedIpAtMs_ = 0;
    lastDnsRefreshAttemptMs_ = 0;
    ipFailStreak_ = 0;
  }

  void rotateEndpointIp() {
    if (cachedIpCount_ > 1) {
      activeIpIndex_ = (activeIpIndex_ + 1) % cachedIpCount_;
    }
  }

  const char *endpointHost() const {
    return endpointHost_;
  }

  static bool queryDnsARecords(
    IPAddress dnsServer,
    const char *host,
    IPAddress *outIps,
    size_t maxIps,
    size_t &outCount,
    uint32_t timeoutMs = CLOUD_DNS_UDP_TIMEOUT_MS
  ) {
    outCount = 0;
    if (host == nullptr || host[0] == '\0' || outIps == nullptr || maxIps == 0) return false;
    if (dnsServer == IPAddress(0, 0, 0, 0)) return false;

    uint8_t tx[256];
    memset(tx, 0, sizeof(tx));
    static uint16_t sTxId = 0x5757;
    const uint16_t txId = ++sTxId;
    tx[0] = static_cast<uint8_t>(txId >> 8);
    tx[1] = static_cast<uint8_t>(txId & 0xFF);
    tx[2] = 0x01;  // Standard query, recursion desired (RD=1)
    tx[5] = 0x01;  // QDCOUNT = 1

    size_t pos = 12;
    const char *p = host;
    while (*p != '\0') {
      const char *dot = strchr(p, '.');
      const size_t labelLen = dot != nullptr ? static_cast<size_t>(dot - p) : strlen(p);
      if (labelLen == 0 || labelLen > 63 || pos + 1 + labelLen + 5 >= sizeof(tx)) {
        return false;
      }
      tx[pos++] = static_cast<uint8_t>(labelLen);
      memcpy(tx + pos, p, labelLen);
      pos += labelLen;
      if (dot == nullptr) break;
      p = dot + 1;
    }
    tx[pos++] = 0x00;  // Root label
    tx[pos++] = 0x00;
    tx[pos++] = 0x01;  // QTYPE = A (IPv4)
    tx[pos++] = 0x00;
    tx[pos++] = 0x01;  // QCLASS = IN

    const int sock = lwip_socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
    if (sock < 0) return false;
    fcntl(sock, F_SETFL, fcntl(sock, F_GETFL, 0) | O_NONBLOCK);

    struct sockaddr_in dst;
    memset(&dst, 0, sizeof(dst));
    dst.sin_family = AF_INET;
    dst.sin_addr.s_addr = static_cast<uint32_t>(dnsServer);
    dst.sin_port = htons(53);

    const int sent = lwip_sendto(sock, tx, pos, 0, reinterpret_cast<struct sockaddr *>(&dst), sizeof(dst));
    if (sent != static_cast<int>(pos)) {
      lwip_close(sock);
      return false;
    }

    fd_set rfds;
    FD_ZERO(&rfds);
    FD_SET(sock, &rfds);
    struct timeval tv;
    tv.tv_sec = timeoutMs / 1000UL;
    tv.tv_usec = (timeoutMs % 1000UL) * 1000UL;

    uint8_t rx[512];
    const int sel = select(sock + 1, &rfds, nullptr, nullptr, &tv);
    int rxLen = -1;
    if (sel > 0 && FD_ISSET(sock, &rfds)) {
      rxLen = lwip_recvfrom(sock, rx, sizeof(rx), 0, nullptr, nullptr);
    }
    lwip_close(sock);

    if (rxLen < 12) return false;
    const uint16_t rxId = (static_cast<uint16_t>(rx[0]) << 8) | rx[1];
    if (rxId != txId) return false;
    if ((rx[2] & 0x80) == 0 || (rx[3] & 0x0F) != 0) return false;  // Must be response with NOERROR

    const uint16_t qdCount = (static_cast<uint16_t>(rx[4]) << 8) | rx[5];
    const uint16_t anCount = (static_cast<uint16_t>(rx[6]) << 8) | rx[7];
    if (anCount == 0) return false;

    size_t rpos = 12;
    auto skipName = [&](size_t &idx) -> bool {
      for (int guard = 0; guard < 128 && idx < static_cast<size_t>(rxLen); guard++) {
        const uint8_t b = rx[idx];
        if (b == 0) {
          idx++;
          return true;
        }
        if ((b & 0xC0) == 0xC0) {
          if (idx + 2 > static_cast<size_t>(rxLen)) return false;
          idx += 2;
          return true;
        }
        idx += 1 + b;
        if (idx > static_cast<size_t>(rxLen)) return false;
      }
      return false;
    };

    for (uint16_t q = 0; q < qdCount; q++) {
      if (!skipName(rpos) || rpos + 4 > static_cast<size_t>(rxLen)) return false;
      rpos += 4;
    }

    for (uint16_t a = 0; a < anCount && outCount < maxIps; a++) {
      if (!skipName(rpos) || rpos + 10 > static_cast<size_t>(rxLen)) break;
      const uint16_t rtype = (static_cast<uint16_t>(rx[rpos]) << 8) | rx[rpos + 1];
      const uint16_t rclass = (static_cast<uint16_t>(rx[rpos + 2]) << 8) | rx[rpos + 3];
      const uint16_t rdlen = (static_cast<uint16_t>(rx[rpos + 8]) << 8) | rx[rpos + 9];
      rpos += 10;
      if (rpos + rdlen > static_cast<size_t>(rxLen)) break;

      if (rtype == 1 && rclass == 1 && rdlen == 4) {
        IPAddress candidate(rx[rpos], rx[rpos + 1], rx[rpos + 2], rx[rpos + 3]);
        if (candidate != IPAddress(0, 0, 0, 0)) {
          bool duplicate = false;
          for (size_t k = 0; k < outCount; k++) {
            if (outIps[k] == candidate) {
              duplicate = true;
              break;
            }
          }
          if (!duplicate) {
            outIps[outCount++] = candidate;
          }
        }
      }
      rpos += rdlen;
    }

    return outCount > 0;
  }

  static bool probeDnsServer(IPAddress dnsServer, const char *host, uint32_t timeoutMs = 400UL) {
    IPAddress tmp[2];
    size_t count = 0;
    return queryDnsARecords(dnsServer, host, tmp, 2, count, timeoutMs);
  }

  uint8_t consecutiveTransportFailures() const {
    return consecutiveTransportFailures_;
  }

  void resetTransportFailures() {
    consecutiveTransportFailures_ = 0;
  }

  bool sendFrame(const TelemetryFrame &frame) {
    if (!WiFi.isConnected()) return false;

    int httpCode = 0;
    if (sendFrameOnce(frame, httpCode, true)) {
      consecutiveTransportFailures_ = 0;
      ipFailStreak_ = 0;
      return true;
    }

    // Reused TLS keep-alive sockets can close silently behind Cloudflare/multi-WAN NAT;
    // reset, rotate to the alternate Cloudflare Anycast IP if available, and retry once
    // without triggering a redundant second DNS flush in the same frame.
    resetSocket();
    if (httpCode <= 0 && WiFi.isConnected()) {
      rotateEndpointIp();
      esp_task_wdt_reset();
      vTaskDelay(pdMS_TO_TICKS(60));
      int retryCode = 0;
      if (sendFrameOnce(frame, retryCode, false)) {
        consecutiveTransportFailures_ = 0;
        ipFailStreak_ = 0;
        return true;
      }
      httpCode = retryCode;
    }

    if (httpCode <= 0 || httpCode >= 500) {
      if (consecutiveTransportFailures_ < 255) {
        consecutiveTransportFailures_++;
      }
      if (httpCode <= 0 && ipFailStreak_ < 255) {
        ipFailStreak_++;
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

    // Only flush 1 queued offline sample when the live upload completed briskly
    TelemetryFrame buffered;
    if (liveSendElapsedMs < CLOUD_OFFLINE_FLUSH_MAX_LIVE_MS && WiFi.isConnected() && queue.peek(buffered)) {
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

  void parseEndpointHostPort(const char *url) {
    endpointHost_[0] = '\0';
    endpointPort_ = 443;
    if (url == nullptr) return;

    const char *p = strstr(url, "://");
    if (p != nullptr) {
      if (strncmp(url, "http://", 7) == 0) {
        endpointPort_ = 80;
      }
      p += 3;
    } else {
      p = url;
    }

    size_t i = 0;
    while (p[i] != '\0' && p[i] != '/' && p[i] != ':' && i + 1 < sizeof(endpointHost_)) {
      endpointHost_[i] = p[i];
      i++;
    }
    endpointHost_[i] = '\0';

    if (p[i] == ':') {
      const unsigned long parsedPort = strtoul(p + i + 1, nullptr, 10);
      if (parsedPort > 0 && parsedPort <= 65535UL) {
        endpointPort_ = static_cast<uint16_t>(parsedPort);
      }
    }
  }

  bool resolveEndpointIp(IPAddress &outIp, bool allowForceRefresh) {
    if (!allowForceRefresh && cachedIpCount_ > 0) {
      outIp = cachedIps_[activeIpIndex_ % cachedIpCount_];
      return true;
    }

    const unsigned long nowMs = millis();
    const bool cacheFresh =
      cachedIpCount_ > 0 &&
      cachedIpAtMs_ != 0 &&
      (nowMs - cachedIpAtMs_ < CLOUD_DNS_CACHE_TTL_MS);

    const bool wantRefresh =
      !cacheFresh ||
      (allowForceRefresh &&
       ipFailStreak_ >= 2 &&
       (lastDnsRefreshAttemptMs_ == 0 || (nowMs - lastDnsRefreshAttemptMs_ >= CLOUD_DNS_REFRESH_COOLDOWN_MS)));

    if (!wantRefresh && cachedIpCount_ > 0) {
      outIp = cachedIps_[activeIpIndex_ % cachedIpCount_];
      return true;
    }

    lastDnsRefreshAttemptMs_ = nowMs;
    esp_task_wdt_reset();

    // Fast multi-A-record UDP DNS lookup across prioritized resolvers (local router DNS first,
    // then 8.8.4.4, DHCP DNS, and 1.1.1.1) so we capture all Cloudflare Anycast IPs in ~5ms
    // without blocking 30-60s inside lwIP's single-IP resolver when one upstream DNS drops packets.
    IPAddress servers[4] = {
      WiFi.gatewayIP(),
      IPAddress(8, 8, 4, 4),
      WiFi.dnsIP(0),
      IPAddress(1, 1, 1, 1)
    };
    IPAddress resolvedIps[kMaxCachedIps];
    size_t resolvedCount = 0;

    for (size_t s = 0; s < 4 && resolvedCount == 0; s++) {
      if (servers[s] == IPAddress(0, 0, 0, 0)) continue;
      bool seen = false;
      for (size_t prev = 0; prev < s; prev++) {
        if (servers[prev] == servers[s]) {
          seen = true;
          break;
        }
      }
      if (seen) continue;
      esp_task_wdt_reset();
      queryDnsARecords(servers[s], endpointHost_, resolvedIps, kMaxCachedIps, resolvedCount, CLOUD_DNS_UDP_TIMEOUT_MS);
    }

    // Only fall back to blocking lwIP hostByName when we have zero cached endpoint IPs
    if (resolvedCount == 0 && cachedIpCount_ == 0) {
      if (allowForceRefresh) {
#if CONFIG_LWIP_TCPIP_CORE_LOCKING
        bool locked = false;
        if (!sys_thread_tcpip(LWIP_CORE_LOCK_QUERY_HOLDER)) {
          LOCK_TCPIP_CORE();
          locked = true;
        }
#endif
        dns_clear_cache();
#if CONFIG_LWIP_TCPIP_CORE_LOCKING
        if (locked) {
          UNLOCK_TCPIP_CORE();
        }
#endif
      }
      IPAddress lwipResolved(0, 0, 0, 0);
      esp_task_wdt_reset();
      const int dnsStatus = Network.hostByName(endpointHost_, lwipResolved);
      esp_task_wdt_reset();
      if (dnsStatus == 1 && lwipResolved != IPAddress(0, 0, 0, 0)) {
        resolvedIps[0] = lwipResolved;
        resolvedCount = 1;
      }
    }

    if (resolvedCount > 0) {
      bool changed = (resolvedCount != cachedIpCount_);
      if (!changed) {
        for (size_t i = 0; i < resolvedCount; i++) {
          if (cachedIps_[i] != resolvedIps[i]) {
            changed = true;
            break;
          }
        }
      }
      for (size_t i = 0; i < resolvedCount; i++) {
        cachedIps_[i] = resolvedIps[i];
      }
      cachedIpCount_ = resolvedCount;
      if (activeIpIndex_ >= cachedIpCount_) {
        activeIpIndex_ = 0;
      }
      cachedIpAtMs_ = millis();

      if (changed) {
        serialLock();
        Serial.printf("Supabase DNS resolved (%u IPs): %s -> ", static_cast<unsigned>(cachedIpCount_), endpointHost_);
        for (size_t i = 0; i < cachedIpCount_; i++) {
          Serial.printf("%s%s", cachedIps_[i].toString().c_str(), (i + 1 < cachedIpCount_) ? ", " : "\n");
        }
        serialUnlock();
      }
      outIp = cachedIps_[activeIpIndex_ % cachedIpCount_];
      return true;
    }

    if (cachedIpCount_ > 0) {
      outIp = cachedIps_[activeIpIndex_ % cachedIpCount_];
      serialLock();
      Serial.printf("DNS lookup failed for %s; using cached IP %s\n", endpointHost_, outIp.toString().c_str());
      serialUnlock();
      return true;
    }

    serialLock();
    Serial.printf("DNS lookup failed for %s (gw=%s, dns0=%s, dns1=%s)\n",
                  endpointHost_,
                  WiFi.gatewayIP().toString().c_str(),
                  WiFi.dnsIP(0).toString().c_str(),
                  WiFi.dnsIP(1).toString().c_str());
    serialUnlock();
    return false;
  }

  bool ensureTlsConnected(bool allowDnsRefresh) {
    if (tlsClient_.connected()) {
      return true;
    }

    tlsClient_.stop();

    const char *caCert = nullptr;
#ifdef WATTWATCH_ROOT_CA_PEM
    if (time(nullptr) > 1000000000) {
      tlsClient_.setCACert(WATTWATCH_ROOT_CA_PEM);
      caCert = WATTWATCH_ROOT_CA_PEM;
    } else {
      tlsClient_.setInsecure();
    }
#else
    tlsClient_.setInsecure();
#endif
    tlsClient_.setHandshakeTimeout(CLOUD_HANDSHAKE_TIMEOUT_SEC);
    tlsClient_.setConnectionTimeout(CLOUD_CONNECT_TIMEOUT_MS);
    tlsClient_.setTimeout(CLOUD_HTTP_TIMEOUT_MS);

    IPAddress targetIp(0, 0, 0, 0);
    if (!resolveEndpointIp(targetIp, allowDnsRefresh)) {
      return false;
    }

    esp_task_wdt_reset();
    const int connectedOk = tlsClient_.connect(
      targetIp,
      endpointPort_,
      endpointHost_,
      caCert,
      nullptr,
      nullptr
    );
    esp_task_wdt_reset();

    if (connectedOk == 1) {
      tlsClient_.setTimeout(CLOUD_HTTP_TIMEOUT_MS);
      return true;
    }

    char tlsErr[96] = {0};
    const int errCode = tlsClient_.lastError(tlsErr, sizeof(tlsErr));
    serialLock();
    Serial.printf(
      "TLS connect failed to %s (%s): err=%d (%s) | RSSI=%d dBm | heap=%u\n",
      endpointHost_,
      targetIp.toString().c_str(),
      errCode,
      tlsErr[0] != '\0' ? tlsErr : "timeout/socket",
      static_cast<int>(WiFi.RSSI()),
      static_cast<unsigned>(ESP.getFreeHeap())
    );
    serialUnlock();
    tlsClient_.stop();
    return false;
  }

  bool sendFrameOnce(const TelemetryFrame &frame, int &outHttpCode, bool allowDnsRefresh) {
    if (!tlsClient_.connected()) {
      https_.end();
      tlsClient_.stop();
    }

    https_.setReuse(true);
    https_.setConnectTimeout(CLOUD_CONNECT_TIMEOUT_MS);
    https_.setTimeout(CLOUD_HTTP_TIMEOUT_MS);

    // Call https_.begin() BEFORE ensureTlsConnected() so HTTPClient::_host is populated
    // and beginInternal() will never drop our freshly opened TLS socket on first boot.
    if (!https_.begin(tlsClient_, endpointUrl_)) {
      outHttpCode = -1;
      https_.end();
      serialLock();
      Serial.println("Supabase HTTPS begin failed");
      serialUnlock();
      return false;
    }

    if (!ensureTlsConnected(allowDnsRefresh)) {
      outHttpCode = HTTPC_ERROR_CONNECTION_REFUSED;
      https_.end();
      return false;
    }

    // Ensure stream read timeout matches HTTP timeout even on reused TLS sockets
    tlsClient_.setTimeout(CLOUD_HTTP_TIMEOUT_MS);

    https_.addHeader("Content-Type", "application/json");
    https_.addHeader("apikey", anonKey_);
    https_.addHeader("Authorization", authHeader_);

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
      isfinite(frame.voltage) ? frame.voltage : 0.0f,
      isfinite(frame.current) ? frame.current : 0.0f,
      isfinite(frame.power) ? frame.power : 0.0f,
      isfinite(frame.energy) ? frame.energy : 0.0f,
      isfinite(frame.frequency) ? frame.frequency : 60.0f,
      isfinite(frame.pf) ? frame.pf : 0.0f,
      static_cast<unsigned long long>(frame.tsMs),
      frame.isNtp ? "ntp" : "uptime"
    );

    esp_task_wdt_reset();
    const int httpCode = https_.POST(reinterpret_cast<uint8_t *>(payload), strlen(payload));
    esp_task_wdt_reset();
    zeroizeBuffer(safeDeviceKey, sizeof(safeDeviceKey));
    zeroizeBuffer(payload, sizeof(payload));
    outHttpCode = httpCode;
    if (httpCode >= 200 && httpCode < 300) {
      // getString() cleanly drains Content-Length / chunked responses; also drain any
      // trailing CRLF left by Arduino-ESP32 HTTPClient chunked reader (NetworkClientSecure::clear is a no-op).
      const String resp = https_.getString();
      size_t drained = 0;
      while (tlsClient_.available() > 0 && drained < 64) {
        tlsClient_.read();
        drained++;
      }
      updatePairingFromResponse(resp.c_str());

      const SharedRuntimeState snap = readSharedState();
      serialLock();
      Serial.printf("Supabase telemetry sync OK (%d) | Cloud status: %s\n", httpCode, snap.isPaired ? "active" : "synced");
      serialUnlock();
      https_.end();
      return true;
    }

    char tlsErr[96] = {0};
    const int errCode = tlsClient_.lastError(tlsErr, sizeof(tlsErr));
    serialLock();
    Serial.printf(
      "Supabase telemetry sync failed (http=%d, tls=%d:%s) | wifi=%d RSSI=%d dBm | heap=%u\n",
      httpCode,
      errCode,
      tlsErr[0] != '\0' ? tlsErr : "none",
      WiFi.isConnected() ? 1 : 0,
      static_cast<int>(WiFi.RSSI()),
      static_cast<unsigned>(ESP.getFreeHeap())
    );
    serialUnlock();
    https_.end();
    // Always drop the TLS socket on any error so unread error bodies cannot poison keep-alive framing
    tlsClient_.stop();
    return false;
  }

  WiFiClientSecure tlsClient_;
  HTTPClient https_;
  char endpointUrl_[384] = {0};
  char endpointHost_[192] = {0};
  uint16_t endpointPort_ = 443;
  char authHeader_[512] = {0};
  const char *anonKey_ = nullptr;
  const char *deviceId_ = nullptr;
  const char *deviceApiKey_ = nullptr;
  static constexpr size_t kMaxCachedIps = 4;
  IPAddress cachedIps_[kMaxCachedIps] = {
    IPAddress(0, 0, 0, 0),
    IPAddress(0, 0, 0, 0),
    IPAddress(0, 0, 0, 0),
    IPAddress(0, 0, 0, 0)
  };
  size_t cachedIpCount_ = 0;
  size_t activeIpIndex_ = 0;
  unsigned long cachedIpAtMs_ = 0;
  unsigned long lastDnsRefreshAttemptMs_ = 0;
  bool cachedPaired_ = false;
  uint8_t unpairStreak_ = 0;
  uint8_t consecutiveTransportFailures_ = 0;
  uint8_t ipFailStreak_ = 0;
};
