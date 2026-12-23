/**
 * @file ProjectConfig.h
 * @brief Single Source of Truth for Achaemenid IoT Node compile-time flags and tokens.
 *
 * Edit any repeated or project-wide setting in this single header instead of hunting across
 * multiple source files. Every token is a zero-overhead compile-time macro (0 extra RAM, Flash,
 * or CPU cycles) guarded by #ifndef, so you can also override any value via `-D ACHAEMENID_...=...`
 * in `platformio.ini` build_flags.
 */

#ifndef ACHAEMENID_PROJECT_CONFIG_H
#define ACHAEMENID_PROJECT_CONFIG_H

#ifdef ESP32
#include <sdkconfig.h>
#endif

#if defined(CONFIG_IDF_TARGET_ESP32S3)
#define ACHAEMENID_TARGET_ESP32S3 1
#else
#define ACHAEMENID_TARGET_ESP32S3 0
#endif

/// Architecture L1 D-Cache line size (64 bytes on ESP32-S3 LX7, 32 bytes on ESP32 Classic LX6)
#ifndef ACHAEMENID_CACHE_LINE_BYTES
#if ACHAEMENID_TARGET_ESP32S3
#define ACHAEMENID_CACHE_LINE_BYTES 64
#else
#define ACHAEMENID_CACHE_LINE_BYTES 32
#endif
#endif

// ============================================================================
// 1. FEATURE FLAGS (0 overhead when disabled)
// ============================================================================

/// Compile and link ESP_NOW runtime (keep 0 when unused to save Flash & DRAM)
#ifndef ACHAEMENID_ENABLE_ESP_NOW
#define ACHAEMENID_ENABLE_ESP_NOW 1
#endif

/// Enable BLE GATT transport alongside the existing Wi-Fi/WebSocket transport.
/// Keep 0 on constrained ESP32 targets to save IRAM/DRAM/Flash; set 1 (or -D ACHAEMENID_ENABLE_BLE=1) to re-enable.
#ifndef ACHAEMENID_ENABLE_BLE
#define ACHAEMENID_ENABLE_BLE 1
#endif

/// Lock-free BLE callback -> main-loop command queue (power of two, bytes).
#ifndef ACHAEMENID_BLE_RX_RING_BYTES
#define ACHAEMENID_BLE_RX_RING_BYTES 2048
#endif

/// Maximum single GATT Write payload (247-byte ATT MTU minus 3-byte ATT header).
#ifndef ACHAEMENID_BLE_MAX_COMMAND_BYTES
#define ACHAEMENID_BLE_MAX_COMMAND_BYTES 244
#endif

/// BLE advertising interval in 0.625ms units (800..1600 = 500ms..1000ms).
#ifndef ACHAEMENID_BLE_ADV_MIN_INTERVAL
#define ACHAEMENID_BLE_ADV_MIN_INTERVAL 800
#endif
#ifndef ACHAEMENID_BLE_ADV_MAX_INTERVAL
#define ACHAEMENID_BLE_ADV_MAX_INTERVAL 1600
#endif

/// Connected BLE interval in 1.25ms units (12..24 = 15..30ms).
#ifndef ACHAEMENID_BLE_CONN_MIN_INTERVAL
#define ACHAEMENID_BLE_CONN_MIN_INTERVAL 12
#endif
#ifndef ACHAEMENID_BLE_CONN_MAX_INTERVAL
#define ACHAEMENID_BLE_CONN_MAX_INTERVAL 24
#endif

/// Use hardware-accelerated mbedtls_sha1 for WebSocket handshake on ESP32
#ifndef ACHAEMENID_ENABLE_HW_SHA1
#define ACHAEMENID_ENABLE_HW_SHA1 1
#endif

/// Optional Timer library extensions (enabled on ESP32-S3-N16R8; off on constrained ESP32 Classic)
#ifndef ACHAEMENID_ENABLE_TIMER_IMMEDIATE
#define ACHAEMENID_ENABLE_TIMER_IMMEDIATE ACHAEMENID_TARGET_ESP32S3
#endif

#ifndef ACHAEMENID_ENABLE_TIMER_INTERVAL_UNTIL
#define ACHAEMENID_ENABLE_TIMER_INTERVAL_UNTIL 0
#endif

