/*
 * SPDX-FileCopyrightText: 2023 Espressif Systems (Shanghai) CO LTD
 *
 * SPDX-License-Identifier: Apache-2.0
 */

#include <algorithm>
#include <atomic>
#include <new> //std::nothrow

#include "NetworkEvents.h"
#include "NetworkManager.h"
#include "NetworkAsm.h"
#include "esp_task.h"
#include "esp32-hal.h"
#include <esp_heap_caps.h>
#include <freertos/portmacro.h>

#ifndef ARDUINO_NETWORK_EVENT_TASK_STACK_SIZE
#define ARDUINO_NETWORK_EVENT_TASK_STACK_SIZE 4096
#endif

// Memory-for-Speed: Zero-heap 16-slot internal DRAM slab for queued arduino_event_t payloads.
// Allocated lazily outside critical sections (safe across Core 0/1, zero .dram0.bss impact).
static constexpr size_t kEventPoolSlots = 16U;
static constexpr size_t kEventPoolTotalBytes = kEventPoolSlots * sizeof(arduino_event_t);
static std::atomic<arduino_event_t*> s_eventPoolBase{nullptr};
static uint32_t s_eventPoolFreeMask = (1UL << kEventPoolSlots) - 1U;
static portMUX_TYPE s_eventPoolMux = portMUX_INITIALIZER_UNLOCKED;

static arduino_event_t* ensureEventPoolBase() {
  arduino_event_t* base = s_eventPoolBase.load(std::memory_order_acquire);
  if (LIKELY(base != nullptr)) {
    return base;
  }
  // Allocate outside spinlock (heap_caps_malloc takes FreeRTOS heap mutex)
  arduino_event_t* candidate =
      static_cast<arduino_event_t*>(heap_caps_malloc(kEventPoolTotalBytes, MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT));
  if (UNLIKELY(candidate == nullptr)) {
    return nullptr;
  }
  arduino_event_t* expected = nullptr;
  if (!s_eventPoolBase.compare_exchange_strong(expected, candidate, std::memory_order_release,
                                               std::memory_order_acquire)) {
    heap_caps_free(candidate);
    return expected;
  }
  return candidate;
}

static arduino_event_t* allocEventSlot() {
  arduino_event_t* base = ensureEventPoolBase();
  if (LIKELY(base != nullptr)) {
    portENTER_CRITICAL(&s_eventPoolMux);
    const uint32_t mask = s_eventPoolFreeMask;
    if (LIKELY(mask != 0U)) {
      const uint32_t idx = network_asm::asm_ctz32(mask);
      s_eventPoolFreeMask = mask & ~(1UL << idx);
      portEXIT_CRITICAL(&s_eventPoolMux);
      return &base[idx];
    }
    portEXIT_CRITICAL(&s_eventPoolMux);
  }
  return new (std::nothrow) arduino_event_t();
}

static void freeEventSlot(arduino_event_t* ptr) {
  if (UNLIKELY(!ptr)) {
    return;
  }
  arduino_event_t* basePtr = s_eventPoolBase.load(std::memory_order_acquire);
  if (LIKELY(basePtr != nullptr)) {
    const uintptr_t base = reinterpret_cast<uintptr_t>(basePtr);
    const uintptr_t p = reinterpret_cast<uintptr_t>(ptr);
    if (LIKELY(network_asm::asm_in_range(p, base, kEventPoolTotalBytes))) {
      const uint32_t idx = static_cast<uint32_t>(ptr - basePtr);
      portENTER_CRITICAL(&s_eventPoolMux);
      s_eventPoolFreeMask |= (1UL << idx);
      portEXIT_CRITICAL(&s_eventPoolMux);
      return;
    }
  }
  delete ptr;
}

NetworkEvents::NetworkEvents()
    : _arduino_event_group(nullptr), _arduino_event_queue(nullptr), _arduino_event_task_handle(nullptr) {}

