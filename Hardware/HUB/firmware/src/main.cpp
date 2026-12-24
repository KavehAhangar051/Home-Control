/**
 * @file main.cpp
 * @brief Achaemenid IoT Node — Unified Reactive Event-Driven Architecture
 *
 * معماری loop() اصلی (Executor v2 — 100% IRAM Priority Reactor):
 *  1. IRAM_ATTR loop()     — فقط یک فراخوانی `executor.runSlice()` (مسیر بیکار ۶ دستوری در IRAM، بدون Flash bounce)
 *  2. Zero Idle Polling    — BLE، MQTT، WebSocket و GPIO تماماً Event-Driven / Hardware-ISR هستند
 *  3. Exact-Deadline Gate  — Timer، ADC1 (15µs)، BootManager و Watchdog با زمان‌بندی میکروثانیه‌ای
 *  4. Dual Idle Policy     — قابل انتخاب در ProjectConfig.h (Mode A: حداکثر سرعت / Mode B: Spin-Then-Park)
 */

#include <Arduino.h>
#include <ProjectConfig.h>
#include <Optimization/PsramAlloc.h>
#if defined(ESP32) && ACHAEMENID_ENABLE_BLE
#include <AchaemenidBLE.h>
#endif
#if defined(ESP32) && ACHAEMENID_ENABLE_ESP_NOW
#include <AchaemenidEspNow.h>
#endif
#include <core/Globals.h>
#include <setup/SystemSetup.h>
#include <BootManager.h>
#include <RuleEngine.h>
#include <Utilities/logging.h>
#include <Utilities/modern_format.h>
#include <AppEvents.h>
#include "events/EventHandlers.h"
#include <setup/NetworkStorage.h>
#include <core/WebSocketServer.h>
#include <core/WebSocketClient.h>
#include <NvsSegmentStorage.h>
#include <NvsAuxNodeStorage.h>
#include <NvsHwModuleStorage.h>
#include "core/LoopOptimizer.h"
#include <cstdio>

// ============================================================================
// Stack size override
// ============================================================================
// Override weak Arduino-ESP32 loopTask stack size (configured via ProjectConfig.h)
size_t getArduinoLoopTaskStackSize(void) {
  return ACHAEMENID_LOOP_TASK_STACK_SIZE;
}

// ============================================================================
// روش ۳: Pre-cached Callback definitions (فقط یکبار در setup)
// ============================================================================

/**
 * @brief Digital input callback — در DRAM ذخیره، در loop() مستقیم فراخوانی می‌شه
 * بدون هیچ StaticFunction::bind() در هر iteration
 */
static void onInputChanged_cached(int pin, bool state, unsigned long dur, const RuleConfig& r) {
  PinStateChangedEvent changed{pin, state, false, PinStateChangeOrigin::PhysicalInput};
  eventBus.dispatch(changed);
  if (ruleEngine) ruleEngine->handleInput(pin, state, dur, r);
}

/**
 * @brief Analog input callback — مستقیم از LUT، بدون bind overhead
 */
static void onAnalogChanged_cached(const AnalogInputChange& ch, const RuleConfig& r) {
  if (ch.valueChanged || ch.thresholdChanged) {
    PinStateChangedEvent changed{
        ch.pin,       ch.thresholdState, false, PinStateChangeOrigin::PhysicalInput, static_cast<int16_t>(ch.value),
        ch.resolution};
    if (ch.thresholdChanged) {
      eventBus.dispatch(changed);
    } else {
      // Pure analog value changes coalesce per-pin in the lock-free async ring to prevent
      // rapid ADC bursts from saturating WebSocket/MQTT buffers.
      eventBus.postCoalesced(changed, static_cast<uint32_t>(ch.pin) + 1U, uniuno::EventPriority::Low);
    }
  }
  if ((ch.rangeMaskChanged || (ch.valueChanged && r.hasProportionalActions())) && ruleEngine) {
    ruleEngine->handleAnalogInput(ch, r);
  }
  if (ch.thresholdChanged) {
    if (ruleEngine) ruleEngine->handleInput(ch.pin, ch.thresholdState, ch.durationSec, r);
  }
}

static void startLocalWebSocketServer() {
  if (wsServer) wsServer->begin(81);
}

// ============================================================================
// SETUP
// ============================================================================