#ifndef ACHAEMENID_ENABLE_TIMER_GROUPS
#define ACHAEMENID_ENABLE_TIMER_GROUPS 0
#endif

#ifndef ACHAEMENID_ENABLE_TIMER_PAUSE
#define ACHAEMENID_ENABLE_TIMER_PAUSE 0
#endif

// ============================================================================
// 2. LOGGING & DIAGNOSTICS TOKENS
// ============================================================================

/// Default log level: 0=TRACE, 100=DEBUG, 200=INFO, 300=WARNING, 400=ERROR, 999=OFF
#ifndef ACHAEMENID_LOG_LEVEL
#define ACHAEMENID_LOG_LEVEL 200
#endif

/// Include __FILE__:__LINE__ in logs (set to 0 to strip file path strings from Flash)
#ifndef ACHAEMENID_LOG_INCLUDE_FILE_LINE
#define ACHAEMENID_LOG_INCLUDE_FILE_LINE 1
#endif

/// Emit INFOF logs inside hot-path binary command parsers (0 keeps command latency minimal)
#ifndef ACHAEMENID_LOG_HOT_COMMANDS
#define ACHAEMENID_LOG_HOT_COMMANDS 0
#endif

/// Temporary stack buffer size for formatting a single log line (only allocated during log calls)
#ifndef ACHAEMENID_LOG_LINE_BUF_SIZE
#define ACHAEMENID_LOG_LINE_BUF_SIZE 256
#endif

/// Serial baud rate and initial boot stabilization delay
#ifndef ACHAEMENID_SERIAL_BAUD
#define ACHAEMENID_SERIAL_BAUD 115200
#endif

#ifndef ACHAEMENID_BOOT_DELAY_MS
#define ACHAEMENID_BOOT_DELAY_MS 1000
#endif

/// Throttle window (ms) for repetitive HTTP / MQTT error log messages
#ifndef ACHAEMENID_ERROR_THROTTLE_MS
#define ACHAEMENID_ERROR_THROTTLE_MS 5000
#endif

// ============================================================================
// 3. NETWORK, CLOUD WEBSOCKET, MQTT & CAPTIVE PORTAL TOKENS
// ============================================================================

/// Default cloud WebSocket (WSS) endpoint URL
#ifndef ACHAEMENID_DEFAULT_WS_URL
#define ACHAEMENID_DEFAULT_WS_URL "wss://db.home-control.enddev.ir/ws"
#endif

/// Fallback MQTT settings (used only when NVS has no stored broker configuration)
#ifndef ACHAEMENID_FALLBACK_MQTT_HOST
#define ACHAEMENID_FALLBACK_MQTT_HOST "broker.mqtty.com"
#endif

#ifndef ACHAEMENID_FALLBACK_MQTT_PORT
#define ACHAEMENID_FALLBACK_MQTT_PORT 8883
#endif

#ifndef ACHAEMENID_FALLBACK_MQTT_TOPIC
#define ACHAEMENID_FALLBACK_MQTT_TOPIC "KamyarIoT/Achaemenid"
#endif

#ifndef ACHAEMENID_FALLBACK_MQTT_COMMAND_SUFFIX
#define ACHAEMENID_FALLBACK_MQTT_COMMAND_SUFFIX "/Command"
#endif

#ifndef ACHAEMENID_FALLBACK_MQTT_QOS
#define ACHAEMENID_FALLBACK_MQTT_QOS 1
#endif

// Never commit broker credentials. Supply these locally in an untracked
// ProjectConfig.local.h (or via private build flags) after including this file.
// Rotate any credential that has appeared in source control or chat history.
#ifndef ACHAEMENID_FALLBACK_MQTT_USER
#define ACHAEMENID_FALLBACK_MQTT_USER "Kamyar"
#endif

#ifndef ACHAEMENID_FALLBACK_MQTT_PASS
#define ACHAEMENID_FALLBACK_MQTT_PASS "Kamyar@8778@KKS"
#endif

/// Captive Portal and mDNS defaults
#ifndef ACHAEMENID_MDNS_HOSTNAME
#define ACHAEMENID_MDNS_HOSTNAME "achaemenid"
#endif

#ifndef ACHAEMENID_AP_IP
#define ACHAEMENID_AP_IP "192.168.4.1"
#endif

