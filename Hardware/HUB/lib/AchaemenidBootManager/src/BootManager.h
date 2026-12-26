#ifndef BOOT_MANAGER_H
#define BOOT_MANAGER_H

#include <INetworkManager.h>
#include <PinManager.h>
#include <AuxNodeManager.h>
#include <HwModuleManager.h>
#include <Timer/Timer.h>
#include <Timer/Optimization/TimerAsm.h>
#include <Events/IEventDispatcher.h>
#include <Core/Async/Executor.h>
#include <Optimization/StaticFunction.h>
#include <Optimization/CompilerTraits.h>
#include <WebServer.h>
#include <DNSServer.h>
#include <memory>
#include "ISegmentStorage.h"
#include "IAuxNodeStorage.h"
#include "IHwModuleStorage.h"

struct BootContext {
  uniuno::INetworkManager* network;
  PinManager* pinManager;
  uniuno::Executor* executor;
  uniuno::IEventDispatcher* eventBus;
  uniuno::Timer* appTimer;
  uniuno::ISegmentStorage* segmentStorage;
  bool* configLoadedFlag;
  String* rawConfigPayload;
  AuxNodeManager* auxNodeManager = nullptr;
  uniuno::IAuxNodeStorage* auxNodeStorage = nullptr;
  void (*startLocalWebSocketServer)() = nullptr;
  HwModuleManager* hwModuleManager = nullptr;
  uniuno::IHwModuleStorage* hwModuleStorage = nullptr;
};

enum class BootState : uint8_t { CONNECT_WIFI = 0, DONE = 1, PROVISIONING = 2, RECONNECTING = 3 };

/**
 * @brief Manages fast offline bootstrap, async network connectivity, mDNS responder,
 * and automatic Captive Portal Wi-Fi provisioning.
 */
class BootManager {
private:
  enum : uint8_t {
    POLL_GATE_IDLE = 0U,
    POLL_GATE_MONITOR_WIFI = 1U,
    POLL_GATE_PROVISIONING = 2U,
  };

  // --- HOT CACHE LINE 0 (bytes 0..7): 100% of isPollDue() state in ONE cache line ---
  // Critical on ESP32-S3 where BootManager resides in PSRAM (reduces 3 cache-line touches -> 1).
  uint32_t lastConnectedCheckCycle_;
  uint8_t hotPollGate_;
  BootState state_;
  bool networkReady_;
  bool hasSavedWifiNetworks_;

  // --- WARM / COLD FIELDS (contiguous bools eliminate padding; zero RAM bloat) ---
  bool provisioningServerStarted_;
  bool provisioningRoutesRegistered_;
  bool dnsServerStarted_;
  bool mdnsStarted_;
  unsigned long lastReconnectAttempt_;
  unsigned long provisioningLastActivityMs_;
  unsigned long lastProvisioningIdleCheckMs_;

  BootContext ctx_;
  uniuno::Future<void, void> wifiFut_;
  std::unique_ptr<WebServer> provisioningServer_;
  std::unique_ptr<DNSServer> dnsServer_;
  uniuno::TaskHandle bootTaskHandle_;
  uniuno::TaskHandle monitorTaskHandle_;
  uniuno::TaskHandle restartTaskHandle_;
#if defined(ESP32) && !defined(UNIUNO_NATIVE_TEST)
  size_t wifiDisconnectEventId_ = 0U;
  bool wifiEventRegistered_ = false;
#endif

  String apSsid_;
  char mdnsHostname_[33];
  char mdnsFqdn_[40];
  char portalUrl_[48];

  FORCE_INLINE void syncHotPollGate() {
    if (state_ == BootState::DONE) {
      hotPollGate_ = networkReady_ ? POLL_GATE_MONITOR_WIFI : POLL_GATE_IDLE;
      if (monitorTaskHandle_.isValid()) {
        if (networkReady_) {
#if defined(ESP32) && !defined(UNIUNO_NATIVE_TEST)
          // Event-driven Wi-Fi supervision: sleep at 0% CPU while STA is connected;
          // ARDUINO_EVENT_WIFI_STA_DISCONNECTED wakes monitorTaskHandle_ immediately.
          if (wifiEventRegistered_ && ctx_.network != nullptr && ctx_.network->isConnected()) {
            monitorTaskHandle_.sleep();
          } else {
            monitorTaskHandle_.scheduleAfter(500);
          }
#else
          monitorTaskHandle_.scheduleAfter(500);
#endif
        } else {
          monitorTaskHandle_.sleep();
        }
      }
    } else if (state_ == BootState::PROVISIONING) {
      hotPollGate_ = POLL_GATE_PROVISIONING;
      if (monitorTaskHandle_.isValid()) {
        monitorTaskHandle_.scheduleAfter(2);
      }
    } else {
      hotPollGate_ = POLL_GATE_IDLE;
      if (monitorTaskHandle_.isValid()) {
        monitorTaskHandle_.sleep();
      }
    }
  }

  FORCE_INLINE void setBootState(BootState next) {
    state_ = next;
    syncHotPollGate();
  }

  uniuno::AsyncResult<void> bootPollFn();
  void bootErrorFn(uniuno::Error e);
  static uniuno::AsyncState bootTaskThunk(void* ctx);
  uniuno::AsyncState pollBootTaskStep();
  static uniuno::AsyncState monitorTaskThunk(void* ctx);
  static uniuno::AsyncState restartTaskThunk(void* ctx);
  void scheduleRestartAsync(uint32_t delayMs);
  void pollMonitorStep();
  void pollProvisioningIdleCheck();

  void initMdnsIdentity();
  bool startMdnsResponder(bool apMode);
  void stopMdnsResponder();

  bool hasSavedWifiCredentials() const;
  void beginWifiConnectAttempt(bool initialBoot);
  void startProvisioningPortal();
  void stopProvisioningPortal();
  void touchProvisioningActivity();

  void registerCaptivePortalRoutes();
  void ensureProvisioningServers();
  void sendCaptiveRedirect();
  void handlePortalRoot();
  void handleWifiScan();
  void handlePortalStatus();
  void handleSaveWifi();

  __attribute__((noinline)) void loadOfflineConfigFromNvs() const;
  static void restartFn();

public:
  BootManager();
  ~BootManager();
  void startBootSequenceAsync(const BootContext& ctx);
  void refreshMdnsIdentity();
  HOT_PATH FORCE_INLINE bool isPollDue() const {
    const uint8_t gate = hotPollGate_;
    if (LIKELY(gate == POLL_GATE_MONITOR_WIFI)) {
#if defined(__XTENSA__) || defined(ESP32)
      const uint32_t now = uniuno::asm_opt::get_cpu_cycle_count();
      return UNLIKELY(static_cast<uint32_t>(now - lastConnectedCheckCycle_) >= uniuno::asm_opt::ms_to_cycles(500));
#else
      return true;
#endif
    }
    return UNLIKELY(gate == POLL_GATE_PROVISIONING);
  }
  HOT_PATH void loop();
  BootState getState() const { return state_; }
  const char* getMdnsHostname() const { return mdnsHostname_; }
  const char* getMdnsFqdn() const { return mdnsFqdn_; }
  const char* getPortalUrl() const { return portalUrl_; }
#ifdef UNIUNO_NATIVE_TEST
  WebServer& testServer() {
    ensureProvisioningServers();
    return *provisioningServer_;
  }
#endif
};

#endif // BOOT_MANAGER_H
