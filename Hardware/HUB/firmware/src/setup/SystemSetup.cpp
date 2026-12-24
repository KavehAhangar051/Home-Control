#include "SystemSetup.h"
#include <ProjectConfig.h>
#include <WireV2Codec.h>
#include <Optimization/PsramAlloc.h>
#include <core/Globals.h>
#include <Core/Error/ErrorHandler.h>
#include <Utilities/SystemDiagnostics.h>
#include <Utilities/logging.h>
#include <Utilities/modern_format.h>
#include <parsers/MqttCommandDispatcher.h>
#include <parsers/WireV2Dispatcher.h>
#include <parsers/StateParsers.h>
#include <parsers/SegmentParsers.h>
#include <parsers/RuleParsers.h>
#include <parsers/BusParsers.h>
#include <AchaemenidBus.h>
#include <NvsBusStorage.h>
#include <LocalWsOtaManager.h>
#include <core/WebSocketClient.h>
#include <core/WebSocketServer.h>
#include <RuleEngine.h>
#include "ESP32WiFiAdapter.h"
#include <AchaemenidNetwork.h>
#include <Core0NetWorker.h>
#include <RadioCoordinator.h>
#if defined(ESP32) && ACHAEMENID_ENABLE_BLE
#include <AchaemenidBLE.h>
#endif
#if defined(ESP32) && ACHAEMENID_ENABLE_ESP_NOW
#include <AchaemenidEspNow.h>
#endif

#ifdef ESP32
#include <esp_idf_version.h>
#include <esp_ota_ops.h>
#include <esp_system.h>
#include <esp_task_wdt.h>
#endif

namespace {

uniuno::diagnostics::OtaHealthGate s_otaHealthGate;
bool s_wdtRegistered = false;
uniuno::TaskHandle s_wdtTaskHandle;
uniuno::TaskHandle s_timerTaskHandle;

uniuno::AsyncState watchdogTaskThunk(void*) {
  pollWatchdogAndOtaHealth();
  return uniuno::AsyncState::Pending;
}

uniuno::AsyncState timerTaskThunk(void*) {
  if (LIKELY(appTimer != nullptr)) {
    appTimer->tick();
  }
  return uniuno::AsyncState::Pending;
}

void onTimerScheduleChanged(void*, bool hasNext, unsigned long nextExpiryMs) {
  if (!s_timerTaskHandle.isValid()) {
    return;
  }
  if (hasNext) {
    s_timerTaskHandle.scheduleAt(static_cast<uint32_t>(nextExpiryMs));
  } else {
    s_timerTaskHandle.sleep();
  }
}

#if defined(ESP32) && ACHAEMENID_ENABLE_BLE
void handleBleCommand(const uint8_t* payload, size_t len) {
  if (payload == nullptr || len == 0U) return;

  const uint8_t op = payload[0];
  if (op == uniuno::binary_protocol::OPCODE_V2_PING) {
    if (bleServer != nullptr) {
      uint8_t pong[uniuno::binary_protocol::V2_PONG_SIZE];
      bleServer->sendResponse(pong, uniuno::wire_v2::encodePong(pong));
    }
    return;
  }
  if (op == uniuno::binary_protocol::OPCODE_V2_SYNC_REQ) {
    if (bleServer != nullptr) {
      uint8_t syncBuf[640];
      const size_t syncLen = pinManager.exportStateBinary(syncBuf, sizeof(syncBuf), &auxNodeManager);
      if (syncLen > 0U) {
        bleServer->sendResponse(syncBuf, syncLen);
      }
    }
    return;
  }

  bool accepted = false;
  String response;
  if (op == '{') {
    accepted =
        (wsServer != nullptr) && wsServer->handleExternalMessage(reinterpret_cast<const char*>(payload), &response);
  } else if (mqttDispatcher != nullptr) {
    mqttDispatcher->handlePayload(payload, len, &eventBus);
    accepted = true;
  }

  // Hot v2 pin/pwm/batch commands emit their own compact 3-5B V2_CMD_ACK via EventHandlers.
  const bool suppressGenericAck =
      op == uniuno::binary_protocol::OPCODE_V2_PIN_SET || op == uniuno::binary_protocol::OPCODE_V2_PIN_SET_TIMED ||
      op == uniuno::binary_protocol::OPCODE_V2_PWM_SET || op == uniuno::binary_protocol::OPCODE_V2_BATCH_SET;
  if (suppressGenericAck) return;

  if (bleServer != nullptr) {
    if (response.length() > 0) {
      bleServer->sendResponse(response.c_str());
    } else {
      bleServer->sendResponse(accepted ? "{\"type\":\"ble_ack\",\"accepted\":true}"
                                       : "{\"type\":\"ble_ack\",\"accepted\":false}");
    }
  }
}
#endif

} // namespace