#ifndef ACHAEMENID_DNS_PORT
#define ACHAEMENID_DNS_PORT 53
#endif

#ifndef ACHAEMENID_DNS_TTL_SECONDS
#define ACHAEMENID_DNS_TTL_SECONDS 60
#endif

#ifndef ACHAEMENID_PROVISIONING_IDLE_RETRY_MS
#define ACHAEMENID_PROVISIONING_IDLE_RETRY_MS 180000UL
#endif

/// Maximum number of saved Wi-Fi networks stored in NVS
#ifndef ACHAEMENID_MAX_SAVED_WIFI_NETWORKS
#define ACHAEMENID_MAX_SAVED_WIFI_NETWORKS 5
#endif

// ============================================================================
// 4. WATCHDOG, OTA, TIMER & HOT-PATH LOOP TIMING TOKENS
// ============================================================================

/// Task Watchdog timeout (seconds) and OTA rollback confirmation delay (ms)
#ifndef ACHAEMENID_WDT_TIMEOUT_SEC
#define ACHAEMENID_WDT_TIMEOUT_SEC 15
#endif

#ifndef ACHAEMENID_OTA_CONFIRM_DELAY_MS
#define ACHAEMENID_OTA_CONFIRM_DELAY_MS 30000UL
#endif

/// Hardware timer resolution (microseconds)
#ifndef ACHAEMENID_HW_TIMER_RESOLUTION_US
#define ACHAEMENID_HW_TIMER_RESOLUTION_US 1000
#endif

/// Hot-path CCOUNT intervals in loop() for WebSocket polling and Watchdog feeding (ms)
#ifndef ACHAEMENID_WS_POLL_INTERVAL_MS
#define ACHAEMENID_WS_POLL_INTERVAL_MS 1
#endif

#ifndef ACHAEMENID_WDT_FEED_INTERVAL_MS
#define ACHAEMENID_WDT_FEED_INTERVAL_MS 500
#endif

/// Digital input switch mechanical debounce threshold (ms)
#ifndef ACHAEMENID_DEBOUNCE_THRESHOLD_MS
#define ACHAEMENID_DEBOUNCE_THRESHOLD_MS 35UL
#endif

// ============================================================================
// 5. RTOS TASK STACK SIZES
// ============================================================================

#ifndef ACHAEMENID_LOOP_TASK_STACK_SIZE
#if ACHAEMENID_TARGET_ESP32S3
#define ACHAEMENID_LOOP_TASK_STACK_SIZE 16384
#else
#define ACHAEMENID_LOOP_TASK_STACK_SIZE 8192
#endif
#endif

#ifndef ACHAEMENID_ASYNC_TCP_STACK_SIZE
#if ACHAEMENID_TARGET_ESP32S3
#define ACHAEMENID_ASYNC_TCP_STACK_SIZE (8192 * 2)
#else
#define ACHAEMENID_ASYNC_TCP_STACK_SIZE 8192
#endif
#endif

// ============================================================================
// 6. MEMORY, CAPACITY & SBO BUDGET TOKENS
// ============================================================================

/// FastFunction inline SBO buffer (48B inline = exact 64B power-of-2 object on ESP32-S3-N16R8, fits 12 pointers
/// with zero heap allocation; 16B = 32B object on ESP32 Classic)
#ifndef ACHAEMENID_CALLBACK_SBO_BYTES
#if ACHAEMENID_TARGET_ESP32S3
#define ACHAEMENID_CALLBACK_SBO_BYTES 48
#else
#define ACHAEMENID_CALLBACK_SBO_BYTES 16
#endif
#endif

/// Inline capacity for AsyncMqttClient user callback vectors
#ifndef ACHAEMENID_MQTT_USER_CB_INLINE_CAP
#if ACHAEMENID_TARGET_ESP32S3
#define ACHAEMENID_MQTT_USER_CB_INLINE_CAP 4
#else
#define ACHAEMENID_MQTT_USER_CB_INLINE_CAP 1
#endif
#endif

/// Maximum concurrent tasks in the async Executor (1-cycle Xtensa bitmask; up to 32)
#ifndef ACHAEMENID_EXECUTOR_MAX_TASKS
#if ACHAEMENID_TARGET_ESP32S3
#define ACHAEMENID_EXECUTOR_MAX_TASKS 32
#else
#define ACHAEMENID_EXECUTOR_MAX_TASKS 20
#endif
#endif