NetworkEvents::~NetworkEvents() {
  if (_arduino_event_task_handle != nullptr) {
    vTaskDelete(_arduino_event_task_handle);
    _arduino_event_task_handle = nullptr;
  }
  if (_arduino_event_group != nullptr) {
    vEventGroupDelete(_arduino_event_group);
    _arduino_event_group = nullptr;
  }
  if (_arduino_event_queue != nullptr) {
    arduino_event_t* event = nullptr;
    // consume queue
    while (xQueueReceive(_arduino_event_queue, &event, 0) == pdTRUE) {
      freeEventSlot(event);
    }
    vQueueDelete(_arduino_event_queue);
    _arduino_event_queue = nullptr;
  }
  if (_mtx != nullptr) {
    vSemaphoreDelete(_mtx);
    _mtx = nullptr;
  }
}

static uint32_t s_networkEventsInitialBits = 0U;

bool NetworkEvents::initNetworkEvents() {
  if (!_arduino_event_group) {
    _arduino_event_group = xEventGroupCreate();
    if (!_arduino_event_group) {
      log_e("Network Event Group Create Failed!");
      return false;
    }
    xEventGroupSetBits(_arduino_event_group, s_networkEventsInitialBits);
  }

  if (!_arduino_event_queue) {
    _arduino_event_queue = xQueueCreate(32, sizeof(arduino_event_t*));
    if (!_arduino_event_queue) {
      log_e("Network Event Queue Create Failed!");
      return false;
    }
  }

  if (!_mtx) {
    _mtx = xSemaphoreCreateMutex();
    if (!_mtx) {
      log_e("Network Event Mutex Create Failed!");
      return false;
    }
  }

  const esp_err_t err = esp_event_loop_create_default();
  if (err != ESP_OK && err != ESP_ERR_INVALID_STATE) {
    log_e("esp_event_loop_create_default failed!");
    return false;
  }

  if (!_arduino_event_task_handle) {
    xTaskCreateUniversal([](void* self) { static_cast<NetworkEvents*>(self)->_checkForEvent(); },
                         "arduino_events",                      // label
                         ARDUINO_NETWORK_EVENT_TASK_STACK_SIZE, // event task's stack size
                         this, ESP_TASKD_EVENT_PRIO - 1, &_arduino_event_task_handle, ARDUINO_EVENT_RUNNING_CORE);
    if (!_arduino_event_task_handle) {
      log_e("Network Event Task Start Failed!");
      return false;
    }
  }

  return true;
}

NETWORKCORE_S3_IRAM bool NetworkEvents::postEvent(const arduino_event_t* data) {
  if (UNLIKELY(data == nullptr || _arduino_event_queue == nullptr)) {
    return false;
  }
  arduino_event_t* event = allocEventSlot();
  if (UNLIKELY(event == nullptr)) {
    log_e("Arduino Event Malloc Failed!");
    return false;
  }

  memcpy(event, data, sizeof(arduino_event_t));
  if (UNLIKELY(xQueueSend(_arduino_event_queue, &event, portMAX_DELAY) != pdPASS)) {
    log_e("Arduino Event Send Failed!");
    freeEventSlot(event); // release slot on error
    return false;
  }
  return true;
}

void NetworkEvents::_checkForEvent() {
  // this task can't run without the queue
  if (UNLIKELY(_arduino_event_queue == nullptr)) {
    _arduino_event_task_handle = nullptr;
    vTaskDelete(nullptr);
    return;
  }

  // Reusable stack-resident snapshot container: releases _mtx before invoking user callbacks
  // so callbacks that call onEvent()/removeEvent() never deadlock or invalidate iterators.
  uniuno::SmallVector<NetworkEventCbList_t, 8> dispatchSnapshot;

  for (;;) {
    arduino_event_t* event = nullptr;
    if (xQueueReceive(_arduino_event_queue, &event, portMAX_DELAY) != pdTRUE) {
      continue;
    }
    if (UNLIKELY(event == nullptr)) {
      continue;
    }
    const arduino_event_id_t evId = event->event_id;
    log_v("Network Event: %d - %s", evId, eventName(evId));

    dispatchSnapshot.clear();
    _lock();
    for (const auto& entry : _cbEventList) {
      if ((entry.event == evId || entry.event == ARDUINO_EVENT_MAX) && (entry.cb || entry.fcb || entry.scb)) {
        dispatchSnapshot.push_back(entry);
      }
    }
    _unlock();

    for (auto& entry : dispatchSnapshot) {
      if (entry.cb) {
        entry.cb(evId);
        continue;
      }
      if (entry.fcb) {
        entry.fcb(evId, event->event_info);
        continue;
      }
      if (entry.scb) {
        entry.scb(event);
      }
    }

    // release the event slot back to pool
    freeEventSlot(event);
  }

  vTaskDelete(nullptr);
}

