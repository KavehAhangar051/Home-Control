#pragma once

#include <ProjectConfig.h>

#if defined(ESP32) && ACHAEMENID_ENABLE_BLE

#include <NimBLEDevice.h>
#include <Optimization/FramedSpscRing.h>
#include <cstddef>
#include <cstdint>
#include <utility>

namespace uniuno {

class AchaemenidBLE {
public:
  using CommandQueue = FramedSpscRing<ACHAEMENID_BLE_RX_RING_BYTES>;

  AchaemenidBLE();
  bool begin();
  bool isConnected() const;
  HOT_PATH FORCE_INLINE bool hasPendingCommands() const { return commandQueue_.hasPending(); }

  template <typename Callback>
  HOT_PATH size_t processPendingCommands(Callback&& callback, size_t maxFrames = 2U) {
    return commandQueue_.drain(std::forward<Callback>(callback), maxFrames);
  }

  void sendResponse(const char* payload);
  void broadcastState(const char* stateJson);
  uint32_t droppedCommandCount() const { return commandQueue_.droppedCount(); }

private:
  class ServerCallbacks final : public NimBLEServerCallbacks {
  public:
    void onConnect(NimBLEServer* server, NimBLEConnInfo& connInfo) override;
    void onDisconnect(NimBLEServer* server, NimBLEConnInfo& connInfo, int reason) override;
    void onAuthenticationComplete(NimBLEConnInfo& connInfo) override;
  };

  class CommandCallbacks final : public NimBLECharacteristicCallbacks {
  public:
    explicit CommandCallbacks(CommandQueue& queue) : queue_(queue) {}
    void onWrite(NimBLECharacteristic* characteristic, NimBLEConnInfo& connInfo) override;

  private:
    CommandQueue& queue_;
  };

  CommandQueue commandQueue_;
  ServerCallbacks serverCallbacks_;
  CommandCallbacks commandCallbacks_;
  NimBLEServer* server_ = nullptr;
  NimBLECharacteristic* responseCharacteristic_ = nullptr;
  bool started_ = false;
};

} // namespace uniuno

#endif // defined(ESP32) && ACHAEMENID_ENABLE_BLE