/// Dedicated compact Future<I,O,E> pool slots inside Executor (0 disables unused Future storage in firmware,
/// saving ~896 B internal SRAM with zero impact on executeRaw* / IRAM reactor velocity).
#ifndef ACHAEMENID_EXECUTOR_FUTURE_SLOTS
#if ACHAEMENID_TARGET_ESP32S3
#define ACHAEMENID_EXECUTOR_FUTURE_SLOTS 0
#else
#define ACHAEMENID_EXECUTOR_FUTURE_SLOTS 0
#endif
#endif

/// Executor Core 1 idle policy:
///  0 = Max-Velocity IRAM Reactor (default — ~25ns reaction, zero Arduino Flash loopTask bounce)
///  1 = Adaptive Spin-Then-Park (~25ns IRAM spin during bursts, then FreeRTOS notification park)
#ifndef ACHAEMENID_EXECUTOR_IDLE_POLICY
#define ACHAEMENID_EXECUTOR_IDLE_POLICY 0
#endif

/// Max continuous IRAM reactor slice before yielding back to Arduino loopTask (us)
#ifndef ACHAEMENID_EXECUTOR_SLICE_US
#define ACHAEMENID_EXECUTOR_SLICE_US 100000UL
#endif

/// High-speed IRAM spin window after last activity before parking Core 1 (IDLE_POLICY == 1 only, us)
#ifndef ACHAEMENID_EXECUTOR_SPIN_WINDOW_US
#define ACHAEMENID_EXECUTOR_SPIN_WINDOW_US 250UL
#endif

/// EventBus capacity (max distinct event types and max listeners per event)
#ifndef ACHAEMENID_EVENT_BUS_MAX_EVENTS
#if ACHAEMENID_TARGET_ESP32S3
#define ACHAEMENID_EVENT_BUS_MAX_EVENTS 28
#else
#define ACHAEMENID_EVENT_BUS_MAX_EVENTS 24
#endif
#endif

/// Max concurrent hardware lighting effect slots (static .bss, ~448B total, zero heap)
#ifndef ACHAEMENID_MAX_LIGHTING_EFFECT_SLOTS
#define ACHAEMENID_MAX_LIGHTING_EFFECT_SLOTS 16
#endif

#ifndef ACHAEMENID_EVENT_BUS_MAX_LISTENERS
#if ACHAEMENID_TARGET_ESP32S3
#define ACHAEMENID_EVENT_BUS_MAX_LISTENERS 4
#else
#define ACHAEMENID_EVENT_BUS_MAX_LISTENERS 4
#endif
#endif

/// Shared SBO closure pool slots for capturing lambdas (stateless fns/lambdas & raw delegates use 0 slots)
#ifndef ACHAEMENID_EVENT_BUS_CLOSURE_POOL_SLOTS
#if ACHAEMENID_TARGET_ESP32S3
#define ACHAEMENID_EVENT_BUS_CLOSURE_POOL_SLOTS 1
#else
#define ACHAEMENID_EVENT_BUS_CLOSURE_POOL_SLOTS 1
#endif
#endif

/// Lock-free MPSC async event ring capacity (MUST be a power of two)
#ifndef ACHAEMENID_EVENT_BUS_ASYNC_QUEUE_CAPACITY
#if ACHAEMENID_TARGET_ESP32S3
#define ACHAEMENID_EVENT_BUS_ASYNC_QUEUE_CAPACITY 32
#else
#define ACHAEMENID_EVENT_BUS_ASYNC_QUEUE_CAPACITY 16
#endif
#endif

/// Maximum inline payload size (bytes) for trivially-copyable async events (post / EventDelivery::Async)
#ifndef ACHAEMENID_EVENT_BUS_ASYNC_MAX_PAYLOAD
#if ACHAEMENID_TARGET_ESP32S3
#define ACHAEMENID_EVENT_BUS_ASYNC_MAX_PAYLOAD 24
#else
#define ACHAEMENID_EVENT_BUS_ASYNC_MAX_PAYLOAD 24
#endif
#endif