network_event_handle_t NetworkEvents::onEvent(NetworkEventCb cbEvent, arduino_event_id_t event) {
  if (!cbEvent) {
    return 0;
  }

  _lock();
  _cbEventList.emplace_back(++_current_id, cbEvent, nullptr, nullptr, event);
  const network_event_handle_t id = _cbEventList.back().id;
  _unlock();
  return id;
}

network_event_handle_t NetworkEvents::onEvent(NetworkEventFuncCb cbEvent, arduino_event_id_t event) {
  if (!cbEvent) {
    return 0;
  }

  _lock();
  _cbEventList.emplace_back(++_current_id, nullptr, std::move(cbEvent), nullptr, event);
  const network_event_handle_t id = _cbEventList.back().id;
  _unlock();
  return id;
}

network_event_handle_t NetworkEvents::onEvent(NetworkEventSysCb cbEvent, arduino_event_id_t event) {
  if (!cbEvent) {
    return 0;
  }

  _lock();
  _cbEventList.emplace_back(++_current_id, nullptr, nullptr, cbEvent, event);
  const network_event_handle_t id = _cbEventList.back().id;
  _unlock();
  return id;
}

network_event_handle_t NetworkEvents::onSysEvent(NetworkEventCb cbEvent, arduino_event_id_t event) {
  if (!cbEvent) {
    return 0;
  }

  _lock();
  _cbEventList.insert(_cbEventList.begin(), NetworkEventCbList_t(++_current_id, cbEvent, nullptr, nullptr, event));
  const network_event_handle_t id = _cbEventList.front().id;
  _unlock();
  return id;
}

network_event_handle_t NetworkEvents::onSysEvent(NetworkEventFuncCb cbEvent, arduino_event_id_t event) {
  if (!cbEvent) {
    return 0;
  }

  _lock();
  _cbEventList.insert(_cbEventList.begin(),
                      NetworkEventCbList_t(++_current_id, nullptr, std::move(cbEvent), nullptr, event));
  const network_event_handle_t id = _cbEventList.front().id;
  _unlock();
  return id;
}

network_event_handle_t NetworkEvents::onSysEvent(NetworkEventSysCb cbEvent, arduino_event_id_t event) {
  if (!cbEvent) {
    return 0;
  }

  _lock();
  _cbEventList.insert(_cbEventList.begin(), NetworkEventCbList_t(++_current_id, nullptr, nullptr, cbEvent, event));
  const network_event_handle_t id = _cbEventList.front().id;
  _unlock();
  return id;
}

void NetworkEvents::removeEvent(NetworkEventCb cbEvent, arduino_event_id_t event) {
  if (!cbEvent) {
    return;
  }

  _lock();
  _cbEventList.erase(
      std::remove_if(_cbEventList.begin(), _cbEventList.end(),
                     [cbEvent, event](const NetworkEventCbList_t& e) { return e.cb == cbEvent && e.event == event; }),
      _cbEventList.end());
  _unlock();
}

void NetworkEvents::removeEvent(NetworkEventFuncCb cbEvent, arduino_event_id_t event) {
  if (!cbEvent) {
    return;
  }

  _lock();
  _cbEventList.erase(
      std::remove_if(_cbEventList.begin(), _cbEventList.end(),
                     [event](const NetworkEventCbList_t& e) { return static_cast<bool>(e.fcb) && e.event == event; }),
      _cbEventList.end());
  _unlock();
}