void setupErrorHandler() {
  uniuno::ErrorHandler::getInstance().onError([](const uniuno::ErrorInfo& info) {
    const char* sev = info.severity == uniuno::ErrorSeverity::CRITICAL  ? "CRIT"
                      : info.severity == uniuno::ErrorSeverity::ERROR   ? "ERR"
                      : info.severity == uniuno::ErrorSeverity::WARNING ? "WARN"
                                                                        : "INFO";
    Serial.print(::fmt::format(FMT_STRING("[{}] {}: {}\n"), sev, info.context, info.message).c_str());
  });
  uniuno::ErrorHandler::getInstance().setThrottle("HTTP", ACHAEMENID_ERROR_THROTTLE_MS);
  uniuno::ErrorHandler::getInstance().setThrottle("MQTT", ACHAEMENID_ERROR_THROTTLE_MS);
}

void setupWatchdog(uint32_t timeoutSec) {
  s_otaHealthGate.begin(millis(), ACHAEMENID_OTA_CONFIRM_DELAY_MS);

#ifdef ESP32
  const char* reason = uniuno::diagnostics::resetReasonToString(static_cast<int>(esp_reset_reason()));
  INFOF(FMT_COMPILE("[Health] Boot diagnostics: resetReason={}, freeHeap={:d}, minFreeHeap={:d}"), reason,
        static_cast<unsigned long>(ESP.getFreeHeap()), static_cast<unsigned long>(ESP.getMinFreeHeap()));
#if defined(CONFIG_IDF_TARGET_ESP32S3)
  const uint32_t flashBytes = ESP.getFlashChipSize();
  const uint32_t psramBytes = ESP.getPsramSize();
  const uint32_t freePsramBytes = ESP.getFreePsram();
  INFOF(FMT_COMPILE("[Health] {}: flash={:d} B, PSRAM free={:d}/{:d} B"), ESP.getChipModel(),
        static_cast<unsigned long>(flashBytes), static_cast<unsigned long>(freePsramBytes),
        static_cast<unsigned long>(psramBytes));
  if (flashBytes != 16UL * 1024 * 1024 || psramBytes == 0) {
    WARNING("[Health] Check N16R8 memory configuration: expected 16 MB flash and enabled octal PSRAM.");
  }
#endif

#if defined(ESP_IDF_VERSION) && (ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(5, 0, 0))
  esp_task_wdt_config_t twdtCfg = {};
  twdtCfg.timeout_ms = timeoutSec * 1000U;
  twdtCfg.idle_core_mask = 0;
  twdtCfg.trigger_panic = true;
  esp_err_t wdtErr = esp_task_wdt_reconfigure(&twdtCfg);
  if (wdtErr == ESP_ERR_INVALID_STATE) {
    wdtErr = esp_task_wdt_init(&twdtCfg);
  }
#else
  esp_err_t wdtErr = esp_task_wdt_init(timeoutSec, true);
#endif
  if (wdtErr == ESP_OK || wdtErr == ESP_ERR_INVALID_STATE) {
    const esp_err_t addErr = esp_task_wdt_add(nullptr);
    if (addErr == ESP_OK || addErr == ESP_ERR_INVALID_ARG) {
      s_wdtRegistered = true;
      INFOF(FMT_COMPILE("[Health] Task Watchdog armed ({:d}s timeout)."), static_cast<unsigned long>(timeoutSec));
    } else {
      WARNINGF(FMT_COMPILE("[Health] Failed to subscribe loopTask to TWDT (err={:d})."), static_cast<int>(addErr));
    }
  } else {
    WARNINGF(FMT_COMPILE("[Health] Failed to initialize TWDT (err={:d})."), static_cast<int>(wdtErr));
  }
#else
  (void)timeoutSec;
#endif

  if (s_wdtTaskHandle.isValid()) {
    s_wdtTaskHandle.cancel();
  }
  s_wdtTaskHandle = executor.executeRawInterval(&watchdogTaskThunk, nullptr, ACHAEMENID_WDT_FEED_INTERVAL_MS,
                                                uniuno::TaskPriority::Background);
}

