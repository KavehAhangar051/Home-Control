/**
 * @file AsyncMqttClient.hpp
 * @brief High-performance, zero-heap, dual-core-safe asynchronous MQTT 3.1.1 client for ESP32.
 * @author uniuno
 *
 * ARCHITECTURE HIGHLIGHTS (5-Pillar Optimization):
 *   1. Xtensa LX6/LX7 Hardware Primitives: 1-cycle `minu`, `extui`, `l16ui` scanner, single-word
 *      wire ACK encoder, and branchless Packet ID generator (`AsyncMqttAsm.h`).
 *   2. Zero-Virtual Devirtualized RX Parser + Whole-Packet Fast Path: Eliminates per-packet vtable
 *      dispatch, placement-new construction/destruction, and internal `FastFunction` closures.
 *   3. Zero-Heap & Zero-Copy Memory Layout: Inline 128B default topic buffer, pre-encoded 32-bit
 *      wire-word ACK queue (`SmallVector<uint32_t, 8>`), in-place TX coalescing, and O(N) `loopnez` shift.
 *   4. Pipeline & IRAM Locality: File-local S3 IRAM placement on hot paths, unrolled 1-2 byte
 *      variable-integer codec, precomputed keep-alive thresholds, and coalesced end-of-RX ACK flush.
 *   5. Dual-Core Concurrency & Protocol Hardening: `std::atomic` cross-core state, safe mutex
 *      lifecycle, session-generation callback guard, strict 4-byte remaining-length bounds, and
 *      wraparound-safe keep-alive/ping tracking.
 */

#pragma once

#include <atomic>
#include <Optimization/SmallVector.h>
#include <Optimization/FastFunction.h>
#include <Optimization/CompilerTraits.h>

#include "Arduino.h"

#ifdef ESP32
#include <AsyncTCP.h>
#include <freertos/semphr.h>
#elif defined(ESP8266)
#include <ESPAsyncTCP.h>
#elif defined(USE_RP2040)
#include <AsyncTCP_RP2040W.h>
#elif defined(LIBRETINY)
#include <AsyncTCP.h>
#include <semphr.h>
#else
#error Platform not supported
#endif

#if ASYNC_TCP_SSL_ENABLED
#include <tcp_axtls.h>
#include <array>
#include <vector>
#define SHA1_SIZE 20
#endif

#include "AsyncMqttClient/Flags.hpp"
#include "AsyncMqttClient/ParsingInformation.hpp"
#include "AsyncMqttClient/MessageProperties.hpp"
#include "AsyncMqttClient/Helpers.hpp"
#include "AsyncMqttClient/Callbacks.hpp"
#include "AsyncMqttClient/DisconnectReasons.hpp"
#include "AsyncMqttClient/Storage.hpp"

#include "AsyncMqttClient/Packets/Packet.hpp"
#include "AsyncMqttClient/Packets/ConnAckPacket.hpp"
#include "AsyncMqttClient/Packets/PingRespPacket.hpp"
#include "AsyncMqttClient/Packets/SubAckPacket.hpp"
#include "AsyncMqttClient/Packets/UnsubAckPacket.hpp"
#include "AsyncMqttClient/Packets/PublishPacket.hpp"
#include "AsyncMqttClient/Packets/PubRelPacket.hpp"
#include "AsyncMqttClient/Packets/PubAckPacket.hpp"
#include "AsyncMqttClient/Packets/PubRecPacket.hpp"
#include "AsyncMqttClient/Packets/PubCompPacket.hpp"

#if defined(ESP32) || defined(LIBRETINY)
#define SEMAPHORE_TAKE(X)                                                                                              \
  if (UNLIKELY(_xSemaphore == nullptr || xSemaphoreTake(_xSemaphore, pdMS_TO_TICKS(1000)) != pdTRUE)) {                \
    return X;                                                                                                          \
  }
#define SEMAPHORE_GIVE()                                                                                               \
  if (LIKELY(_xSemaphore != nullptr)) {                                                                                \
    xSemaphoreGive(_xSemaphore);                                                                                       \
  }
