#include "Core0NetWorker.h"

#ifdef ESP32
#include <Utilities/logging.h>

namespace uniuno {

Core0NetWorker::~Core0NetWorker() {
  stop();
  for (int i = 0; i < 100 && taskHandle_.load(std::memory_order_acquire) != nullptr; ++i) {
    vTaskDelay(pdMS_TO_TICKS(10));
  }
}

bool Core0NetWorker::registerClient(StepFn fn, void* ctx) {
  if (fn == nullptr || clientCount_ >= kMaxClients) {
    return false;
  }
  clients_[clientCount_] = {fn, ctx};
  ++clientCount_;
  return true;
}

bool Core0NetWorker::start() {
  if (taskHandle_.load(std::memory_order_acquire) != nullptr) {
    return true;
  }
  stopRequested_.store(false, std::memory_order_release);
  TaskHandle_t handle = nullptr;
  const BaseType_t ok = xTaskCreatePinnedToCore(&Core0NetWorker::taskEntry, "netIo", kTaskStackBytes, this,
                                                kTaskPriority, &handle, kTaskCore);
  if (ok != pdPASS || handle == nullptr) {
    ERROR("[NetIo] Failed to start unified Core 0 network worker task.");
    return false;
  }
  taskHandle_.store(handle, std::memory_order_release);
  INFOF("[NetIo] Unified Core 0 task started (stack=%lu B, core=%d, clients=%u).",
        static_cast<unsigned long>(kTaskStackBytes), static_cast<int>(kTaskCore),
        static_cast<unsigned int>(clientCount_));
  return true;
}

void Core0NetWorker::stop() {
  stopRequested_.store(true, std::memory_order_release);
  notify();
}

void Core0NetWorker::notify() const {
  pending_.store(true, std::memory_order_seq_cst);
  if (sleeping_.exchange(false, std::memory_order_seq_cst)) {
    TaskHandle_t handle = taskHandle_.load(std::memory_order_acquire);
    if (handle != nullptr) {
      xTaskNotifyGive(handle);
    }
  }
}

void Core0NetWorker::taskEntry(void* param) {
  auto* self = static_cast<Core0NetWorker*>(param);
  if (self != nullptr) {
    self->runLoop();
    self->taskHandle_.store(nullptr, std::memory_order_release);
  }
  vTaskDelete(nullptr);
}

void Core0NetWorker::runLoop() {
  while (!stopRequested_.load(std::memory_order_acquire)) {
    pending_.store(false, std::memory_order_release);
    uint32_t sleepMs = kMaxIdleSleepMs;
    const uint8_t count = clientCount_;
    for (uint8_t i = 0U; i < count; ++i) {
      const uint32_t suggested = clients_[i].fn(clients_[i].ctx);
      if (suggested < sleepMs) {
        sleepMs = suggested;
      }
    }
    if (sleepMs > 0U && !stopRequested_.load(std::memory_order_acquire)) {
      sleeping_.store(true, std::memory_order_seq_cst);
      if (!pending_.load(std::memory_order_seq_cst) && !stopRequested_.load(std::memory_order_acquire)) {
        ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(sleepMs));
      }
      sleeping_.store(false, std::memory_order_relaxed);
    }
  }
}

} // namespace uniuno

#else
namespace uniuno {
Core0NetWorker::~Core0NetWorker() = default;
bool Core0NetWorker::registerClient(StepFn fn, void* ctx) {
  if (fn == nullptr || clientCount_ >= kMaxClients) return false;
  clients_[clientCount_] = {fn, ctx};
  ++clientCount_;
  return true;
}
bool Core0NetWorker::start() { return true; }
void Core0NetWorker::stop() {}
void Core0NetWorker::notify() const {}
} // namespace uniuno
#endif