void pollWatchdogAndOtaHealth() {
#ifdef ESP32
  if (s_wdtRegistered) {
    esp_task_wdt_reset();
  }
  if (!s_otaHealthGate.isConfirmed()) {
    const bool netConnected = (::network != nullptr) && ::network->isConnected();
    if (s_otaHealthGate.shouldConfirm(millis(), netConnected)) {
      const esp_partition_t* running = esp_ota_get_running_partition();
      esp_ota_img_states_t otaState = ESP_OTA_IMG_UNDEFINED;
      if (running != nullptr && esp_ota_get_state_partition(running, &otaState) == ESP_OK &&
          otaState == ESP_OTA_IMG_PENDING_VERIFY) {
        if (esp_ota_mark_app_valid_cancel_rollback() == ESP_OK) {
          INFO("[Health] OTA firmware verified after stable boot; rollback cancelled.");
        }
      }
      s_otaHealthGate.markConfirmed();
    }
  }
#endif
}

void setupNetworkAndTime() {
  uniuno::RadioCoordinator::instance().init();
#if ACHAEMENID_TARGET_ESP32S3
  static uniuno::ESP32WiFiAdapter* wifiAdapter = uniuno::psramNew<uniuno::ESP32WiFiAdapter>();
  static uniuno::AchaemenidNetwork* networkInstance = uniuno::psramNew<uniuno::AchaemenidNetwork>(wifiAdapter);
  ::network = networkInstance;
#else
  static uniuno::ESP32WiFiAdapter wifiAdapter;
  static uniuno::AchaemenidNetwork networkInstance(&wifiAdapter);
  ::network = &networkInstance;
#endif
}

void setupTimer() {
  uniuno::TimerFeatures features;
  features.timeout = true;
  features.interval = true;
  features.clear = true;
  // Keep appTimer in zero-wait-state Internal SRAM on all targets (incl. ESP32-S3)
  // so real-time timer ticks never stall on Octal PSRAM cache misses.
  static uniuno::Timer timerInstance(features, millis, &eventBus);
  appTimer = &timerInstance;

  if (appTimer != nullptr) {
    if (s_timerTaskHandle.isValid()) {
      s_timerTaskHandle.cancel();
    }
    s_timerTaskHandle = executor.executeRawEventDriven(&timerTaskThunk, nullptr, uniuno::TaskPriority::Realtime);
    appTimer->setScheduleHook(&onTimerScheduleChanged, nullptr);
  }
}

void setupMqtt() {
#if ACHAEMENID_TARGET_ESP32S3
  static uniuno::MqttCommandDispatcher* dispatcherInstance = uniuno::psramNew<uniuno::MqttCommandDispatcher>();
  mqttDispatcher = dispatcherInstance;

  static uniuno::StateParsers* stateHandler = uniuno::psramNew<uniuno::StateParsers>();
  static uniuno::SegmentParsers* segmentHandler = uniuno::psramNew<uniuno::SegmentParsers>();
  static uniuno::RuleParsers* ruleHandler = uniuno::psramNew<uniuno::RuleParsers>();

  if (mqttDispatcher != nullptr) {
    mqttDispatcher->registerHandler(stateHandler);
    mqttDispatcher->registerHandler(segmentHandler);
    mqttDispatcher->registerHandler(ruleHandler);
  }
#else
  static uniuno::MqttCommandDispatcher dispatcherInstance;
  mqttDispatcher = &dispatcherInstance;

  static uniuno::StateParsers stateHandler;
  static uniuno::SegmentParsers segmentHandler;
  static uniuno::RuleParsers ruleHandler;

  mqttDispatcher->registerHandler(&stateHandler);
  mqttDispatcher->registerHandler(&segmentHandler);
  mqttDispatcher->registerHandler(&ruleHandler);
#endif

  mqttClient.setCallback([](const uint8_t* payload, size_t len) {
    if (mqttDispatcher) {
      mqttDispatcher->handlePayload(payload, len, &eventBus);
    }
  });
  mqttClient.attachExecutor(&executor);
  mqttClient.attachEventBus(&eventBus);
}

