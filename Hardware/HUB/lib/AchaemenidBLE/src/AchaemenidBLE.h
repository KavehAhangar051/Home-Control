#pragma once

#include <ProjectConfig.h>

#if defined(ESP32) && ACHAEMENID_ENABLE_BLE

#include <Core/Async/Executor.h>
#include <NimBLEDevice.h>
#include <Optimization/FramedSpscRing.h>
#include <atomic>
#include <cstddef>
#include <cstdint>
#include <utility>

namespace uniuno {

class AchaemenidBLE {
public:
  using CommandQueue = FramedSpscRing<ACHAEMENID_BLE_RX_RING_BYTES>;
  using CommandHandler = void (*)(const uint8_t* payload, size_t len);
  using TransferStateCallback = void (*)(bool active);

  AchaemenidBLE();
  ~AchaemenidBLE();

  void attachExecutor(Executor* executor, CommandHandler handler);
  void setTransferStateCallback(TransferStateCallback cb) { transferStateCb_ = cb; }
  bool begin();
  bool isConnected() const;
  bool hasActiveTransfer() const { return txActive_.load(std::memory_order_acquire); }
  HOT_PATH FORCE_INLINE bool hasPendingCommands() const { return commandQueue_.hasPending(); }

  template <typename Callback> HOT_PATH size_t processPendingCommands(Callback&& callback, size_t maxFrames = 2U) {
    return commandQueue_.drain(std::forward<Callback>(callback), maxFrames);
  }

  void sendResponse(const char* payload);
  void sendResponse(const uint8_t* payload, size_t length);
  void broadcastState(const char* stateJson);
  uint32_t droppedCommandCount() const { return commandQueue_.droppedCount(); }
  uint32_t droppedTxCount() const { return droppedTxCount_.load(std::memory_order_relaxed); }

private:
  static constexpr uint8_t kChunkMagic0 = 0xA5U;
  static constexpr uint8_t kChunkVersion = 0x01U;
  static constexpr uint8_t kChunkFlagStart = 0x80U;
  static constexpr uint8_t kChunkFlagEnd = 0x40U;
  static constexpr uint8_t kChunkSeqMask = 0x3FU;
  static constexpr size_t kChunkHeaderSize = 3U;
  static constexpr size_t kMaxRxMessageBytes = 1536U;

  static AsyncState rxTaskThunk(void* ctx);
  static AsyncState txTaskThunk(void* ctx);
  void stepTxPump();
  void finishTxTransfer();
  void updatePeerPayloadMax(uint16_t mtu);

  class ServerCallbacks final : public NimBLEServerCallbacks {
  public:
    explicit ServerCallbacks(AchaemenidBLE& owner) : owner_(owner) {}
    void onConnect(NimBLEServer* server, NimBLEConnInfo& connInfo) override;
    void onDisconnect(NimBLEServer* server, NimBLEConnInfo& connInfo, int reason) override;
    void onMTUChange(uint16_t mtu, NimBLEConnInfo& connInfo) override;

  private:
    AchaemenidBLE& owner_;
  };

  class CommandCallbacks final : public NimBLECharacteristicCallbacks {
  public:
    CommandCallbacks(CommandQueue& queue, TaskHandle& rxTaskHandle) : queue_(queue), rxTaskHandle_(rxTaskHandle) {}
    void onWrite(NimBLECharacteristic* characteristic, NimBLEConnInfo& connInfo) override;
    void resetReassembly();

  private:
    CommandQueue& queue_;
    TaskHandle& rxTaskHandle_;
    uint8_t reasmBuf_[kMaxRxMessageBytes]{};
    size_t reasmLen_ = 0U;
    uint8_t reasmNextSeq_ = 0U;
    bool reasmActive_ = false;
  };

  CommandQueue commandQueue_;
  TaskHandle rxTaskHandle_;
  TaskHandle txTaskHandle_;
  CommandHandler commandHandler_ = nullptr;
  TransferStateCallback transferStateCb_ = nullptr;
  ServerCallbacks serverCallbacks_;
  CommandCallbacks commandCallbacks_;
  NimBLEServer* server_ = nullptr;
  NimBLECharacteristic* responseCharacteristic_ = nullptr;
  std::atomic<size_t> peerPayloadMax_{20U};
  std::atomic<uint32_t> droppedTxCount_{0U};
  uint8_t* txBuf_ = nullptr;
  size_t txLen_ = 0U;
  size_t txOffset_ = 0U;
  uint8_t txChunkIdx_ = 0U;
  uint8_t txRetriesLeft_ = 0U;
  std::atomic<bool> txActive_{false};
  std::atomic<bool> txCancelRequested_{false};
  bool txSingleFrame_ = false;
  bool started_ = false;
};

} // namespace uniuno

#endif // defined(ESP32) && ACHAEMENID_ENABLE_BLE
