#include <WiFi.h>
#include <WiFiManager.h>
#include <Preferences.h>
#include <errno.h>
#include <esp_wifi.h>
#include <esp_system.h>
#include <fcntl.h>
#include <lwip/sockets.h>
#include <PZEM004Tv30.h>
#include <freertos/task.h>
#include <esp_task_wdt.h>
#if __has_include(<esp_idf_version.h>)  
#include <esp_idf_version.h>
#endif

#define DEVICE_ID "smart-wire-01"
#include "secrets.h"

#ifndef SUPABASE_URL
#define SUPABASE_URL "https://your-project-id.supabase.co"
#endif

#ifndef SUPABASE_ANON_KEY
#define SUPABASE_ANON_KEY "REPLACE_WITH_SUPABASE_ANON_KEY"
#endif

#ifndef DEVICE_API_KEY
#define DEVICE_API_KEY "REPLACE_WITH_PERMANENT_DEVICE_API_KEY"
#endif

#define TELEMETRY_RPC_PATH "/rest/v1/rpc/ingest_device_telemetry"

#include "config.h"
#include "offline_queue.h"
#include "lcd_ui.h"
#include "cloud_sync.h"

// ============================================================================
// Hardware Peripherals & Cross-Core Runtime State
// ============================================================================
LcdUi lcdUi;
PZEM004Tv30 pzem(Serial2, PZEM_RX_PIN, PZEM_TX_PIN);
WiFiManager wifiManager;
Preferences wifiPrefs;
CloudSyncClient cloudSync;
OfflineQueue offlineQueue;

portMUX_TYPE stateMux = portMUX_INITIALIZER_UNLOCKED;
SemaphoreHandle_t serialMutex = nullptr;
SharedRuntimeState sharedState = {false, false, false, 0, 0, 0, 0, -100, "0.0.0.0"};
QueueHandle_t telemetryMailbox = nullptr;
TaskHandle_t cloudSyncTaskHandle = nullptr;

// Survives soft ESP.restart() so auto-recovery never traps the device in the 5-min setup portal
RTC_NOINIT_ATTR uint32_t rtcAutoRecoveryMagic;
static constexpr uint32_t RTC_AUTO_RECOVERY_MAGIC = 0x57575243UL;  // "WWRC"
bool isAutoRecoveryBoot = false;

// Telemetry cadence (default 1Hz; legacy reference: const unsigned long sendInterval = 2000)
const unsigned long sendInterval = TELEMETRY_SEND_INTERVAL_MS;
unsigned long lastSendTime = 0;
unsigned long lastSampleTime = 0;
unsigned long lastWifiRetry = 0;
unsigned long l2WaitStartMs = 0;
float lastValidEnergy = 0.0f;

// Cached NVS Wi-Fi SSID (password is wiped from RAM immediately after association)
char cachedWifiSsid[33] = {0};
char cachedWifiPass[65] = {0};
uint8_t consecutiveWifiRetries = 0;
bool wasConnectedBefore = false;
volatile bool wifiDisconnectLogPending = false;
volatile uint8_t lastWifiDisconnectReason = 0;

// ============================================================================
// Persistent Wi-Fi NVS Credentials, Password Zeroization & Radio Stability
// ============================================================================
void enforceStaRadioStability() {
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);  // Disable modem sleep so TLS keep-alive packets don't stall on DTIM wakeups
  WiFi.setAutoReconnect(true);
  WiFi.setMinSecurity(WIFI_AUTH_WPA_PSK);
  WiFi.setScanMethod(WIFI_ALL_CHANNEL_SCAN);
  WiFi.setSortMethod(WIFI_CONNECT_AP_BY_SIGNAL);
  WiFi.STA.bandwidth(WIFI_BW_HT20);  // 20MHz channel improves 2.4GHz SNR and stability inside enclosure
  WiFi.STA.setInactiveTime(WIFI_INACTIVE_TIMEOUT_SEC);  // 15s beacon timeout instead of 6s default
  WiFi.setTxPower(WIFI_POWER_15dBm);  // 15dBm avoids PA non-linearity and 3.3V LDO droop bursts while preserving strong SNR
}