void setupWebSocket() {
  auto stateProvider = []() -> String { return pinManager.exportStateJson(&auxNodeManager); };

#if ACHAEMENID_TARGET_ESP32S3
  static uniuno::AchaemenidWebSocketClient* wsClientInstance =
      uniuno::psramNew<uniuno::AchaemenidWebSocketClient>(&eventBus, stateProvider);
  // Keep local WebSocket server in zero-wait-state internal SRAM for minimum dashboard latency.
  static uniuno::AchaemenidWebSocketServer wsServerInstance(&eventBus, stateProvider);
  wsClient = wsClientInstance;
  wsServer = &wsServerInstance;
#else
  static uniuno::AchaemenidWebSocketClient wsClientInstance(&eventBus, stateProvider);
  static uniuno::AchaemenidWebSocketServer wsServerInstance(&eventBus, stateProvider);
  wsClient = &wsClientInstance;
  wsServer = &wsServerInstance;
#endif

  if (wsServer != nullptr) {
#if ACHAEMENID_TARGET_ESP32S3
    static uniuno::LocalWsOtaManager* localWsOta = uniuno::psramNew<uniuno::LocalWsOtaManager>();
#else
    static uniuno::LocalWsOtaManager localWsOtaInstance;
    static uniuno::LocalWsOtaManager* localWsOta = &localWsOtaInstance;
#endif
    if (localWsOta != nullptr) {
      localWsOta->attach(
          &executor,
          [](void*, const char* json, size_t len) {
            if (wsServer != nullptr) {
              wsServer->broadcastState(json, len);
            }
          },
          nullptr);
    }

    wsServer->setBinaryHandler([](const uint8_t* payload, size_t len) {
      if (UNLIKELY(payload == nullptr || len == 0U)) return;
      const uint8_t op = payload[0];
      // Fast path: hot real-time Wire v2 commands (0x80..0x87, excluding cold 0x84 sync) skip
      // PING/SYNC/OTA branches and the MqttCommandDispatcher wrapper entirely.
      if (LIKELY(op >= uniuno::binary_protocol::OPCODE_V2_PIN_SET &&
                 op <= uniuno::binary_protocol::OPCODE_V2_ADC_READ &&
                 op != uniuno::binary_protocol::OPCODE_V2_SYNC_REQ)) {
        uniuno::dispatchWireV2(payload, len, &eventBus);
        return;
      }
      if (op == uniuno::binary_protocol::OPCODE_V2_PING) {
        if (wsServer != nullptr) {
          uint8_t pong[uniuno::binary_protocol::V2_PONG_SIZE];
          wsServer->broadcastBinary(pong, uniuno::wire_v2::encodePong(pong));
        }
        return;
      }
      if (op == uniuno::binary_protocol::OPCODE_V2_SYNC_REQ) {
        if (wsServer != nullptr) {
          uint8_t syncBuf[640];
          const size_t syncLen = pinManager.exportStateBinary(syncBuf, sizeof(syncBuf), &auxNodeManager);
          if (syncLen > 0U) {
            wsServer->broadcastBinary(syncBuf, syncLen);
          }
        }
        return;
      }
      if (uniuno::LocalWsOtaManager::isOtaOpcode(op)) {
        if (localWsOta != nullptr) {
          localWsOta->handleFrame(payload, len);
        }
        return;
      }
      if (mqttDispatcher != nullptr) {
        mqttDispatcher->handlePayload(payload, len, &eventBus);
      }
    });
    wsServer->attachExecutor(&executor);
  }

  if (wsClient != nullptr) {
    wsClient->attachExecutor(&executor);
#if defined(ESP32) && !defined(UNIUNO_NATIVE_TEST)
    static uniuno::Core0NetWorker s_core0NetWorker;
    s_core0NetWorker.registerClient(&uniuno::AchaemenidMQTT::core0StepThunk, &mqttClient);
    s_core0NetWorker.registerClient(&uniuno::AchaemenidWebSocketClient::core0StepThunk, wsClient);
    if (s_core0NetWorker.start()) {
      const TaskHandle_t netHandle = s_core0NetWorker.taskHandle();
      mqttClient.attachCore0Worker(netHandle);
      wsClient->attachCore0Worker(netHandle);
    }
#endif
    wsClient->begin(ACHAEMENID_DEFAULT_WS_URL);
  }
}

#if defined(ESP32) && ACHAEMENID_ENABLE_BLE
void setupBle() {
#if ACHAEMENID_TARGET_ESP32S3
  static uniuno::AchaemenidBLE* bleServerInstance = uniuno::psramNew<uniuno::AchaemenidBLE>();
  bleServer = bleServerInstance;
#else
  static uniuno::AchaemenidBLE bleServerInstance;
  bleServer = &bleServerInstance;
#endif
  if (bleServer != nullptr) {
    bleServer->setTransferStateCallback(
        [](bool active) { uniuno::RadioCoordinator::instance().setBleTransferActive(active); });
    bleServer->attachExecutor(&executor, &handleBleCommand);
  }
  if (bleServer == nullptr || !bleServer->begin()) {
    if (bleServer != nullptr) {
      bleServer->attachExecutor(nullptr, nullptr);
    }
    bleServer = nullptr;
    WARNING("[BLE] BLE transport initialization failed; Wi-Fi/WebSocket remains available.");
  }
}
#endif