#elif defined(ESP8266) || defined(USE_RP2040)
#define SEMAPHORE_TAKE(X) void()
#define SEMAPHORE_GIVE() void()
#endif

/**
 * @class AsyncMqttClient
 * @brief Fully asynchronous non-blocking MQTT 3.1.1 client.
 */
class AsyncMqttClient {
public:
  AsyncMqttClient();
  ~AsyncMqttClient();

  // Configuration Builders
  AsyncMqttClient& setKeepAlive(uint16_t keepAlive);
  AsyncMqttClient& setClientId(const char* clientId);
  AsyncMqttClient& setCleanSession(bool cleanSession);
  AsyncMqttClient& setMaxTopicLength(uint16_t maxTopicLength);
  AsyncMqttClient& setCredentials(const char* username, const char* password = nullptr);
  AsyncMqttClient& setWill(const char* topic, uint8_t qos, bool retain, const char* payload = nullptr,
                           size_t length = 0);
  AsyncMqttClient& setServer(IPAddress ip, uint16_t port);
  AsyncMqttClient& setServer(const char* host, uint16_t port);
#if ASYNC_TCP_SSL_ENABLED
  AsyncMqttClient& setSecure(bool secure);
  AsyncMqttClient& addServerFingerprint(const uint8_t* fingerprint);
#endif

  // User Callback Registrations (FastFunction SBO)
  AsyncMqttClient& onConnect(AsyncMqttClientInternals::OnConnectUserCallback callback);
  AsyncMqttClient& onDisconnect(AsyncMqttClientInternals::OnDisconnectUserCallback callback);
  AsyncMqttClient& onSubscribe(AsyncMqttClientInternals::OnSubscribeUserCallback callback);
  AsyncMqttClient& onUnsubscribe(AsyncMqttClientInternals::OnUnsubscribeUserCallback callback);
  AsyncMqttClient& onMessage(AsyncMqttClientInternals::OnMessageUserCallback callback);
  AsyncMqttClient& onPublish(AsyncMqttClientInternals::OnPublishUserCallback callback);

  // Connection Management
  bool connected() const;
  void connect();
  void disconnect(bool force = false);

  // MQTT Protocol Actions
  uint16_t subscribe(const char* topic, uint8_t qos);
  uint16_t unsubscribe(const char* topic);
  uint16_t publish(const char* topic, uint8_t qos, bool retain, const char* payload = nullptr, size_t length = 0,
                   bool dup = false, uint16_t message_id = 0);

  const char* getClientId();

private:
  // Compact 20-byte POD streaming RX parser state (replaces 164B vtable/FastFunction placement storage)
  struct RxParserState {
    uint32_t payloadLength;
    uint32_t payloadBytesRead;
    uint32_t bytePosition;
    uint16_t topicLength;
    uint16_t packetId;
    uint8_t headerMsb;
    uint8_t qos;
    bool dup;
    bool retain;
    bool ignore;
  };

  static constexpr uint16_t kInlineTopicCap = 128U;

  AsyncClient _client;

  // Cross-core synchronized hot state (Core 0 async_tcp <-> Core 1 loop)
  std::atomic<bool> _connected;
  std::atomic<bool> _disconnectOnPoll;
  std::atomic<bool> _pingInFlight;
  bool _connectPacketNotEnoughSpace;
  bool _tlsBadFingerprint;

  std::atomic<uint32_t> _lastClientActivity;
  std::atomic<uint32_t> _lastServerActivity;
  uint32_t _lastPingRequestTime;
  uint32_t _keepAliveMs70;
  uint32_t _keepAliveMs200;
  uint32_t _sessionGen;

  char _generatedClientId[18 + 1];
  IPAddress _ip;
  const char* _host;
  const char* _clientId;
  const char* _username;
  const char* _password;
  const char* _willTopic;
  const char* _willPayload;
  uint16_t _willPayloadLength;
  uint16_t _port;
  uint16_t _keepAlive;
  uint16_t _nextPacketId;
  uint8_t _willQos;
  bool _willRetain;
  bool _useIp;
  bool _cleanSession;
#if ASYNC_TCP_SSL_ENABLED
  bool _secure;
  std::vector<std::array<uint8_t, SHA1_SIZE>> _secureServerFingerprints;
#endif