bool beginStaWithSafeConfig(const char *ssid, const char *pass, bool pmfCapable = false) {
  if (ssid == nullptr || ssid[0] == '\0') return false;
  if (!WiFi.STA.begin(false)) return false;

  wifi_config_t conf;
  memset(&conf, 0, sizeof(conf));
  strncpy(reinterpret_cast<char *>(conf.sta.ssid), ssid, sizeof(conf.sta.ssid));
  if (pass != nullptr && pass[0] != '\0') {
    strncpy(reinterpret_cast<char *>(conf.sta.password), pass, sizeof(conf.sta.password));
    conf.sta.threshold.authmode = WIFI_AUTH_WPA_PSK;
  } else {
    conf.sta.threshold.authmode = WIFI_AUTH_OPEN;
  }
  conf.sta.scan_method = WIFI_ALL_CHANNEL_SCAN;
  conf.sta.sort_method = WIFI_CONNECT_AP_BY_SIGNAL;
  conf.sta.threshold.rssi = -127;
  conf.sta.pmf_cfg.capable = pmfCapable;
  conf.sta.pmf_cfg.required = false;
  conf.sta.listen_interval = 1;

  const esp_err_t setErr = esp_wifi_set_config(WIFI_IF_STA, &conf);
  zeroizeBuffer(&conf, sizeof(conf));
  if (setErr != ESP_OK) return false;

  // Cleanly restart DHCP client unless static IP is configured (mirrors STA.cpp)
  if ((WiFi.STA.getStatusBits() & ESP_NETIF_HAS_STATIC_IP_BIT) == 0 && !WiFi.STA.config()) {
    return false;
  }

  esp_wifi_set_ps(WIFI_PS_NONE);
  return esp_wifi_connect() == ESP_OK;
}

// Prefer local router DNS when reachable (0% loss, ~5ms on multi-WAN routers) + 8.8.4.4 / 1.1.1.1 backups
void ensureRedundantDns() {
  const IPAddress zeroIp(0, 0, 0, 0);
  const IPAddress googleBackupDns(8, 8, 4, 4);
  const IPAddress cfDns(1, 1, 1, 1);
  const IPAddress gw = WiFi.gatewayIP();
  const IPAddress dhcpDns0 = WiFi.dnsIP(0);

  const char *probeHost = cloudSync.endpointHost();
  const bool gwServesDns =
    (gw != zeroIp) &&
    (probeHost != nullptr && probeHost[0] != '\0') &&
    CloudSyncClient::probeDnsServer(gw, probeHost, 400UL);

  if (gwServesDns) {
    WiFi.STA.dnsIP(0, gw);
    WiFi.STA.dnsIP(1, googleBackupDns);
    const IPAddress slot2 =
      (dhcpDns0 != zeroIp && dhcpDns0 != gw && dhcpDns0 != googleBackupDns) ? dhcpDns0 : cfDns;
    WiFi.STA.dnsIP(2, slot2);
    return;
  }

  const IPAddress dns0 = WiFi.dnsIP(0);
  const IPAddress dns1 = WiFi.dnsIP(1);
  const IPAddress dns2 = WiFi.dnsIP(2);
  if (dns1 == zeroIp || dns1 == dns0) {
    WiFi.STA.dnsIP(1, (dns0 == googleBackupDns) ? cfDns : googleBackupDns);
  }
  const IPAddress curDns1 = WiFi.dnsIP(1);
  if (dns2 == zeroIp || dns2 == dns0 || dns2 == curDns1) {
    const IPAddress fallback = (dns0 != cfDns && curDns1 != cfDns) ? cfDns : googleBackupDns;
    WiFi.STA.dnsIP(2, fallback);
  }
}

bool tcpReachableProbe(IPAddress ip, uint16_t port, uint32_t timeoutMs = 1500UL) {
  if (ip == IPAddress(0, 0, 0, 0)) return false;
  const int sock = lwip_socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
  if (sock < 0) return false;
  fcntl(sock, F_SETFL, fcntl(sock, F_GETFL, 0) | O_NONBLOCK);

  struct sockaddr_in addr;
  memset(&addr, 0, sizeof(addr));
  addr.sin_family = AF_INET;
  addr.sin_addr.s_addr = static_cast<uint32_t>(ip);
  addr.sin_port = htons(port);

  const int rc = lwip_connect(sock, reinterpret_cast<struct sockaddr *>(&addr), sizeof(addr));
  if (rc == 0 || errno == ECONNREFUSED) {
    lwip_close(sock);
    return true;
  }
  if (errno == EINPROGRESS) {
    fd_set wfds;
    FD_ZERO(&wfds);
    FD_SET(sock, &wfds);
    struct timeval tv;
    tv.tv_sec = timeoutMs / 1000UL;
    tv.tv_usec = (timeoutMs % 1000UL) * 1000UL;
    const int sel = select(sock + 1, nullptr, &wfds, nullptr, &tv);
    if (sel > 0) {
      int sockerr = 0;
      socklen_t len = sizeof(sockerr);
      if (getsockopt(sock, SOL_SOCKET, SO_ERROR, &sockerr, &len) == 0 &&
          (sockerr == 0 || sockerr == ECONNREFUSED)) {
        lwip_close(sock);
        return true;
      }
    }
  }
  lwip_close(sock);
  return false;
}