void setup() {
  Serial.setTxBufferSize(1024);
  Serial.begin(ACHAEMENID_SERIAL_BAUD);
  delay(ACHAEMENID_BOOT_DELAY_MS);

  Serial.println("\n==========================================");
  Serial.println("  Achaemenid IoT Node - Modular Async     ");
  Serial.println("==========================================");

  setupErrorHandler();
  setupWatchdog(ACHAEMENID_WDT_TIMEOUT_SEC);
  pinManager.setHwModuleManager(&hwModuleManager);
  setupEventBus();
  setupNetworkAndTime();
  setupTimer();
  setupMqtt();
  setupWebSocket();
#if defined(ESP32) && ACHAEMENID_ENABLE_BLE
  setupBle();
#endif
#if defined(ESP32) && ACHAEMENID_ENABLE_ESP_NOW
  setupEspNow();
#endif
  setupRuleEngine();
  setupBusEngine();

  // Load Network Configuration from NVS
  String savedSSID[ACHAEMENID_MAX_SAVED_WIFI_NETWORKS];
  String savedPass[ACHAEMENID_MAX_SAVED_WIFI_NETWORKS];
  int savedCount = 0;
  MqttConfig savedMqtt;
  loadNetworkConfig(savedSSID, savedPass, savedCount, savedMqtt);

  if (savedCount > 0) {
    INFOF(FMT_COMPILE("[System] Found {:d} saved WiFi networks in NVS"), savedCount);
    for (int i = 0; i < savedCount; i++) {
      ::network->add_access_point(savedSSID[i].c_str(), savedPass[i].c_str());
    }
  }

  if (savedMqtt.valid) {
    mqttClient.begin(savedMqtt.host, savedMqtt.port, savedMqtt.baseTopic, savedMqtt.qos, savedMqtt.user,
                     savedMqtt.password);
    char cmdTopic[96];
    uniuno::fmt_util::format_bounded(cmdTopic, sizeof(cmdTopic), FMT_STRING("{}{}"), savedMqtt.baseTopic,
                                     ACHAEMENID_FALLBACK_MQTT_COMMAND_SUFFIX);
    mqttClient.subscribe(cmdTopic);
    INFOF(FMT_COMPILE("[System] Restored MQTT settings from NVS (Host: {})"), savedMqtt.host);
  } else {
    mqttClient.begin(ACHAEMENID_FALLBACK_MQTT_HOST, ACHAEMENID_FALLBACK_MQTT_PORT, ACHAEMENID_FALLBACK_MQTT_TOPIC,
                     ACHAEMENID_FALLBACK_MQTT_QOS, ACHAEMENID_FALLBACK_MQTT_USER, ACHAEMENID_FALLBACK_MQTT_PASS);
    mqttClient.subscribe(ACHAEMENID_FALLBACK_MQTT_TOPIC ACHAEMENID_FALLBACK_MQTT_COMMAND_SUFFIX);
    WARNING("[System] No MQTT settings in NVS. Configured fallback broker independently of Cloudflare.");
  }

  INFO("[System] Setup completed. Starting Async Boot Sequence...");

#if ACHAEMENID_TARGET_ESP32S3
  static uniuno::NvsSegmentStorage* segmentStorageInstance = uniuno::psramNew<uniuno::NvsSegmentStorage>();
  static uniuno::NvsAuxNodeStorage* auxNodeStorageInstance = uniuno::psramNew<uniuno::NvsAuxNodeStorage>();
  static uniuno::NvsHwModuleStorage* hwModuleStorageInstance = uniuno::psramNew<uniuno::NvsHwModuleStorage>();
  static BootManager* bootManagerInstance = uniuno::psramNew<BootManager>();
  segmentStorage = segmentStorageInstance;
  auxNodeStorage = auxNodeStorageInstance;
  hwModuleStorage = hwModuleStorageInstance;
  bootManager = bootManagerInstance;
#else
  static uniuno::NvsSegmentStorage segmentStorageInstance;
  static uniuno::NvsAuxNodeStorage auxNodeStorageInstance;
  static uniuno::NvsHwModuleStorage hwModuleStorageInstance;
  static BootManager bootManagerInstance;
  segmentStorage = &segmentStorageInstance;
  auxNodeStorage = &auxNodeStorageInstance;
  hwModuleStorage = &hwModuleStorageInstance;
  bootManager = &bootManagerInstance;
#endif

  // -------------------------------------------------------------------------
  // Pre-cache کردن callbacks و اتصال PinManager (Hardware GPIO ISR + Exact ADC)
  // پیش از بارگذاری NVS توسط BootManager تا وقفه‌های سخت‌افزاری بلافاصله فعال شوند
  // -------------------------------------------------------------------------
  uniuno::s_cachedInputCb = uniuno::makeStaticFunction(&onInputChanged_cached);
  uniuno::s_cachedAnalogCb = uniuno::makeStaticFunction(&onAnalogChanged_cached);
  pinManager.attachExecutor(&executor, uniuno::s_cachedInputCb, uniuno::s_cachedAnalogCb);

  BootContext bootCtx = {::network,      &pinManager,   &executor,         &eventBus,       appTimer,
                         segmentStorage, &configLoaded, &rawConfigPayload, &auxNodeManager, auxNodeStorage};
  bootCtx.startLocalWebSocketServer = &startLocalWebSocketServer;
  bootCtx.hwModuleManager = &hwModuleManager;
  bootCtx.hwModuleStorage = hwModuleStorage;
  bootManager->startBootSequenceAsync(bootCtx);

#if defined(ESP32) && ACHAEMENID_TARGET_ESP32S3
  INFOF(FMT_COMPILE("[Memory] Post-setup: Internal SRAM free={:d}/{:d} B | PSRAM free={:d}/{:d} B"),
        static_cast<unsigned long>(ESP.getFreeHeap()), static_cast<unsigned long>(ESP.getHeapSize()),
        static_cast<unsigned long>(ESP.getFreePsram()), static_cast<unsigned long>(ESP.getPsramSize()));
#endif
  INFOF(FMT_COMPILE("[Loop] Executor v2 IRAM Priority Reactor active (idlePolicy={:d}, slice={:d}us)."),
        static_cast<int>(ACHAEMENID_EXECUTOR_IDLE_POLICY), static_cast<unsigned long>(ACHAEMENID_EXECUTOR_SLICE_US));
}

// ============================================================================
// LOOP — Single-Call 100% IRAM Priority Reactor Slice (~6 instructions idle)
// ============================================================================

LOOP_IRAM_ATTR void loop() {
  executor.runSlice();
}
