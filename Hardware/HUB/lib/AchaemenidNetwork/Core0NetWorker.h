#pragma once

#include <ProjectConfig.h>
#include <atomic>
#include <cstdint>

#ifdef ESP32
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#endif

namespace uniuno {

/**
 * @brief Single persistent Core 0 multiplexed network I/O worker.
 *
 * Replaces separate FreeRTOS tasks for MQTT (`mqttclient`, 5,120 B stack) and
 * Cloud WebSocket (`wsIo`, 8,192 B stack) with one unified task driven by
 * `lwip_sock_rx_hook` / `xTaskNotifyGive`, saving ~5 KB internal SRAM and
 * physically serializing TLS handshakes.
 */
class Core0NetWorker {
public:
  using StepFn = uint32_t (*)(void* ctx);

  static constexpr uint8_t kMaxClients = 2U;
  static constexpr uint32_t kTaskStackBytes = 8192U;
  static constexpr UBaseType_t kTaskPriority = 1U;
  static constexpr BaseType_t kTaskCore = ACHAEMENID_ASYNC_TCP_CORE;
  static constexpr uint32_t kMaxIdleSleepMs = 250U;

  Core0NetWorker() = default;
  ~Core0NetWorker();

  Core0NetWorker(const Core0NetWorker&) = delete;
  Core0NetWorker& operator=(const Core0NetWorker&) = delete;

  bool registerClient(StepFn fn, void* ctx);
  bool start();
  void stop();
  void notify() const;

#ifdef ESP32
  TaskHandle_t taskHandle() const { return taskHandle_.load(std::memory_order_acquire); }
#endif

private:
  struct ClientEntry {
    StepFn fn = nullptr;
    void* ctx = nullptr;
  };

#ifdef ESP32
  static void taskEntry(void* param);
  void runLoop();
  std::atomic<TaskHandle_t> taskHandle_{nullptr};
#endif
  ClientEntry clients_[kMaxClients]{};
  uint8_t clientCount_ = 0U;
  std::atomic<bool> stopRequested_{false};
  mutable std::atomic<bool> sleeping_{false};
  mutable std::atomic<bool> pending_{false};
};

} // namespace uniuno

