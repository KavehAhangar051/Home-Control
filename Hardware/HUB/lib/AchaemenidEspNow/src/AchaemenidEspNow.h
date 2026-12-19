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
#include <esp_idf_version.h>
#include <esp_now.h>
#include <esp_wifi.h>
#include <freertos/portmacro.h>

namespace uniuno {

/**
 * @brief Hub-side ESP-NOW transport bridging virtual segments on the ESP32 central controller
 *        to auxiliary wireless ESP nodes (ESP8266-01, ESP8266-12, ESP32, etc.).
 */
class AchaemenidEspNow {
public:
  static constexpr size_t RX_QUEUE_CAPACITY = 16U;
  static constexpr size_t MAX_PENDING_CMDS = 8U;
  static constexpr uint32_t NODE_OFFLINE_TIMEOUT_MS = 16000U;
  static constexpr uint32_t CMD_RETRY_INTERVAL_MS = 120U;
  static constexpr uint8_t CMD_MAX_RETRIES = 2U;

  AchaemenidEspNow();

  void begin(AuxNodeManager* auxNodes, PinManager* pins, Executor* executor, EventDispatcher* eventBus);

  bool syncAllPeers();
  bool sendPinCommand(const VirtualPinCommandEvent& cmd);
  bool sendStateSync(uint8_t nodeId);
  bool sendHubBeacon(const uint8_t mac[6], uint8_t nodeId);

private:
  struct RxSlot {
    uint8_t srcMac[6];
    uint8_t len;
    uint8_t data[espnow_proto::MAX_WIRE_PACKET_SIZE];
  };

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
  bool ensurePeerAdded(const uint8_t mac[6]);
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

  portMUX_TYPE rxMux_;
  RxSlot rxQueue_[RX_QUEUE_CAPACITY];
  volatile uint8_t rxHead_;
  volatile uint8_t rxTail_;

  PendingCmd pendingCmds_[MAX_PENDING_CMDS];
  uint8_t knownMacs_[MAX_AUX_NODES][6];
  bool knownValid_[MAX_AUX_NODES];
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