void NetworkEvents::removeEvent(NetworkEventSysCb cbEvent, arduino_event_id_t event) {
  if (!cbEvent) {
    return;
  }

  _lock();
  _cbEventList.erase(
      std::remove_if(_cbEventList.begin(), _cbEventList.end(),
                     [cbEvent, event](const NetworkEventCbList_t& e) { return e.scb == cbEvent && e.event == event; }),
      _cbEventList.end());
  _unlock();
}

void NetworkEvents::removeEvent(network_event_handle_t id) {
  _lock();
  _cbEventList.erase(std::remove_if(_cbEventList.begin(), _cbEventList.end(),
                                    [id](const NetworkEventCbList_t& e) { return e.id == id; }),
                     _cbEventList.end());
  _unlock();
}

int NetworkEvents::setStatusBits(int bits) {
  if (UNLIKELY(!_arduino_event_group)) {
    s_networkEventsInitialBits |= static_cast<uint32_t>(bits);
    return static_cast<int>(s_networkEventsInitialBits);
  }
  return static_cast<int>(xEventGroupSetBits(_arduino_event_group, static_cast<EventBits_t>(bits)));
}

int NetworkEvents::clearStatusBits(int bits) {
  if (UNLIKELY(!_arduino_event_group)) {
    s_networkEventsInitialBits &= ~static_cast<uint32_t>(bits);
    return static_cast<int>(s_networkEventsInitialBits);
  }
  return static_cast<int>(xEventGroupClearBits(_arduino_event_group, static_cast<EventBits_t>(bits)));
}

int NetworkEvents::getStatusBits() const {
  if (UNLIKELY(!_arduino_event_group)) {
    return static_cast<int>(s_networkEventsInitialBits);
  }
  return static_cast<int>(xEventGroupGetBits(_arduino_event_group));
}

int NetworkEvents::waitStatusBits(int bits, uint32_t timeout_ms) {
  if (UNLIKELY(!_arduino_event_group)) {
    return 0;
  }
  return static_cast<int>(xEventGroupWaitBits(_arduino_event_group, // The event group being tested.
                                              static_cast<EventBits_t>(bits), // Bits to wait for.
                                              pdFALSE,              // bits should not be cleared before returning.
                                              pdTRUE,               // wait for all bits.
                                              pdMS_TO_TICKS(timeout_ms)) &
                          static_cast<EventBits_t>(bits));
}

/**
 * @brief Convert arduino_event_id_t to a C string.
 * @param [in] id The event id to be converted.
 * @return A string representation of the event id.
 */