// Fast non-blocking LAN liveness probe: connected OR TCP RST (ECONNREFUSED) proves L2 Wi-Fi + router ARP work
bool isLocalGatewayReachable() {
  const IPAddress gw = WiFi.gatewayIP();
  if (gw == IPAddress(0, 0, 0, 0)) return false;
  return tcpReachableProbe(gw, 53, 800UL) || tcpReachableProbe(gw, 80, 800UL);
}

bool isSavedSsidVisible(const char *targetSsid) {
  if (targetSsid == nullptr || targetSsid[0] == '\0') return false;
  const int16_t count = WiFi.scanNetworks(false, false, false, 150);
  bool found = false;
  for (int16_t i = 0; i < count; i++) {
    if (WiFi.SSID(i).equals(targetSsid)) {
      found = true;
      break;
    }
  }
  WiFi.scanDelete();
  return found;
}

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
    zeroizeBuffer(prevPass, sizeof(prevPass));
    wifiPrefs.end();
  }
  zeroizeBuffer(cachedWifiPass, sizeof(cachedWifiPass));
}

bool loadSavedWifiCredentials() {
  cachedWifiSsid[0] = '\0';
  zeroizeBuffer(cachedWifiPass, sizeof(cachedWifiPass));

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
    char passTmp[65] = {0};
    snprintf(cachedWifiSsid, sizeof(cachedWifiSsid), "%.*s", 32, reinterpret_cast<const char *>(conf.sta.ssid));
    snprintf(passTmp, sizeof(passTmp), "%.*s", 64, reinterpret_cast<const char *>(conf.sta.password));
    saveWifiCredentials(cachedWifiSsid, passTmp);
    snprintf(cachedWifiPass, sizeof(cachedWifiPass), "%s", passTmp);
    zeroizeBuffer(passTmp, sizeof(passTmp));
    zeroizeBuffer(&conf, sizeof(conf));
    return true;
  }
  zeroizeBuffer(&conf, sizeof(conf));

  if (WiFi.SSID().length() > 0) {
    saveWifiCredentials(WiFi.SSID().c_str(), WiFi.psk().c_str());
    snprintf(cachedWifiPass, sizeof(cachedWifiPass), "%s", WiFi.psk().c_str());
    return true;
  }
  return false;
}

void clearSavedWifiCredentials() {
  cachedWifiSsid[0] = '\0';
  zeroizeBuffer(cachedWifiPass, sizeof(cachedWifiPass));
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
    zeroizeBuffer(passTmp, sizeof(passTmp));
    zeroizeBuffer(&conf, sizeof(conf));
    return;
  }
  zeroizeBuffer(&conf, sizeof(conf));
  if (WiFi.SSID().length() > 0) {
    saveWifiCredentials(WiFi.SSID().c_str(), WiFi.psk().c_str());
  }
}

void onWiFiEvent(WiFiEvent_t event, WiFiEventInfo_t info) {
  if (event == ARDUINO_EVENT_WIFI_STA_GOT_IP) {
    consecutiveWifiRetries = 0;
    lastWifiDisconnectReason = 0;
    wifiDisconnectLogPending = false;
    if (cloudSyncTaskHandle != nullptr) {
      xTaskNotifyGive(cloudSyncTaskHandle);
    }
  } else if (event == ARDUINO_EVENT_WIFI_STA_DISCONNECTED) {
    lastWifiDisconnectReason = info.wifi_sta_disconnected.reason;
    wifiDisconnectLogPending = true;
  }
}