/// Max async events drained per Executor slice before yielding to keep Realtime latency bounded
#ifndef ACHAEMENID_EVENT_BUS_DRAIN_BUDGET
#if ACHAEMENID_TARGET_ESP32S3
#define ACHAEMENID_EVENT_BUS_DRAIN_BUDGET 8
#else
#define ACHAEMENID_EVENT_BUS_DRAIN_BUDGET 6
#endif
#endif

/// Max concurrent analog input slots in PinStateManager (ESP32-S3 has 10 Wi-Fi-safe ADC1 channels GPIO 1..10;
/// ESP32 Classic has 6..8)
#ifndef ACHAEMENID_MAX_ANALOG_SLOTS
#if ACHAEMENID_TARGET_ESP32S3
#define ACHAEMENID_MAX_ANALOG_SLOTS 10
#else
#define ACHAEMENID_MAX_ANALOG_SLOTS 8
#endif
#endif

/// Temporary JSON buffer size for full State Sync export
#ifndef ACHAEMENID_STATE_SYNC_BUF_SIZE
#if ACHAEMENID_TARGET_ESP32S3
#define ACHAEMENID_STATE_SYNC_BUF_SIZE 4096
#else
#define ACHAEMENID_STATE_SYNC_BUF_SIZE 3072
#endif
#endif

/// ErrorHandler internal fixed capacities
#ifndef ACHAEMENID_ERROR_HISTORY_SIZE
#if ACHAEMENID_TARGET_ESP32S3
#define ACHAEMENID_ERROR_HISTORY_SIZE 10
#else
#define ACHAEMENID_ERROR_HISTORY_SIZE 4
#endif
#endif

#ifndef ACHAEMENID_ERROR_CONTEXT_DEPTH
#if ACHAEMENID_TARGET_ESP32S3
#define ACHAEMENID_ERROR_CONTEXT_DEPTH 10
#else
#define ACHAEMENID_ERROR_CONTEXT_DEPTH 6
#endif
#endif

#ifndef ACHAEMENID_ERROR_MAP_CAPACITY
#if ACHAEMENID_TARGET_ESP32S3
#define ACHAEMENID_ERROR_MAP_CAPACITY 16
#else
#define ACHAEMENID_ERROR_MAP_CAPACITY 8
#endif
#endif

// ============================================================================
// 7. DUAL-CORE CONCURRENCY & OBJECT POOLING TOKENS
// ============================================================================

/// FreeRTOS core affinity for AsyncTCP (MQTT TCP I/O) and WebSocket TLS connect task.
/// Core 0 (PRO_CPU) hosts Wi-Fi + LwIP + MQTT/TLS I/O while Core 1 (APP_CPU) runs real-time loop().
#ifndef ACHAEMENID_ASYNC_TCP_CORE
#define ACHAEMENID_ASYNC_TCP_CORE 0
#endif

#ifndef ACHAEMENID_WS_CONNECT_CORE
#define ACHAEMENID_WS_CONNECT_CORE 0
#endif

/// Enable lock-free Core 0 -> Core 1 SPSC command queue in AchaemenidMQTT on ESP32
#ifndef ACHAEMENID_MQTT_DUAL_CORE_QUEUE
#ifdef ESP32
#define ACHAEMENID_MQTT_DUAL_CORE_QUEUE 1
#else
#define ACHAEMENID_MQTT_DUAL_CORE_QUEUE 0
#endif
#endif

/// Power-of-2 byte capacity for the lock-free Core 0 -> Core 1 MQTT command ring buffer
#ifndef ACHAEMENID_MQTT_RX_RING_BYTES
#if ACHAEMENID_TARGET_ESP32S3
#define ACHAEMENID_MQTT_RX_RING_BYTES 4096
#else
#define ACHAEMENID_MQTT_RX_RING_BYTES 2048
#endif
#endif

/// Pre-allocated StaticObjectPool slot count for SegmentUpdateRuleRequestEvent (~724 B/slot)
#ifndef ACHAEMENID_RULE_EVENT_POOL_SLOTS
#if ACHAEMENID_TARGET_ESP32S3
#define ACHAEMENID_RULE_EVENT_POOL_SLOTS 4
#else
#define ACHAEMENID_RULE_EVENT_POOL_SLOTS 1
#endif
#endif

#endif // ACHAEMENID_PROJECT_CONFIG_H