const char* NetworkEvents::eventName(arduino_event_id_t id) {
  switch (id) {
  case ARDUINO_EVENT_ETH_START:
    return "ETH_START";
  case ARDUINO_EVENT_ETH_STOP:
    return "ETH_STOP";
  case ARDUINO_EVENT_ETH_CONNECTED:
    return "ETH_CONNECTED";
  case ARDUINO_EVENT_ETH_DISCONNECTED:
    return "ETH_DISCONNECTED";
  case ARDUINO_EVENT_ETH_GOT_IP:
    return "ETH_GOT_IP";
  case ARDUINO_EVENT_ETH_LOST_IP:
    return "ETH_LOST_IP";
  case ARDUINO_EVENT_ETH_GOT_IP6:
    return "ETH_GOT_IP6";
  case ARDUINO_EVENT_PPP_START:
    return "PPP_START";
  case ARDUINO_EVENT_PPP_STOP:
    return "PPP_STOP";
  case ARDUINO_EVENT_PPP_CONNECTED:
    return "PPP_CONNECTED";
  case ARDUINO_EVENT_PPP_DISCONNECTED:
    return "PPP_DISCONNECTED";
  case ARDUINO_EVENT_PPP_GOT_IP:
    return "PPP_GOT_IP";
  case ARDUINO_EVENT_PPP_LOST_IP:
    return "PPP_LOST_IP";
  case ARDUINO_EVENT_PPP_GOT_IP6:
    return "PPP_GOT_IP6";
#if SOC_WIFI_SUPPORTED || CONFIG_ESP_HOSTED_ENABLED
  case ARDUINO_EVENT_WIFI_OFF:
    return "WIFI_OFF";
  case ARDUINO_EVENT_WIFI_READY:
    return "WIFI_READY";
  case ARDUINO_EVENT_WIFI_SCAN_DONE:
    return "SCAN_DONE";
  case ARDUINO_EVENT_WIFI_STA_START:
    return "STA_START";
  case ARDUINO_EVENT_WIFI_STA_STOP:
    return "STA_STOP";
  case ARDUINO_EVENT_WIFI_STA_CONNECTED:
    return "STA_CONNECTED";
  case ARDUINO_EVENT_WIFI_STA_DISCONNECTED:
    return "STA_DISCONNECTED";
  case ARDUINO_EVENT_WIFI_STA_AUTHMODE_CHANGE:
    return "STA_AUTHMODE_CHANGE";
  case ARDUINO_EVENT_WIFI_STA_GOT_IP:
    return "STA_GOT_IP";
  case ARDUINO_EVENT_WIFI_STA_GOT_IP6:
    return "STA_GOT_IP6";
  case ARDUINO_EVENT_WIFI_STA_LOST_IP:
    return "STA_LOST_IP";
  case ARDUINO_EVENT_WIFI_AP_START:
    return "AP_START";
  case ARDUINO_EVENT_WIFI_AP_STOP:
    return "AP_STOP";
  case ARDUINO_EVENT_WIFI_AP_STACONNECTED:
    return "AP_STACONNECTED";
  case ARDUINO_EVENT_WIFI_AP_STADISCONNECTED:
    return "AP_STADISCONNECTED";
  case ARDUINO_EVENT_WIFI_AP_STAIPASSIGNED:
    return "AP_STAIPASSIGNED";
  case ARDUINO_EVENT_WIFI_AP_PROBEREQRECVED:
    return "AP_PROBEREQRECVED";
  case ARDUINO_EVENT_WIFI_AP_GOT_IP6:
    return "AP_GOT_IP6";
  case ARDUINO_EVENT_WIFI_FTM_REPORT:
    return "FTM_REPORT";
  case ARDUINO_EVENT_WPS_ER_SUCCESS:
    return "WPS_ER_SUCCESS";
  case ARDUINO_EVENT_WPS_ER_FAILED:
    return "WPS_ER_FAILED";
  case ARDUINO_EVENT_WPS_ER_TIMEOUT:
    return "WPS_ER_TIMEOUT";
  case ARDUINO_EVENT_WPS_ER_PIN:
    return "WPS_ER_PIN";
  case ARDUINO_EVENT_WPS_ER_PBC_OVERLAP:
    return "WPS_ER_PBC_OVERLAP";
  case ARDUINO_EVENT_SC_SCAN_DONE:
    return "SC_SCAN_DONE";
  case ARDUINO_EVENT_SC_FOUND_CHANNEL:
    return "SC_FOUND_CHANNEL";
  case ARDUINO_EVENT_SC_GOT_SSID_PSWD:
    return "SC_GOT_SSID_PSWD";
  case ARDUINO_EVENT_SC_SEND_ACK_DONE:
    return "SC_SEND_ACK_DONE";
  case ARDUINO_EVENT_PROV_INIT:
    return "PROV_INIT";
  case ARDUINO_EVENT_PROV_DEINIT:
    return "PROV_DEINIT";
  case ARDUINO_EVENT_PROV_START:
    return "PROV_START";
  case ARDUINO_EVENT_PROV_END:
    return "PROV_END";
  case ARDUINO_EVENT_PROV_CRED_RECV:
    return "PROV_CRED_RECV";
  case ARDUINO_EVENT_PROV_CRED_FAIL:
    return "PROV_CRED_FAIL";
  case ARDUINO_EVENT_PROV_CRED_SUCCESS:
    return "PROV_CRED_SUCCESS";
#endif
  default:
    return "";
  }
}