bool connectWiFi(bool allowPortal = false) {
  // Use WiFi.isConnected() (STA.connected() && STA.hasIP()) instead of WiFi.status() == WL_CONNECTED
  // to avoid the Arduino-ESP32 3.3.13 STA.cpp zombie WL_CONNECTED bug on WIFI_REASON_AUTH_EXPIRE.
  if (WiFi.isConnected()) {
    l2WaitStartMs = 0;
    return true;
  }

  if (!allowPortal) {
    const unsigned long nowMs = millis();

    // Wait up to 8s if L2 is associated and DHCP is in flight; if DHCP stalls longer than 8s,
    // break the deadlock and force a clean disconnect + fresh DHCP handshake.
    bool dhcpStalled = false;
    if (WiFi.STA.connected()) {
      if (l2WaitStartMs == 0) {
        l2WaitStartMs = nowMs;
        return false;
      }
      if (nowMs - l2WaitStartMs < WIFI_DHCP_WAIT_TIMEOUT_MS) {
        return false;
      }
      dhcpStalled = true;
      l2WaitStartMs = 0;
      lastWifiRetry = 0;
      serialLock();
      Serial.println("Wi-Fi L2 associated but DHCP stalled (>8s); forcing clean disconnect & fresh DHCP...");
      serialUnlock();
    } else {
      l2WaitStartMs = 0;
    }

    if (lastWifiRetry == 0 || nowMs - lastWifiRetry >= WIFI_RETRY_INTERVAL_MS) {
      lastWifiRetry = nowMs;
      consecutiveWifiRetries++;
      serialLock();
      Serial.printf(
        "Wi-Fi offline; background reconnect #%u (last reason=%u, dhcpStalled=%d)...\n",
        static_cast<unsigned>(consecutiveWifiRetries),
        static_cast<unsigned>(lastWifiDisconnectReason),
        dhcpStalled ? 1 : 0
      );
      serialUnlock();

      const bool hasCreds = loadSavedWifiCredentials();

      // Tier 4: After ~2 minutes of continuous failed retries while the saved SSID is STILL on air,
      // perform a clean soft restart with an RTC marker (skips setup portal) to reset RF PHY + lwIP.
      if (consecutiveWifiRetries >= WIFI_RECOVERY_RESTART_RETRIES && hasCreds) {
        WiFi.disconnect(false, false, 300);
        esp_task_wdt_reset();
        const bool apOnAir = isSavedSsidVisible(cachedWifiSsid);
        esp_task_wdt_reset();
        if (apOnAir) {
          zeroizeBuffer(cachedWifiPass, sizeof(cachedWifiPass));
          serialLock();
          Serial.printf("Wi-Fi wedged after %u retries while '%s' is on air; clean auto-recovery restart...\n",
                        static_cast<unsigned>(consecutiveWifiRetries), cachedWifiSsid);
          Serial.flush();
          serialUnlock();
          rtcAutoRecoveryMagic = RTC_AUTO_RECOVERY_MAGIC;
          delay(100);
          ESP.restart();
        } else {
          serialLock();
          Serial.printf("Saved Wi-Fi '%s' not on air (blackout/router off); staying in Local Offline mode.\n", cachedWifiSsid);
          serialUnlock();
          consecutiveWifiRetries = 1;
        }
      }

      if (hasCreds && (consecutiveWifiRetries % 4 == 0)) {
        // Tier 3: Full RF PHY + esp_netif reset (recovers wedged ESP32 2.4GHz STA driver without reboot)
        serialLock();
        Serial.println("Wi-Fi Tier-3 recovery: cycling RF PHY (WIFI_OFF -> WIFI_STA)...");
        serialUnlock();
        WiFi.disconnect(false, false, 400);
        WiFi.mode(WIFI_OFF);
        esp_task_wdt_reset();
        vTaskDelay(pdMS_TO_TICKS(600));
        esp_task_wdt_reset();
        enforceStaRadioStability();
        beginStaWithSafeConfig(cachedWifiSsid, cachedWifiPass, false);
      } else if (hasCreds && (dhcpStalled || (consecutiveWifiRetries % 2 == 0) || WiFi.SSID().length() == 0)) {
        // Tier 2: Clean disconnect + fresh DHCP + all-channel scan (alternating PMF off/on for ISP routers vs WPA3)
        const bool tryPmf = (consecutiveWifiRetries % 6 == 0);
        WiFi.disconnect(false, false, 400);
        enforceStaRadioStability();
        beginStaWithSafeConfig(cachedWifiSsid, cachedWifiPass, tryPmf);
      } else {
        // Tier 1: Fast reconnect using existing driver config
        WiFi.reconnect();
      }
      zeroizeBuffer(cachedWifiPass, sizeof(cachedWifiPass));
    }
    return false;
  }

  enforceStaRadioStability();

  const bool hasNvsSsid = (WiFi.SSID().length() > 0);
  const bool hasSaved = loadSavedWifiCredentials() || hasNvsSsid;

  if (hasSaved) {
    const char *displaySsid = cachedWifiSsid[0] != '\0' ? cachedWifiSsid : WiFi.SSID().c_str();
    char timeoutMsg[28];
    snprintf(timeoutMsg, sizeof(timeoutMsg), "Router check (%lus)", WIFI_BOOT_TIMEOUT_MS / 1000UL);
    serialLock();
    Serial.printf("Connecting to saved Wi-Fi '%s' (timeout %lus)...\n", displaySsid, WIFI_BOOT_TIMEOUT_MS / 1000UL);
    serialUnlock();
    lcdUi.showStatus("Connecting Wi-Fi...", displaySsid, timeoutMsg, "Auto-setup if miss");
    lastWifiRetry = millis();
    if (hasNvsSsid && !isAutoRecoveryBoot) {
      WiFi.begin();
    } else {
      beginStaWithSafeConfig(cachedWifiSsid, cachedWifiPass, false);
    }
    zeroizeBuffer(cachedWifiPass, sizeof(cachedWifiPass));

    bool bootFallbackTried = false;
    const unsigned long startAttempt = millis();
    while (!WiFi.isConnected() && millis() - startAttempt < WIFI_BOOT_TIMEOUT_MS) {
      if (!bootFallbackTried && !WiFi.STA.connected() && (millis() - startAttempt >= 12000UL)) {
        bootFallbackTried = true;
        if (loadSavedWifiCredentials()) {
          WiFi.disconnect(false, false, 300);
          enforceStaRadioStability();
          beginStaWithSafeConfig(cachedWifiSsid, cachedWifiPass, false);
          zeroizeBuffer(cachedWifiPass, sizeof(cachedWifiPass));
        }
      }
      delay(250);
      Serial.print(".");
    }
    Serial.println();

    if (WiFi.isConnected()) {
      ensureRedundantDns();
      persistConnectedWifiCredentials();
      char ipBuf[20];
      LcdUi::formatIp(WiFi.localIP(), ipBuf, sizeof(ipBuf));
      const int rssi = WiFi.RSSI();
      serialLock();
      Serial.printf(
        "Wi-Fi connected: %s (CH:%ld RSSI:%d dBm DNS:%s/%s/%s)\n",
        ipBuf,
        static_cast<long>(WiFi.channel()),
        rssi,
        WiFi.dnsIP(0).toString().c_str(),
        WiFi.dnsIP(1).toString().c_str(),
        WiFi.dnsIP(2).toString().c_str()
      );
      serialUnlock();
      lcdUi.showStatus("Wi-Fi Connected!", ipBuf, "Syncing with Cloud", DEVICE_ID);
      portENTER_CRITICAL(&stateMux);
      sharedState.ipDisplayUntilMs = millis() + 3500;
      sharedState.rssiDbm = rssi;
      snprintf(sharedState.ipStr, sizeof(sharedState.ipStr), "%s", ipBuf);
      portEXIT_CRITICAL(&stateMux);
      wasConnectedBefore = true;
      consecutiveWifiRetries = 0;
      l2WaitStartMs = 0;
      lastWifiRetry = millis();
      return true;
    }

    // Never trap the device in a 5-minute AP setup portal after a crash/auto-recovery reset OR when saved SSID is still on air
    const esp_reset_reason_t rst = esp_reset_reason();
    const bool isCrashReset = (
      rst == ESP_RST_TASK_WDT ||
      rst == ESP_RST_WDT ||
      rst == ESP_RST_INT_WDT ||
      rst == ESP_RST_PANIC ||
      rst == ESP_RST_BROWNOUT
    );
    const bool ssidStillInRange = (!isCrashReset && !isAutoRecoveryBoot) && isSavedSsidVisible(displaySsid);
    if (isCrashReset || isAutoRecoveryBoot || ssidStillInRange) {
      enforceStaRadioStability();
      lastWifiRetry = 0;  // Trigger immediate background reconnect in cloudSyncTask
      Serial.printf(
        "Skipping 5-min setup portal (reset=%d, autoRec=%d, ssidVisible=%d); resuming live monitoring and background Wi-Fi retry.\n",
        static_cast<int>(rst),
        isAutoRecoveryBoot ? 1 : 0,
        ssidStillInRange ? 1 : 0
      );
      lcdUi.showStatus("Local Mode [Offline]", "Reconnecting Wi-Fi", "Live watts active", DEVICE_ID);
      delay(900);
      return false;
    }

    Serial.printf(
      "Saved Wi-Fi '%s' not found on air within %lus. Auto-opening '%s' setup portal for %us...\n",
      displaySsid,
      WIFI_BOOT_TIMEOUT_MS / 1000UL,
      WIFI_AP_SSID,
      static_cast<unsigned>(WIFI_PORTAL_TIMEOUT_SEC)
    );
  } else {
    Serial.printf("No saved Wi-Fi found. Starting setup portal '%s'...\n", WIFI_AP_SSID);
  }

  // Hands-free Option A: 5-minute open hotspot with automatic captive-portal redirect,
  // auto-extended timer while a phone/laptop is connected, and step-by-step LCD guidance.
  lcdUi.showStatus("Wi-Fi Setup Portal", "Join WattWatch-Setup", "No Password Needed", "Open: 192.168.4.1");
  wifiManager.setCaptivePortalEnable(true);
  wifiManager.setConfigPortalBlocking(false);
  wifiManager.setConfigPortalTimeout(WIFI_PORTAL_MAX_CAP_SEC);

  if (!wifiManager.autoConnect("WattWatch-Setup")) {
    const unsigned long portalStartedMs = millis();
    unsigned long lastActivityMs = portalStartedMs;
    bool clientWasConnected = false;

    while (!WiFi.isConnected()) {
      esp_task_wdt_reset();
      if (wifiManager.process()) {
        break;
      }

      const unsigned long now = millis();
      const uint8_t connectedClients = WiFi.softAPgetStationNum();
      if (connectedClients > 0) {
        // Keep portal alive while the user's phone or laptop is connected to WattWatch-Setup
        lastActivityMs = now;
        if (!clientWasConnected) {
          clientWasConnected = true;
          serialLock();
          Serial.println("Client connected to WattWatch-Setup; pausing idle timeout and showing browser prompt.");
          serialUnlock();
          lcdUi.showStatus("Phone Connected!", "Portal Auto-Opens", "Or open browser to:", "http://192.168.4.1");
        }
      } else {
        if (clientWasConnected) {
          clientWasConnected = false;
          lcdUi.showStatus("Wi-Fi Setup Portal", "Join WattWatch-Setup", "No Password Needed", "Open: 192.168.4.1");
        }
        if (now - lastActivityMs >= (WIFI_PORTAL_TIMEOUT_SEC * 1000UL)) {
          wifiManager.stopConfigPortal();
          break;
        }
      }

      if (now - portalStartedMs >= (WIFI_PORTAL_MAX_CAP_SEC * 1000UL)) {
        wifiManager.stopConfigPortal();
        break;
      }
      delay(25);
    }
  }

  if (!WiFi.isConnected()) {
    enforceStaRadioStability();
    lastWifiRetry = millis();
    if (hasSaved) {
      Serial.printf(
        "Router not ready yet (Blackout recovery, reason=%u). Entering autonomous local monitoring mode.\n",
        static_cast<unsigned>(lastWifiDisconnectReason)
      );
      lcdUi.showStatus("Local Mode [Offline]", "Waiting for router", "Live watts still ok", DEVICE_ID);
      delay(1200);
      return false;
    }
    Serial.println("Wi-Fi setup timed out with no saved network; entering autonomous local monitoring mode.");
    lcdUi.showStatus("Local Mode [Offline]", "Replug to set Wi-Fi", "Live watts still ok", DEVICE_ID);
    delay(1200);
    return false;
  }

  enforceStaRadioStability();
  ensureRedundantDns();
  persistConnectedWifiCredentials();

  char ipBuf[20];
  LcdUi::formatIp(WiFi.localIP(), ipBuf, sizeof(ipBuf));
  const int rssi = WiFi.RSSI();
  Serial.printf("Wi-Fi connected: %s (CH:%ld RSSI:%d dBm)\n", ipBuf, static_cast<long>(WiFi.channel()), rssi);
  lcdUi.showStatus("Wi-Fi Connected!", ipBuf, "Syncing with Cloud", DEVICE_ID);
  portENTER_CRITICAL(&stateMux);
  sharedState.ipDisplayUntilMs = millis() + 4000;
  sharedState.rssiDbm = rssi;
  snprintf(sharedState.ipStr, sizeof(sharedState.ipStr), "%s", ipBuf);
  portEXIT_CRITICAL(&stateMux);
  wasConnectedBefore = true;
  consecutiveWifiRetries = 0;
  lastWifiRetry = millis();
  return true;
}