#if defined(ESP32) && ACHAEMENID_ENABLE_ESP_NOW
void setupEspNow() {
#if ACHAEMENID_TARGET_ESP32S3
  static uniuno::AchaemenidEspNow* espNowInstance = uniuno::psramNew<uniuno::AchaemenidEspNow>();
  espNow = espNowInstance;
#else
  static uniuno::AchaemenidEspNow espNowInstance;
  espNow = &espNowInstance;
#endif
  if (espNow != nullptr) {
    espNow->begin(&auxNodeManager, &pinManager, &executor, &eventBus);
    uniuno::RadioCoordinator::instance().setEspNowHooks(
        [](bool scanning) {
          if (espNow != nullptr) espNow->setTxPaused(scanning);
        },
        []() {
          if (espNow != nullptr) espNow->markRadioChanged();
        });
  }
}
#endif

void setupRuleEngine() {
  RuleContext ctx = {&mqttClient, appTimer, &executor, &eventBus, &pinManager, &isDashboardOnline};
  // Keep ruleEngine in Internal SRAM on all targets (incl. ESP32-S3) so GPIO/analog triggers
  // execute without Octal PSRAM cache-miss stalls; cold parsers/network remain in PSRAM.
  static RuleEngine ruleEngineInstance(ctx);
  ruleEngine = &ruleEngineInstance;
}

namespace {

uniuno::TaskHandle s_busSaveTask;

uniuno::AsyncState busSaveTaskThunk(void*) {
  if (busStorage != nullptr && busEngine != nullptr) {
    busStorage->saveAll(*busEngine);
  }
  return uniuno::AsyncState::Pending;
}

} // namespace

void setupBusEngine() {
#if ACHAEMENID_TARGET_ESP32S3
  static uniuno::bus::BusEngine* engineInstance = uniuno::psramNew<uniuno::bus::BusEngine>();
  static uniuno::NvsBusStorage* storageInstance = uniuno::psramNew<uniuno::NvsBusStorage>();
  static uniuno::BusParsers* busParser = uniuno::psramNew<uniuno::BusParsers>(engineInstance);
  busEngine = engineInstance;
  busStorage = storageInstance;
  if (mqttDispatcher != nullptr && busParser != nullptr) {
    mqttDispatcher->registerHandler(busParser);
  }
#else
  static uniuno::bus::BusEngine engineInstance;
  static uniuno::NvsBusStorage storageInstance;
  static uniuno::BusParsers busParser(&engineInstance);
  busEngine = &engineInstance;
  busStorage = &storageInstance;
  if (mqttDispatcher != nullptr) {
    mqttDispatcher->registerHandler(&busParser);
  }
#endif

  if (busEngine != nullptr) {
    busEngine->attach(&executor, &pinManager, appTimer, &eventBus);
    if (busStorage != nullptr) {
      busStorage->loadAll(*busEngine);
    }
    s_busSaveTask = executor.executeRawEventDriven(&busSaveTaskThunk, nullptr, uniuno::TaskPriority::Background);
    eventBus.on<uniuno::BusSendRequestEvent>([](const uniuno::BusSendRequestEvent* evt) {
      if (busEngine != nullptr && evt != nullptr) {
        busEngine->enqueueSendCode(evt->busId, evt->codeId);
      }
    });
    eventBus.on<PinStateChangedEvent>([](const PinStateChangedEvent* evt) {
      if (busEngine != nullptr && evt != nullptr) {
        busEngine->dispatchPinTrigger(evt->pin, evt->state);
      }
    });
    eventBus.on<uniuno::IrFrameLearnedEvent>([](const uniuno::IrFrameLearnedEvent* evt) {
      if (wsServer == nullptr || evt == nullptr || evt->data == nullptr || evt->payloadLen == 0U) {
        return;
      }
      uint8_t frame[uniuno::binary_protocol::V2_IR_LEARNED_HEADER_SIZE + ACHAEMENID_BUS_MAX_FRAME_BYTES];
      const size_t frameLen =
          uniuno::wire_v2::encodeIrLearned(frame, sizeof(frame), evt->busId, evt->encoding, evt->data, evt->payloadLen);
      if (frameLen > 0U) {
        wsServer->broadcastBinary(frame, frameLen);
      }
    });
    eventBus.on<uniuno::BusConfigChangedEvent>([](const uniuno::BusConfigChangedEvent*) {
      if (s_busSaveTask.isValid()) {
        s_busSaveTask.scheduleAfter(250UL);
      }
    });
  }
}
