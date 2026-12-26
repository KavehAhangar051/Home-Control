#ifndef ACHAEMENID_ESP_NOW_H
#define ACHAEMENID_ESP_NOW_H

#include <Arduino.h>
#include <ProjectConfig.h>

#if defined(ESP32) && ACHAEMENID_ENABLE_ESP_NOW

#include <AppEvents.h>
#include <AuxNodeManager.h>
#include <Core/Async/Executor.h>
#include <Events/EventDispatcher.h>
#include <PinManager.h>
#include <AchaemenidEspNowProtocol.h>
#include <atomic>
#include <esp_idf_version.h>
#include <esp_now.h>
#include <esp_wifi.h>

namespace uniuno {

/**
 * @brief Hub-side ESP-NOW transport bridging virtual segments on the ESP32 central controller
 *        to auxiliary wireless ESP nodes (ESP8266-01, ESP8266-12, ESP32, etc.).
 */
class AchaemenidEspNow {
public:
  static constexpr size_t RX_QUEUE_CAPACITY = 16U;
  static constexpr size_t RX_QUEUE_MASK = RX_QUEUE_CAPACITY - 1U;
  static_assert((RX_QUEUE_CAPACITY & RX_QUEUE_MASK) == 0U, "RX_QUEUE_CAPACITY must be a power of 2");
  static constexpr size_t MAX_PENDING_CMDS = 8U;
  static constexpr uint32_t NODE_OFFLINE_TIMEOUT_MS = 16000U;
  static constexpr uint32_t CMD_RETRY_INTERVAL_MS = 120U;
  static constexpr uint8_t CMD_MAX_RETRIES = 2U;

  AchaemenidEspNow();
  ~AchaemenidEspNow();

  void begin(AuxNodeManager* auxNodes, PinManager* pins, Executor* executor, EventDispatcher* eventBus);

  bool syncAllPeers();
  bool sendPinCommand(const VirtualPinCommandEvent& cmd);
  bool sendStateSync(uint8_t nodeId);
  bool sendHubBeacon(const uint8_t mac[6], uint8_t nodeId);

  /// Refresh cached Wi-Fi interface/channel and invalidate peer cache when radio mode or channel changes.
  void onRadioChannelOrModeChanged();

  /// Cross-core-safe request to refresh Wi-Fi interface/channel cache on Core 1.
  void markRadioChanged() {
    pendingRadioSync_.store(true, std::memory_order_release);
    rxTaskHandle_.wake();
  }

  /// Pause/resume outbound retries and beacons while a Wi-Fi channel scan is in progress.
  void setTxPaused(bool paused) { txPaused_.store(paused, std::memory_order_release); }

  uint32_t droppedRxCount() const { return droppedRx_.load(std::memory_order_relaxed); }

private:
  struct alignas(4) RxSlot {
    static constexpr size_t kDataCap = 24U;
    uint8_t srcMac[6];
    uint8_t len;
    uint8_t reserved;
    uint8_t data[kDataCap];
  };
  static_assert(sizeof(RxSlot) == 32U, "RxSlot must remain 32B (2 slots per 64B D-Cache line, shift indexing)");
  static_assert(RxSlot::kDataCap >= espnow_proto::MAX_HUB_RX_PACKET_SIZE,
                "RxSlot::data too small for MAX_HUB_RX_PACKET_SIZE");

  struct PendingCmd {
    bool active;
    uint8_t nodeId;
    uint8_t seq;
    uint8_t retriesLeft;
    uint8_t mac[6];
    uint32_t lastSentMs;
    espnow_proto::PinCommandPacket pkt;
  };

  bool ensureStarted();
  bool ensurePeerAdded(const uint8_t mac[6], bool forceDriverCheck = false);
  bool isPeerCached(const uint8_t mac[6], wifi_interface_t ifidx) const;
  void cachePeer(const uint8_t mac[6], wifi_interface_t ifidx);
  void refreshRadioStateCache();
  wifi_interface_t resolveActiveInterface() const;
  uint8_t currentRadioChannel() const;

  void processRxQueue();
  void processMaintenance();
  void handlePacket(const RxSlot& slot);
  void handleDiscoverReq(const RxSlot& slot, const espnow_proto::DiscoverReqPacket& req);
  void handleHeartbeat(const RxSlot& slot, const espnow_proto::HeartbeatPacket& hb);
  void handlePinAck(const RxSlot& slot, const espnow_proto::PinAckPacket& ack);
  void handleInputReport(const RxSlot& slot, const espnow_proto::InputReportPacket& rep);

  bool recordNodeActivity(uint8_t nodeId, uint16_t bootId, bool forceBootSync);
  void setNodeOnlineAndNotify(uint8_t nodeId, bool online);
  void enqueueCommandRetry(uint8_t nodeId, const uint8_t mac[6], const espnow_proto::PinCommandPacket& pkt);
  void clearPendingCommand(uint8_t nodeId, uint8_t seq);
  int findVirtualPin(uint8_t nodeId, uint8_t remotePin) const;

  static AsyncState rxTaskThunk(void* ctx);
  static AsyncState maintTaskThunk(void* ctx);
#if ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(5, 0, 0)
  static void onRecvStatic(const esp_now_recv_info_t* info, const uint8_t* data, int len);
#else
  static void onRecvStatic(const uint8_t* srcMac, const uint8_t* data, int len);
#endif

  static AchaemenidEspNow* s_instance_;

  AuxNodeManager* auxNodes_;
  PinManager* pins_;
  Executor* executor_;
  EventDispatcher* eventBus_;
  TaskHandle rxTaskHandle_;
  TaskHandle maintTaskHandle_;

  // Lock-free SPSC RX ring allocated in zero-wait-state Internal SRAM so the Wi-Fi RX callback
  // never holds a spinlock or writes into Octal PSRAM.
  RxSlot* rxQueue_;
  alignas(ACHAEMENID_CACHE_LINE_BYTES) std::atomic<uint8_t> rxHead_;
  alignas(ACHAEMENID_CACHE_LINE_BYTES) std::atomic<uint8_t> rxTail_;
  std::atomic<uint32_t> droppedRx_;
  std::atomic<bool> txPaused_;
  std::atomic<bool> pendingRadioSync_;

  PendingCmd pendingCmds_[MAX_PENDING_CMDS];
  uint8_t knownMacs_[MAX_AUX_NODES][6];
  wifi_interface_t knownIfidx_[MAX_AUX_NODES];
  bool knownValid_[MAX_AUX_NODES];
  bool broadcastCached_;
  wifi_interface_t broadcastIfidx_;
  wifi_interface_t cachedIfidx_;
  uint8_t cachedChannel_;
  uint32_t lastSeenMs_[MAX_AUX_NODES];
  uint16_t lastBootId_[MAX_AUX_NODES];
  bool hasBootId_[MAX_AUX_NODES];

  uint16_t hubBootId_;
  uint8_t txSeq_;
  bool initialized_;
  bool started_;
};

} // namespace uniuno

#endif // defined(ESP32) && ACHAEMENID_ENABLE_ESP_NOW
#endif // ACHAEMENID_ESP_NOW_H