  // Zero-Heap Callback Vectors (configured via ACHAEMENID_MQTT_USER_CB_INLINE_CAP)
  uniuno::SmallVector<AsyncMqttClientInternals::OnConnectUserCallback, ACHAEMENID_MQTT_USER_CB_INLINE_CAP>
      _onConnectUserCallbacks;
  uniuno::SmallVector<AsyncMqttClientInternals::OnDisconnectUserCallback, ACHAEMENID_MQTT_USER_CB_INLINE_CAP>
      _onDisconnectUserCallbacks;
  uniuno::SmallVector<AsyncMqttClientInternals::OnSubscribeUserCallback, ACHAEMENID_MQTT_USER_CB_INLINE_CAP>
      _onSubscribeUserCallbacks;
  uniuno::SmallVector<AsyncMqttClientInternals::OnUnsubscribeUserCallback, ACHAEMENID_MQTT_USER_CB_INLINE_CAP>
      _onUnsubscribeUserCallbacks;
  uniuno::SmallVector<AsyncMqttClientInternals::OnMessageUserCallback, ACHAEMENID_MQTT_USER_CB_INLINE_CAP>
      _onMessageUserCallbacks;
  uniuno::SmallVector<AsyncMqttClientInternals::OnPublishUserCallback, ACHAEMENID_MQTT_USER_CB_INLINE_CAP>
      _onPublishUserCallbacks;

  // Devirtualized RX parser state + Zero-Heap default 128B inline topic buffer
  AsyncMqttClientInternals::ParsingInformation _parsingInformation;
  RxParserState _rx;
  char* _heapTopicBuffer;
  uint8_t _remainingLengthBufferPosition;
  char _remainingLengthBuffer[4];
  alignas(4) char _inlineTopicBuffer[kInlineTopicCap + 1U];

  // Hardware-scanned QoS 2 tracking & pre-encoded 32-bit wire-word ACK queue (zero-copy TX)
  uniuno::SmallVector<uint16_t, 4> _pendingPubRels;
  uniuno::SmallVector<uint32_t, 8> _toSendAcks;

#if defined(ESP32) || defined(LIBRETINY)
  SemaphoreHandle_t _xSemaphore = nullptr;
#endif

  void _clear();
  void _resetRxParser();
  void _handleProtocolError();
  void _parseVariableHeader(uint8_t* data, size_t len, size_t& pos);
  void _parsePayload(uint8_t* data, size_t len, size_t& pos);
  void _preparePublishPayload(uint32_t payloadLength);
  void _queueAck(uint8_t packetType, uint8_t headerFlag, uint16_t packetId);

  // TCP Socket Callbacks
  void _onConnect(AsyncClient* client);
  void _onDisconnect(AsyncClient* client);
  static void _onError(AsyncClient* client, int8_t error);
  void _onTimeout(AsyncClient* client, uint32_t time);
  static void _onAck(AsyncClient* client, size_t len, uint32_t time);
  void _onData(AsyncClient* client, uint8_t* data, size_t len);
  void _onPoll(AsyncClient* client);

  // MQTT Internal Packet Handlers
  void _onPingResp();
  void _onConnAck(bool sessionPresent, uint8_t connectReturnCode);
  void _onSubAck(uint16_t packetId, char status);
  void _onUnsubAck(uint16_t packetId);
  void _onMessage(char* topic, char* payload, uint8_t qos, bool dup, bool retain, size_t len, size_t index,
                  size_t total, uint16_t packetId);
  void _onPublish(uint16_t packetId, uint8_t qos);
  void _onPubRel(uint16_t packetId);
  void _onPubAck(uint16_t packetId);
  void _onPubRec(uint16_t packetId);
  void _onPubComp(uint16_t packetId);

  bool _sendPing();
  void _sendAcks();
  bool _sendDisconnect();

  uint16_t _getNextPacketId();
};