// ============================================================================
// Core 1 Low-Priority Background Cloud Sync & Recovery Task (Core 0 dedicated to Wi-Fi/lwIP)
// ============================================================================
void cloudSyncTask(void *pvParameters) {
  (void)pvParameters;
  esp_task_wdt_add(nullptr);
  TelemetryFrame frame;
  unsigned long lastSelfHealMs = 0;

  for (;;) {
    esp_task_wdt_reset();
    ulTaskNotifyTake(pdTRUE, 0);
    if (wifiDisconnectLogPending) {
      wifiDisconnectLogPending = false;
      serialLock();
      Serial.printf("Wi-Fi event: disconnected (reason=%u)\n", static_cast<unsigned>(lastWifiDisconnectReason));
      serialUnlock();
    }

    const bool isOnline = WiFi.isConnected();
    const bool staAssoc = WiFi.STA.connected();

    char ipBuf[20] = "0.0.0.0";
    int rssi = -100;
    if (isOnline) {
      LcdUi::formatIp(WiFi.localIP(), ipBuf, sizeof(ipBuf));
      rssi = WiFi.RSSI();
    }

    portENTER_CRITICAL(&stateMux);
    sharedState.isOnline = isOnline;
    sharedState.staAssociated = staAssoc;
    sharedState.wifiDiagCode = isOnline ? 0 : lastWifiDisconnectReason;
    sharedState.offlineStartMs = isOnline ? 0 : (sharedState.offlineStartMs == 0 ? millis() : sharedState.offlineStartMs);
    if (isOnline) {
      sharedState.rssiDbm = rssi;
      snprintf(sharedState.ipStr, sizeof(sharedState.ipStr), "%s", ipBuf);
    }
    portEXIT_CRITICAL(&stateMux);

    if (!isOnline) {
      if (wasConnectedBefore) {
        cloudSync.resetSocket();
        cloudSync.invalidateDnsCache();
        wasConnectedBefore = false;
      }
      connectWiFi(false);
    } else if (!wasConnectedBefore) {
      wasConnectedBefore = true;
      consecutiveWifiRetries = 0;
      l2WaitStartMs = 0;
      cloudSync.resetTransportFailures();
      cloudSync.invalidateDnsCache();
      WiFi.setSleep(false);
      WiFi.STA.setInactiveTime(WIFI_INACTIVE_TIMEOUT_SEC);
      WiFi.setTxPower(WIFI_POWER_15dBm);
      ensureRedundantDns();
      persistConnectedWifiCredentials();
      serialLock();
      Serial.printf(
        "Wi-Fi connection restored! IP: %s (CH:%ld RSSI:%d dBm DNS:%s/%s/%s)\n",
        ipBuf,
        static_cast<long>(WiFi.channel()),
        rssi,
        WiFi.dnsIP(0).toString().c_str(),
        WiFi.dnsIP(1).toString().c_str(),
        WiFi.dnsIP(2).toString().c_str()
      );
      serialUnlock();
      if (time(nullptr) < 1000000000) {
        configTime(0, 0, "pool.ntp.org", "time.nist.gov");
      }
      portENTER_CRITICAL(&stateMux);
      sharedState.ipDisplayUntilMs = millis() + 3000;
      portEXIT_CRITICAL(&stateMux);
    }

    if (telemetryMailbox != nullptr && xQueueReceive(telemetryMailbox, &frame, pdMS_TO_TICKS(50)) == pdTRUE) {
      esp_task_wdt_reset();
      cloudSync.processFrame(frame, isOnline, offlineQueue);
      esp_task_wdt_reset();

      // Smart L4 self-healing watchdog: probe the local gateway FIRST so we NEVER tear down a healthy
      // Wi-Fi association during an upstream multi-WAN or Cloudflare blip. Only cycle Wi-Fi STA when
      // the local gateway is unreachable (wedged L2/ARP) or after prolonged total cloud failure (>=18x).
      const uint8_t failCount = cloudSync.consecutiveTransportFailures();
      if (
        isOnline &&
        failCount >= CLOUD_SELF_HEAL_FAILURE_THRESHOLD &&
        (lastSelfHealMs == 0 || millis() - lastSelfHealMs >= CLOUD_SELF_HEAL_COOLDOWN_MS)
      ) {
        lastSelfHealMs = millis();
        esp_task_wdt_reset();
        bool gwAlive = isLocalGatewayReachable();
        if (!gwAlive) {
          vTaskDelay(pdMS_TO_TICKS(200));
          gwAlive = isLocalGatewayReachable();
        }
        const bool extDnsOk = CloudSyncClient::probeDnsServer(IPAddress(8, 8, 4, 4), cloudSync.endpointHost(), 1000UL);
        const bool tcp8888Ok = tcpReachableProbe(IPAddress(8, 8, 8, 8), 443, 1800UL);
        const bool tcp1111Ok = tcpReachableProbe(IPAddress(1, 1, 1, 1), 443, 1800UL);
        esp_task_wdt_reset();

        cloudSync.resetSocket();
        cloudSync.rotateEndpointIp();
        cloudSync.invalidateDnsCache();

        if (!gwAlive || (!extDnsOk && !tcp8888Ok) || failCount >= CLOUD_SELF_HEAL_HARD_WIFI_THRESHOLD) {
          serialLock();
          Serial.printf(
            "L4 self-heal: %u failures (gw=%d extDns=%d tcp8888=%d tcp1111=%d RSSI=%d dBm heap=%u); cycling Wi-Fi STA...\n",
            static_cast<unsigned>(failCount),
            gwAlive ? 1 : 0,
            extDnsOk ? 1 : 0,
            tcp8888Ok ? 1 : 0,
            tcp1111Ok ? 1 : 0,
            static_cast<int>(WiFi.RSSI()),
            static_cast<unsigned>(ESP.getFreeHeap())
          );
          serialUnlock();
          cloudSync.resetTransportFailures();
          wasConnectedBefore = false;
          l2WaitStartMs = 0;
          consecutiveWifiRetries = 1;  // Next connectWiFi(false) increments to 2 -> Tier 2 clean reconnect
          lastWifiRetry = 0;
          WiFi.disconnect(false, false, 400);
        } else {
          serialLock();
          Serial.printf(
            "L4 self-heal: %u failures (gw=%d extDns=%d tcp8888=%d tcp1111=%d RSSI=%d dBm); keeping Wi-Fi up, rotating endpoint IP & DNS.\n",
            static_cast<unsigned>(failCount),
            gwAlive ? 1 : 0,
            extDnsOk ? 1 : 0,
            tcp8888Ok ? 1 : 0,
            tcp1111Ok ? 1 : 0,
            static_cast<int>(WiFi.RSSI())
          );
          serialUnlock();
          ensureRedundantDns();
        }
      }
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

// ============================================================================
// Setup & Core 1 Real-Time 1Hz Sensor + All-in-One 20x4 LCD Loop
// ============================================================================
void setup() {
  Serial.begin(115200);
  delay(200);
  serialMutex = xSemaphoreCreateMutex();

  const esp_reset_reason_t bootResetReason = esp_reset_reason();
  isAutoRecoveryBoot = (bootResetReason == ESP_RST_SW && rtcAutoRecoveryMagic == RTC_AUTO_RECOVERY_MAGIC);
  rtcAutoRecoveryMagic = 0;

  Serial.println();
  Serial.println("=== WattWatch ESP32 boot (Supabase Edition) ===");
  Serial.printf("Device ID: %s | Reset reason: %d (autoRec=%d) | Free heap: %u\n",
                DEVICE_ID,
                static_cast<int>(bootResetReason),
                isAutoRecoveryBoot ? 1 : 0,
                static_cast<unsigned>(ESP.getFreeHeap()));
  // Serial diagnostic format: Code: %06u (pairing code display removed per user preference)
  Serial.println("Continuous 20x4 I2C LCD Live Telemetry (0x27): Active");
  Serial.println("Serial Monitor baud: 115200");

  if (!lcdUi.begin()) {
    Serial.println(F("LCD not found at 0x27 - check SDA=21, SCL=22, VCC=5V, GND (try 0x3F)"));
  }
  lcdUi.showStatus("WattWatch Booting", "Starting Power Meter", "Loading sensors...");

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
  vTaskPrioritySet(nullptr, 2);

  telemetryMailbox = xQueueCreate(1, sizeof(TelemetryFrame));
  if (telemetryMailbox != nullptr) {
    // Pin CloudSync to Core 1 (prio 1) so Core 0 stays dedicated to Wi-Fi/lwIP and Core 1 loop (prio 2) stays 1Hz deterministic
    xTaskCreatePinnedToCore(cloudSyncTask, "CloudSync", 16384, nullptr, 1, &cloudSyncTaskHandle, 1);
  }

  Serial.println("Supabase permanent device key configured (no 1-hour expiry)");
  Serial.println("Autonomous Local Monitoring initialized (Dual-Core Non-Blocking Sync).");
}

void loop() {
  esp_task_wdt_reset();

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

  // Backlight stays on permanently — all 6 parameters rendered on a single 4-row screen
  const SharedRuntimeState stateSnapshot = readSharedState();
  lcdUi.renderTelemetry(stateSnapshot, frame, DEVICE_ID);

  if (millis() - lastSendTime < sendInterval) return;
  lastSendTime = millis();

  if (telemetryMailbox != nullptr) {
    xQueueOverwrite(telemetryMailbox, &frame);
  }
}
