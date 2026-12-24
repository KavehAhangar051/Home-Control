#include <cstdio>
#include <cstring>
#include <utility>
#include "AsyncMqttClient.hpp"
#include "AsyncMqttAsm.h"
#include <Utilities/modern_format.h>

// File-local IRAM placement for zero-log hot paths on ESP32-S3 (preserves constrained Classic IRAM).
#if defined(ESP32) && defined(IRAM_ATTR) && defined(ACHAEMENID_TARGET_ESP32S3) && ACHAEMENID_TARGET_ESP32S3
#define ASYNCMQTT_S3_IRAM IRAM_ATTR
#else
#define ASYNCMQTT_S3_IRAM
#endif

AsyncMqttClient::AsyncMqttClient()
    : _connected(false), _disconnectOnPoll(false), _pingInFlight(false), _connectPacketNotEnoughSpace(false),
      _tlsBadFingerprint(false), _lastClientActivity(0U), _lastServerActivity(0U), _lastPingRequestTime(0U),
      _keepAliveMs70(15U * 700U), _keepAliveMs200(15U * 2000U), _sessionGen(0U), _host(nullptr), _clientId(nullptr),
      _username(nullptr), _password(nullptr), _willTopic(nullptr), _willPayload(nullptr), _willPayloadLength(0U),
      _port(0U), _keepAlive(15U), _nextPacketId(1U), _willQos(0U), _willRetain(false), _useIp(false),
      _cleanSession(true)
#if ASYNC_TCP_SSL_ENABLED
      ,
      _secure(false)
#endif
      ,
      _parsingInformation{_inlineTopicBuffer, 0U, kInlineTopicCap, 0U, 0U, AsyncMqttClientInternals::BufferState::NONE},
      _rx{0U, 0U, 0U, 0U, 0U, 0U, 0U, false, false, false}, _heapTopicBuffer(nullptr),
      _remainingLengthBufferPosition(0U) {
  _inlineTopicBuffer[0] = '\0';

  _client.onConnect([](void* obj, AsyncClient* c) { (static_cast<AsyncMqttClient*>(obj))->_onConnect(c); }, this);
  _client.onDisconnect([](void* obj, AsyncClient* c) { (static_cast<AsyncMqttClient*>(obj))->_onDisconnect(c); }, this);
  _client.onError(
      [](void* obj, AsyncClient* c, int8_t error) { (static_cast<AsyncMqttClient*>(obj))->_onError(c, error); }, this);
  _client.onTimeout(
      [](void* obj, AsyncClient* c, uint32_t time) { (static_cast<AsyncMqttClient*>(obj))->_onTimeout(c, time); },
      this);
  _client.onAck([](void* obj, AsyncClient* c, size_t len,
                   uint32_t time) { (static_cast<AsyncMqttClient*>(obj))->_onAck(c, len, time); },
                this);
  _client.onData([](void* obj, AsyncClient* c, void* data,
                    size_t len) { (static_cast<AsyncMqttClient*>(obj))->_onData(c, static_cast<uint8_t*>(data), len); },
                 this);
  _client.onPoll([](void* obj, AsyncClient* c) { (static_cast<AsyncMqttClient*>(obj))->_onPoll(c); }, this);

#ifdef ESP32
  uniuno::fmt_util::format_bounded(_generatedClientId, sizeof(_generatedClientId), FMT_COMPILE("esp32-{:06x}"),
                                   static_cast<unsigned long long>(ESP.getEfuseMac()));
  _xSemaphore = xSemaphoreCreateMutex();
#elif defined(ESP8266)
  uniuno::fmt_util::format_bounded(_generatedClientId, sizeof(_generatedClientId), FMT_COMPILE("esp8266-{:06x}"),
                                   static_cast<unsigned int>(ESP.getChipId()));
#elif defined(LIBRETINY)
  uniuno::fmt_util::format_bounded(_generatedClientId, sizeof(_generatedClientId), FMT_COMPILE("{}-{:06x}"),
                                   lt_cpu_get_model_code(), static_cast<unsigned long long>(lt_cpu_get_mac_id()));
  _xSemaphore = xSemaphoreCreateMutex();
#endif
  _clientId = _generatedClientId;
}

AsyncMqttClient::~AsyncMqttClient() {
  // Detach TCP callbacks first so no async Core-0 callback fires against a partially destroyed object.
  _client.onConnect(nullptr, nullptr);
  _client.onDisconnect(nullptr, nullptr);
  _client.onError(nullptr, nullptr);
  _client.onTimeout(nullptr, nullptr);
  _client.onAck(nullptr, nullptr);
  _client.onData(nullptr, nullptr);
  _client.onPoll(nullptr, nullptr);

  _clear();
  delete[] _heapTopicBuffer;
  _heapTopicBuffer = nullptr;
#if defined(ESP32) || defined(LIBRETINY)
  if (_xSemaphore != nullptr) {
    vSemaphoreDelete(_xSemaphore);
    _xSemaphore = nullptr;
  }
#endif
}

AsyncMqttClient& AsyncMqttClient::setKeepAlive(uint16_t keepAlive) {
  _keepAlive = keepAlive;
  _keepAliveMs70 = static_cast<uint32_t>(keepAlive) * 700U;
  _keepAliveMs200 = static_cast<uint32_t>(keepAlive) * 2000U;
  return *this;
}

AsyncMqttClient& AsyncMqttClient::setClientId(const char* clientId) {
  _clientId = (clientId != nullptr) ? clientId : _generatedClientId;
  return *this;
}

AsyncMqttClient& AsyncMqttClient::setCleanSession(bool cleanSession) {
  _cleanSession = cleanSession;
  return *this;
}

AsyncMqttClient& AsyncMqttClient::setMaxTopicLength(uint16_t maxTopicLength) {
  _parsingInformation.maxTopicLength = maxTopicLength;
  if (maxTopicLength <= kInlineTopicCap) {
    delete[] _heapTopicBuffer;
    _heapTopicBuffer = nullptr;
    _parsingInformation.topicBuffer = _inlineTopicBuffer;
  } else {
    char* newBuf = new char[static_cast<size_t>(maxTopicLength) + 1U];
    delete[] _heapTopicBuffer;
    _heapTopicBuffer = newBuf;
    _parsingInformation.topicBuffer = _heapTopicBuffer;
  }
  _parsingInformation.topicBuffer[0] = '\0';
  return *this;
}

AsyncMqttClient& AsyncMqttClient::setCredentials(const char* username, const char* password) {
  _username = username;
  _password = password;
  return *this;
}

AsyncMqttClient& AsyncMqttClient::setWill(const char* topic, uint8_t qos, bool retain, const char* payload,
                                          size_t length) {
  _willTopic = topic;
  _willQos = qos;
  _willRetain = retain;
  _willPayload = payload;
  _willPayloadLength = static_cast<uint16_t>(length);
  return *this;
}

AsyncMqttClient& AsyncMqttClient::setServer(IPAddress ip, uint16_t port) {
  _useIp = true;
  _ip = ip;
  _port = port;
  return *this;
}

AsyncMqttClient& AsyncMqttClient::setServer(const char* host, uint16_t port) {
  _useIp = false;
  _host = host;
  _port = port;
  return *this;
}

#if ASYNC_TCP_SSL_ENABLED
AsyncMqttClient& AsyncMqttClient::setSecure(bool secure) {
  _secure = secure;
  return *this;
}

AsyncMqttClient& AsyncMqttClient::addServerFingerprint(const uint8_t* fingerprint) {
  std::array<uint8_t, SHA1_SIZE> newFingerprint;
  std::memcpy(newFingerprint.data(), fingerprint, SHA1_SIZE);
  _secureServerFingerprints.push_back(newFingerprint);
  return *this;
}
#endif

AsyncMqttClient& AsyncMqttClient::onConnect(AsyncMqttClientInternals::OnConnectUserCallback callback) {
  _onConnectUserCallbacks.push_back(std::move(callback));
  return *this;
}

AsyncMqttClient& AsyncMqttClient::onDisconnect(AsyncMqttClientInternals::OnDisconnectUserCallback callback) {
  _onDisconnectUserCallbacks.push_back(std::move(callback));
  return *this;
}

AsyncMqttClient& AsyncMqttClient::onSubscribe(AsyncMqttClientInternals::OnSubscribeUserCallback callback) {
  _onSubscribeUserCallbacks.push_back(std::move(callback));
  return *this;
}

AsyncMqttClient& AsyncMqttClient::onUnsubscribe(AsyncMqttClientInternals::OnUnsubscribeUserCallback callback) {
  _onUnsubscribeUserCallbacks.push_back(std::move(callback));
  return *this;
}

AsyncMqttClient& AsyncMqttClient::onMessage(AsyncMqttClientInternals::OnMessageUserCallback callback) {
  _onMessageUserCallbacks.push_back(std::move(callback));
  return *this;
}

AsyncMqttClient& AsyncMqttClient::onPublish(AsyncMqttClientInternals::OnPublishUserCallback callback) {
  _onPublishUserCallbacks.push_back(std::move(callback));
  return *this;
}

FORCE_INLINE void AsyncMqttClient::_resetRxParser() {
  _rx.payloadLength = 0U;
  _rx.payloadBytesRead = 0U;
  _rx.bytePosition = 0U;
  _rx.topicLength = 0U;
  _rx.packetId = 0U;
  _rx.headerMsb = 0U;
  _rx.qos = 0U;
  _rx.dup = false;
  _rx.retain = false;
  _rx.ignore = false;
  _remainingLengthBufferPosition = 0U;
  _parsingInformation.remainingLength = 0U;
  _parsingInformation.bufferState = AsyncMqttClientInternals::BufferState::NONE;
}

void AsyncMqttClient::_clear() {
  ++_sessionGen;
  _pingInFlight.store(false, std::memory_order_relaxed);
  _lastPingRequestTime = 0U;
  _connected.store(false, std::memory_order_release);
  _disconnectOnPoll.store(false, std::memory_order_release);
  _connectPacketNotEnoughSpace = false;
  _tlsBadFingerprint = false;
  _resetRxParser();

  _pendingPubRels.clear();
  _pendingPubRels.shrink_to_fit();

  _toSendAcks.clear();
  _toSendAcks.shrink_to_fit();

  _nextPacketId = 1U;
}

void AsyncMqttClient::_handleProtocolError() {
  _resetRxParser();
  _client.close(true);
}

FORCE_INLINE void AsyncMqttClient::_queueAck(uint8_t packetType, uint8_t headerFlag, uint16_t packetId) {
  _toSendAcks.push_back(uniuno::asyncmqtt_asm::asm_pack_ack4_u32(packetType, headerFlag, packetId));
}

/* TCP */
void AsyncMqttClient::_onConnect(AsyncClient* client) {
  (void)client;

#if ASYNC_TCP_SSL_ENABLED
  if (_secure && !_secureServerFingerprints.empty()) {
    SSL* clientSsl = _client.getSSL();

    bool sslFoundFingerprint = false;
    for (const auto& fingerprint : _secureServerFingerprints) {
      if (ssl_match_fingerprint(clientSsl, fingerprint.data()) == SSL_OK) {
        sslFoundFingerprint = true;
        break;
      }
    }

    if (!sslFoundFingerprint) {
      _tlsBadFingerprint = true;
      _client.close(true);
      return;
    }
  }
#endif

  const char* cid = (_clientId != nullptr) ? _clientId : _generatedClientId;
  const uint16_t protocolNameLength = 4U;

  uint8_t connectFlags = 0U;
  if (_cleanSession) connectFlags |= AsyncMqttClientInternals::ConnectFlag.CLEAN_SESSION;
  if (_username != nullptr) connectFlags |= AsyncMqttClientInternals::ConnectFlag.USERNAME;
  if (_password != nullptr) connectFlags |= AsyncMqttClientInternals::ConnectFlag.PASSWORD;
  if (_willTopic != nullptr) {
    connectFlags |= AsyncMqttClientInternals::ConnectFlag.WILL;
    if (_willRetain) connectFlags |= AsyncMqttClientInternals::ConnectFlag.WILL_RETAIN;
    connectFlags |= static_cast<uint8_t>((_willQos & 0x03U) << 3);
  }

  const uint16_t clientIdLength = static_cast<uint16_t>(uniuno::asyncmqtt_asm::asm_strlen(cid));

  uint16_t willTopicLength = 0U;
  uint16_t willPayloadLength = _willPayloadLength;
  if (_willTopic != nullptr) {
    willTopicLength = static_cast<uint16_t>(uniuno::asyncmqtt_asm::asm_strlen(_willTopic));
    if (_willPayload != nullptr && willPayloadLength == 0U) {
      willPayloadLength = static_cast<uint16_t>(uniuno::asyncmqtt_asm::asm_strlen(_willPayload));
    }
  }

  const uint16_t usernameLength =
      (_username != nullptr) ? static_cast<uint16_t>(uniuno::asyncmqtt_asm::asm_strlen(_username)) : 0U;
  const uint16_t passwordLength =
      (_password != nullptr) ? static_cast<uint16_t>(uniuno::asyncmqtt_asm::asm_strlen(_password)) : 0U;

  uint32_t remainingLength = 2U + protocolNameLength + 1U + 1U + 2U + 2U + clientIdLength;
  if (_willTopic != nullptr) remainingLength += 2U + willTopicLength + 2U + ((_willPayload != nullptr) ? willPayloadLength : 0U);
  if (_username != nullptr) remainingLength += 2U + usernameLength;
  if (_password != nullptr) remainingLength += 2U + passwordLength;

  alignas(4) char connectPrefix[20];
  connectPrefix[0] = static_cast<char>((AsyncMqttClientInternals::PacketType.CONNECT << 4) |
                                       AsyncMqttClientInternals::HeaderFlag.CONNECT_RESERVED);
  const uint8_t remainingLengthLength =
      AsyncMqttClientInternals::Helpers::encodeRemainingLength(remainingLength, connectPrefix + 1);

  const size_t prefixBase = static_cast<size_t>(1U + remainingLengthLength);
  const size_t neededSpace = prefixBase + remainingLength;

  // Encode protocol header + keepalive + clientId length directly into connectPrefix (zero intermediate copies)
  uniuno::asyncmqtt_asm::asm_store_be16(connectPrefix + prefixBase + 0U, protocolNameLength);
  connectPrefix[prefixBase + 2U] = 'M';
  connectPrefix[prefixBase + 3U] = 'Q';
  connectPrefix[prefixBase + 4U] = 'T';
  connectPrefix[prefixBase + 5U] = 'T';
  connectPrefix[prefixBase + 6U] = 0x04;
  connectPrefix[prefixBase + 7U] = static_cast<char>(connectFlags);
  uniuno::asyncmqtt_asm::asm_store_be16(connectPrefix + prefixBase + 8U, _keepAlive);
  uniuno::asyncmqtt_asm::asm_store_be16(connectPrefix + prefixBase + 10U, clientIdLength);
  const size_t prefixTotal = prefixBase + 12U;

  SEMAPHORE_TAKE();
  if (UNLIKELY(_client.space() < neededSpace)) {
    _connectPacketNotEnoughSpace = true;
    SEMAPHORE_GIVE();
    _client.close(true);
    return;
  }

  // Coalesce typical CONNECT packets (<= 256B) into one single atomic tcp_write+tcp_output IPC
  if (LIKELY(neededSpace <= 256U)) {
    alignas(4) char txBuf[256];
    std::memcpy(txBuf, connectPrefix, prefixTotal);
    size_t pos = prefixTotal;
    std::memcpy(txBuf + pos, cid, clientIdLength);
    pos += clientIdLength;
    if (_willTopic != nullptr) {
      uniuno::asyncmqtt_asm::asm_store_be16(txBuf + pos, willTopicLength);
      pos += 2U;
      std::memcpy(txBuf + pos, _willTopic, willTopicLength);
      pos += willTopicLength;
      const uint16_t effectiveWillPayloadLen = (_willPayload != nullptr) ? willPayloadLength : 0U;
      uniuno::asyncmqtt_asm::asm_store_be16(txBuf + pos, effectiveWillPayloadLen);
      pos += 2U;
      if (effectiveWillPayloadLen > 0U) {
        std::memcpy(txBuf + pos, _willPayload, effectiveWillPayloadLen);
        pos += effectiveWillPayloadLen;
      }
    }
    if (_username != nullptr) {
      uniuno::asyncmqtt_asm::asm_store_be16(txBuf + pos, usernameLength);
      pos += 2U;
      std::memcpy(txBuf + pos, _username, usernameLength);
      pos += usernameLength;
    }
    if (_password != nullptr) {
      uniuno::asyncmqtt_asm::asm_store_be16(txBuf + pos, passwordLength);
      pos += 2U;
      std::memcpy(txBuf + pos, _password, passwordLength);
      pos += passwordLength;
    }
    _client.write(txBuf, pos);
  } else {
    char lenBytes[2];
    _client.add(connectPrefix, prefixTotal);
    _client.add(cid, clientIdLength);
    if (_willTopic != nullptr) {
      uniuno::asyncmqtt_asm::asm_store_be16(lenBytes, willTopicLength);
      _client.add(lenBytes, 2U);
      _client.add(_willTopic, willTopicLength);

      const uint16_t effectiveWillPayloadLen = (_willPayload != nullptr) ? willPayloadLength : 0U;
      uniuno::asyncmqtt_asm::asm_store_be16(lenBytes, effectiveWillPayloadLen);
      _client.add(lenBytes, 2U);
      if (effectiveWillPayloadLen > 0U) _client.add(_willPayload, effectiveWillPayloadLen);
    }
    if (_username != nullptr) {
      uniuno::asyncmqtt_asm::asm_store_be16(lenBytes, usernameLength);
      _client.add(lenBytes, 2U);
      _client.add(_username, usernameLength);
    }
    if (_password != nullptr) {
      uniuno::asyncmqtt_asm::asm_store_be16(lenBytes, passwordLength);
      _client.add(lenBytes, 2U);
      _client.add(_password, passwordLength);
    }
    _client.send();
  }
  _lastClientActivity.store(uniuno::asyncmqtt_asm::fast_millis(), std::memory_order_relaxed);
  SEMAPHORE_GIVE();
}

void AsyncMqttClient::_onDisconnect(AsyncClient* client) {
  (void)client;
  AsyncMqttClientDisconnectReason reason;

  if (_connectPacketNotEnoughSpace) {
    reason = AsyncMqttClientDisconnectReason::ESP8266_NOT_ENOUGH_SPACE;
  } else if (_tlsBadFingerprint) {
    reason = AsyncMqttClientDisconnectReason::TLS_BAD_FINGERPRINT;
  } else {
    reason = AsyncMqttClientDisconnectReason::TCP_DISCONNECTED;
  }

  _clear();

  for (const auto& callback : _onDisconnectUserCallbacks)
    callback(reason);
}

void AsyncMqttClient::_onError(AsyncClient* client, int8_t error) {
  (void)client;
  (void)error;
  // _onDisconnect called anyway
}

void AsyncMqttClient::_onTimeout(AsyncClient* client, uint32_t time) {
  (void)client;
  (void)time;
  // disconnection will be handled by ping/pong management
}

void AsyncMqttClient::_onAck(AsyncClient* client, size_t len, uint32_t time) {
  (void)client;
  (void)len;
  (void)time;
}

FORCE_INLINE void AsyncMqttClient::_preparePublishPayload(uint32_t payloadLength) {
  _rx.payloadLength = payloadLength;
  _rx.payloadBytesRead = 0U;
  if (payloadLength == 0U) {
    _parsingInformation.bufferState = AsyncMqttClientInternals::BufferState::NONE;
    if (LIKELY(!_rx.ignore)) {
      _onMessage(_parsingInformation.topicBuffer, nullptr, _rx.qos, _rx.dup, _rx.retain, 0U, 0U, 0U, _rx.packetId);
      if (_rx.qos != 0U) _onPublish(_rx.packetId, _rx.qos);
    }
  } else {
    _parsingInformation.bufferState = AsyncMqttClientInternals::BufferState::PAYLOAD;
  }
}

void AsyncMqttClient::_parseVariableHeader(uint8_t* data, size_t len, size_t& pos) {
  using AsyncMqttClientInternals::BufferState;
  using AsyncMqttClientInternals::PacketType;

  const uint8_t ptype = _parsingInformation.packetType;

  if (LIKELY(ptype == PacketType.PUBLISH)) {
    // Fast 2-byte topic length decode when >= 2 bytes available at start of variable header
    if (_rx.bytePosition == 0U && LIKELY((len - pos) >= 2U)) {
      _rx.topicLength = uniuno::asyncmqtt_asm::asm_load_be16(data + pos);
      pos += 2U;
      _rx.bytePosition = 2U;
      const uint32_t minVarHeader = static_cast<uint32_t>(2U) + _rx.topicLength + ((_rx.qos != 0U) ? 2U : 0U);
      if (UNLIKELY(minVarHeader > _parsingInformation.remainingLength)) {
        _handleProtocolError();
        return;
      }
      if (UNLIKELY(_rx.topicLength > _parsingInformation.maxTopicLength)) {
        _rx.ignore = true;
      } else {
        _parsingInformation.topicBuffer[_rx.topicLength] = '\0';
      }
      if (UNLIKELY(_rx.topicLength == 0U && _rx.qos == 0U)) {
        _preparePublishPayload(_parsingInformation.remainingLength - 2U);
        return;
      }
      if (pos >= len) return;
    }

    // Bulk topic memcpy (uses hardware minu for chunk sizing)
    const uint32_t topicEnd = static_cast<uint32_t>(2U) + _rx.topicLength;
    if (_rx.bytePosition >= 2U && _rx.bytePosition < topicEnd) {
      const size_t availTopic = topicEnd - _rx.bytePosition;
      const size_t availChunk = len - pos;
      const size_t copyLen = uniuno::asyncmqtt_asm::asm_min(availTopic, availChunk);
      if (LIKELY(!_rx.ignore && copyLen > 0U)) {
        std::memcpy(_parsingInformation.topicBuffer + (_rx.bytePosition - 2U), data + pos, copyLen);
      }
      _rx.bytePosition += static_cast<uint32_t>(copyLen);
      pos += copyLen;
      if (_rx.bytePosition == topicEnd) {
        if (_rx.qos == 0U) {
          _preparePublishPayload(_parsingInformation.remainingLength - topicEnd);
          return;
        }
        // QoS 1/2: fall through to fast 2-byte packetId decode if >= 2 bytes remain
        if (LIKELY((len - pos) >= 2U)) {
          _rx.packetId = uniuno::asyncmqtt_asm::asm_load_be16(data + pos);
          pos += 2U;
          const uint32_t varHeaderLen = topicEnd + 2U;
          _rx.bytePosition = varHeaderLen;
          _preparePublishPayload(_parsingInformation.remainingLength - varHeaderLen);
        }
      }
      return;
    }

    // Fast 2-byte packetId decode when entering directly at topicEnd
    if (_rx.qos != 0U && _rx.bytePosition == topicEnd && LIKELY((len - pos) >= 2U)) {
      _rx.packetId = uniuno::asyncmqtt_asm::asm_load_be16(data + pos);
      pos += 2U;
      const uint32_t varHeaderLen = topicEnd + 2U;
      _rx.bytePosition = varHeaderLen;
      _preparePublishPayload(_parsingInformation.remainingLength - varHeaderLen);
      return;
    }

    // Single-byte fallback for 1-byte TCP boundary splits
    const uint8_t currentByte = data[pos++];
    if (_rx.bytePosition == 0U) {
      _rx.headerMsb = currentByte;
      _rx.bytePosition = 1U;
    } else if (_rx.bytePosition == 1U) {
      _rx.topicLength = uniuno::asyncmqtt_asm::asm_make_uint16(_rx.headerMsb, currentByte);
      _rx.bytePosition = 2U;
      const uint32_t minVarHeader = static_cast<uint32_t>(2U) + _rx.topicLength + ((_rx.qos != 0U) ? 2U : 0U);
      if (UNLIKELY(minVarHeader > _parsingInformation.remainingLength)) {
        _handleProtocolError();
        return;
      }
      if (UNLIKELY(_rx.topicLength > _parsingInformation.maxTopicLength)) {
        _rx.ignore = true;
      } else {
        _parsingInformation.topicBuffer[_rx.topicLength] = '\0';
      }
      if (UNLIKELY(_rx.topicLength == 0U && _rx.qos == 0U)) {
        _preparePublishPayload(_parsingInformation.remainingLength - 2U);
      }
    } else if (_rx.bytePosition == topicEnd) {
      _rx.headerMsb = currentByte;
      ++_rx.bytePosition;
    } else {
      _rx.packetId = uniuno::asyncmqtt_asm::asm_make_uint16(_rx.headerMsb, currentByte);
      const uint32_t varHeaderLen = _rx.bytePosition + 1U;
      _rx.bytePosition = varHeaderLen;
      _preparePublishPayload(_parsingInformation.remainingLength - varHeaderLen);
    }
    return;
  }

  // 2-byte variable headers: PUBACK, PUBREC, PUBREL, PUBCOMP, UNSUBACK, CONNACK, SUBACK
  uint16_t wordVal;
  if (_rx.bytePosition == 0U && LIKELY((len - pos) >= 2U)) {
    wordVal = uniuno::asyncmqtt_asm::asm_load_be16(data + pos);
    pos += 2U;
    _rx.bytePosition = 2U;
  } else {
    const uint8_t currentByte = data[pos++];
    if (_rx.bytePosition == 0U) {
      _rx.headerMsb = currentByte;
      _rx.bytePosition = 1U;
      return;
    }
    wordVal = uniuno::asyncmqtt_asm::asm_make_uint16(_rx.headerMsb, currentByte);
    _rx.bytePosition = 2U;
  }

  if (ptype == PacketType.SUBACK) {
    _rx.packetId = wordVal;
    _rx.payloadLength = (_parsingInformation.remainingLength > 2U) ? (_parsingInformation.remainingLength - 2U) : 0U;
    _rx.payloadBytesRead = 0U;
    _parsingInformation.bufferState = (_rx.payloadLength > 0U) ? BufferState::PAYLOAD : BufferState::NONE;
    return;
  }

  _parsingInformation.bufferState = BufferState::NONE;
  switch (ptype) {
  case PacketType.PUBACK:
    _onPubAck(wordVal);
    break;
  case PacketType.PUBREC:
    _onPubRec(wordVal);
    break;
  case PacketType.PUBREL:
    _onPubRel(wordVal);
    break;
  case PacketType.PUBCOMP:
    _onPubComp(wordVal);
    break;
  case PacketType.UNSUBACK:
    _onUnsubAck(wordVal);
    break;
  case PacketType.CONNACK:
    _onConnAck(((wordVal >> 8) & 0x01U) != 0U, static_cast<uint8_t>(wordVal & 0xFFU));
    break;
  default:
    break;
  }
}

void AsyncMqttClient::_parsePayload(uint8_t* data, size_t len, size_t& pos) {
  using AsyncMqttClientInternals::BufferState;
  using AsyncMqttClientInternals::PacketType;

  if (LIKELY(_parsingInformation.packetType == PacketType.PUBLISH)) {
    const size_t availableInPayload = _rx.payloadLength - _rx.payloadBytesRead;
    const size_t availableInChunk = len - pos;
    const size_t remainToRead = uniuno::asyncmqtt_asm::asm_min(availableInChunk, availableInPayload);
    const size_t chunkIndex = _rx.payloadBytesRead;
    const uint8_t* chunkPtr = data + pos;

    _rx.payloadBytesRead += static_cast<uint32_t>(remainToRead);
    pos += remainToRead;

    const bool finished = (_rx.payloadBytesRead == _rx.payloadLength);
    if (finished) {
      _parsingInformation.bufferState = BufferState::NONE;
    }

    if (LIKELY(!_rx.ignore)) {
      _onMessage(_parsingInformation.topicBuffer, reinterpret_cast<char*>(const_cast<uint8_t*>(chunkPtr)), _rx.qos,
                 _rx.dup, _rx.retain, remainToRead, chunkIndex, _rx.payloadLength, _rx.packetId);
      if (finished && _rx.qos != 0U) {
        _onPublish(_rx.packetId, _rx.qos);
      }
    }
    return;
  }

  if (_parsingInformation.packetType == PacketType.SUBACK) {
    const char status = static_cast<char>(data[pos++]);
    ++_rx.payloadBytesRead;
    if (_rx.payloadBytesRead >= _rx.payloadLength) {
      _parsingInformation.bufferState = BufferState::NONE;
    }
    _onSubAck(_rx.packetId, status);
    return;
  }

  _parsingInformation.bufferState = BufferState::NONE;
  pos = len;
}

HOT_PATH ASYNCMQTT_S3_IRAM void AsyncMqttClient::_onData(AsyncClient* client, uint8_t* data, size_t len) {
  (void)client;
  if (UNLIKELY(data == nullptr || len == 0U)) return;

  using AsyncMqttClientInternals::BufferState;
  using AsyncMqttClientInternals::PacketType;

  const uint32_t now = uniuno::asyncmqtt_asm::fast_millis();
  const uint32_t gen = _sessionGen;
  size_t pos = 0U;

  while (pos < len) {
    // -------------------------------------------------------------------------
    // ZERO-VIRTUAL WHOLE-PACKET FAST PATH
    // Handles >95% of IoT MQTT packets (single-byte remainingLength < 128 fully
    // contained inside the current TCP segment) in one direct pass with zero
    // state-machine transitions and zero indirect calls.
    // -------------------------------------------------------------------------
    if (LIKELY(_parsingInformation.bufferState == BufferState::NONE)) {
      const size_t avail = len - pos;
      if (LIKELY(avail >= 2U)) {
        const uint8_t* frame = data + pos;
        const uint8_t b0 = frame[0];
        const uint8_t b1 = frame[1];
        if (LIKELY((b1 & 0x80U) == 0U && avail >= static_cast<size_t>(2U) + b1)) {
          uint8_t ptype;
          uint8_t pflags;
          uniuno::asyncmqtt_asm::asm_extract_header(b0, ptype, pflags);
          _lastServerActivity.store(now, std::memory_order_relaxed);

          if (LIKELY(ptype == PacketType.PUBLISH)) {
            if (UNLIKELY(b1 < 2U)) {
              _handleProtocolError();
              return;
            }
            bool dup;
            uint8_t qos;
            bool retain;
            uniuno::asyncmqtt_asm::asm_extract_publish_flags(pflags, dup, qos, retain);
            if (UNLIKELY(qos == 3U)) {
              _handleProtocolError();
              return;
            }
            const uint16_t topicLen = uniuno::asyncmqtt_asm::asm_load_be16(frame + 2U);
            const uint32_t varHdrLen = static_cast<uint32_t>(2U) + topicLen + ((qos != 0U) ? 2U : 0U);
            if (UNLIKELY(varHdrLen > b1)) {
              _handleProtocolError();
              return;
            }
            pos += static_cast<size_t>(2U) + b1;
            if (LIKELY(topicLen <= _parsingInformation.maxTopicLength)) {
              if (LIKELY(topicLen > 0U)) {
                std::memcpy(_parsingInformation.topicBuffer, frame + 4U, topicLen);
              }
              _parsingInformation.topicBuffer[topicLen] = '\0';
              const uint16_t packetId =
                  (qos != 0U) ? uniuno::asyncmqtt_asm::asm_load_be16(frame + 4U + topicLen) : 0U;
              const size_t payloadLen = static_cast<size_t>(b1) - varHdrLen;
              char* payloadPtr =
                  (payloadLen > 0U) ? reinterpret_cast<char*>(const_cast<uint8_t*>(frame + 2U + varHdrLen)) : nullptr;

              _onMessage(_parsingInformation.topicBuffer, payloadPtr, qos, dup, retain, payloadLen, 0U, payloadLen,
                         packetId);
              if (UNLIKELY(_sessionGen != gen)) return;
              if (qos != 0U) {
                _onPublish(packetId, qos);
              }
            }
            continue;
          }

          if (b1 == 2U) {
            const uint16_t wordVal = uniuno::asyncmqtt_asm::asm_load_be16(frame + 2U);
            if (ptype == PacketType.PUBACK) {
              pos += 4U;
              _onPubAck(wordVal);
              if (UNLIKELY(_sessionGen != gen)) return;
              continue;
            }
            if (ptype == PacketType.PUBREC) {
              pos += 4U;
              _onPubRec(wordVal);
              continue;
            }
            if (ptype == PacketType.PUBREL) {
              pos += 4U;
              _onPubRel(wordVal);
              continue;
            }
            if (ptype == PacketType.PUBCOMP) {
              pos += 4U;
              _onPubComp(wordVal);
              if (UNLIKELY(_sessionGen != gen)) return;
              continue;
            }
            if (ptype == PacketType.UNSUBACK) {
              pos += 4U;
              _onUnsubAck(wordVal);
              if (UNLIKELY(_sessionGen != gen)) return;
              continue;
            }
            if (ptype == PacketType.CONNACK) {
              pos += 4U;
              _onConnAck((frame[2] & 0x01U) != 0U, frame[3]);
              if (UNLIKELY(_sessionGen != gen)) return;
              continue;
            }
          } else if (ptype == PacketType.PINGRESP && b1 == 0U) {
            pos += 2U;
            _onPingResp();
            continue;
          } else if (ptype == PacketType.SUBACK && b1 == 3U) {
            const uint16_t pid = uniuno::asyncmqtt_asm::asm_load_be16(frame + 2U);
            const char status = static_cast<char>(frame[4]);
            pos += 5U;
            _onSubAck(pid, status);
            if (UNLIKELY(_sessionGen != gen)) return;
            continue;
          }
        }
      }
    }

    // -------------------------------------------------------------------------
    // STREAMING SLOW PATH (fragmented TCP chunks or packets >= 128 B)
    // -------------------------------------------------------------------------
    switch (_parsingInformation.bufferState) {
    case BufferState::NONE: {
      const uint8_t currentByte = data[pos++];
      uniuno::asyncmqtt_asm::asm_extract_header(currentByte, _parsingInformation.packetType,
                                                _parsingInformation.packetFlags);
      _rx.payloadLength = 0U;
      _rx.payloadBytesRead = 0U;
      _rx.bytePosition = 0U;
      _rx.topicLength = 0U;
      _rx.packetId = 0U;
      _rx.headerMsb = 0U;
      _rx.ignore = false;
      if (_parsingInformation.packetType == PacketType.PUBLISH) {
        uniuno::asyncmqtt_asm::asm_extract_publish_flags(_parsingInformation.packetFlags, _rx.dup, _rx.qos, _rx.retain);
        if (UNLIKELY(_rx.qos == 3U)) {
          _handleProtocolError();
          return;
        }
      } else {
        _rx.qos = 0U;
        _rx.dup = false;
        _rx.retain = false;
      }
      _remainingLengthBufferPosition = 0U;
      _parsingInformation.bufferState = BufferState::REMAINING_LENGTH;
      _lastServerActivity.store(now, std::memory_order_relaxed);
      break;
    }

    case BufferState::REMAINING_LENGTH: {
      const uint8_t currentByte = data[pos++];
      // MQTT 3.1.1 §2.2.3: Remaining Length is strictly at most 4 bytes (4th byte must have bit 7 == 0).
      if (UNLIKELY(_remainingLengthBufferPosition >= 4U ||
                   (_remainingLengthBufferPosition == 3U && (currentByte & 0x80U) != 0U))) {
        _handleProtocolError();
        return;
      }
      _remainingLengthBuffer[_remainingLengthBufferPosition++] = static_cast<char>(currentByte);
      if ((currentByte & 0x80U) == 0U) {
        _parsingInformation.remainingLength =
            AsyncMqttClientInternals::Helpers::decodeRemainingLength(_remainingLengthBuffer);
        _remainingLengthBufferPosition = 0U;
        if (_parsingInformation.remainingLength == 0U) {
          _parsingInformation.bufferState = BufferState::NONE;
          if (_parsingInformation.packetType == PacketType.PINGRESP) {
            _onPingResp();
          }
        } else {
          const uint8_t pt = _parsingInformation.packetType;
          if (LIKELY(pt == PacketType.PUBLISH || pt == PacketType.PUBACK || pt == PacketType.PUBREC ||
                     pt == PacketType.PUBREL || pt == PacketType.PUBCOMP || pt == PacketType.CONNACK ||
                     pt == PacketType.SUBACK || pt == PacketType.UNSUBACK)) {
            _parsingInformation.bufferState = BufferState::VARIABLE_HEADER;
          } else {
            // Gracefully skip unknown/unsupported packet payloads without crashing
            _rx.payloadLength = _parsingInformation.remainingLength;
            _rx.payloadBytesRead = 0U;
            _parsingInformation.bufferState = BufferState::SKIP_PAYLOAD;
          }
        }
      }
      break;
    }

    case BufferState::VARIABLE_HEADER:
      _parseVariableHeader(data, len, pos);
      if (UNLIKELY(_sessionGen != gen)) return;
      break;

    case BufferState::PAYLOAD:
      _parsePayload(data, len, pos);
      if (UNLIKELY(_sessionGen != gen)) return;
      break;

    case BufferState::SKIP_PAYLOAD: {
      const size_t remainToSkip =
          uniuno::asyncmqtt_asm::asm_min(len - pos, static_cast<size_t>(_rx.payloadLength - _rx.payloadBytesRead));
      _rx.payloadBytesRead += static_cast<uint32_t>(remainToSkip);
      pos += remainToSkip;
      if (_rx.payloadBytesRead >= _rx.payloadLength) {
        _parsingInformation.bufferState = BufferState::NONE;
      }
      break;
    }

    default:
      _parsingInformation.bufferState = BufferState::NONE;
      pos = len;
      break;
    }
  }

  // Coalesced end-of-segment ACK flush: sends all QoS 1/2 ACKs from this TCP segment
  // in ONE single zero-copy tcp_write+tcp_output IPC (<1ms latency vs ~500ms poll delay).
  if (UNLIKELY(!_toSendAcks.empty()) && LIKELY(_sessionGen == gen)) {
    _sendAcks();
  }
}

HOT_PATH ASYNCMQTT_S3_IRAM void AsyncMqttClient::_onPoll(AsyncClient* client) {
  (void)client;
  if (UNLIKELY(!_connected.load(std::memory_order_acquire))) return;

  if (LIKELY(_keepAlive != 0U)) {
    const uint32_t now = uniuno::asyncmqtt_asm::fast_millis();
    if (_pingInFlight.load(std::memory_order_relaxed)) {
      if (UNLIKELY((now - _lastPingRequestTime) >= _keepAliveMs200)) {
        disconnect();
        return;
      }
    } else if (UNLIKELY((now - _lastClientActivity.load(std::memory_order_relaxed)) >= _keepAliveMs70 ||
                        (now - _lastServerActivity.load(std::memory_order_relaxed)) >= _keepAliveMs70)) {
      _sendPing();
    }
  }

  if (UNLIKELY(!_toSendAcks.empty())) {
    _sendAcks();
  }

  if (UNLIKELY(_disconnectOnPoll.load(std::memory_order_acquire))) {
    _sendDisconnect();
  }
}

/* MQTT */
FORCE_INLINE void AsyncMqttClient::_onPingResp() {
  _pingInFlight.store(false, std::memory_order_relaxed);
}

void AsyncMqttClient::_onConnAck(bool sessionPresent, uint8_t connectReturnCode) {
  if (LIKELY(connectReturnCode == 0U)) {
    _connected.store(true, std::memory_order_release);
    for (const auto& callback : _onConnectUserCallbacks)
      callback(sessionPresent);
  }
}

void AsyncMqttClient::_onSubAck(uint16_t packetId, char status) {
  for (const auto& callback : _onSubscribeUserCallbacks)
    callback(packetId, status);
}

void AsyncMqttClient::_onUnsubAck(uint16_t packetId) {
  for (const auto& callback : _onUnsubscribeUserCallbacks)
    callback(packetId);
}

HOT_PATH void AsyncMqttClient::_onMessage(char* topic, char* payload, uint8_t qos, bool dup, bool retain, size_t len,
                                          size_t index, size_t total, uint16_t packetId) {
  if (UNLIKELY(qos == 2U)) {
    const size_t n = _pendingPubRels.size();
    if (uniuno::asyncmqtt_asm::asm_find_u16(_pendingPubRels.data(), n, packetId) < n) {
      return;
    }
  }

  AsyncMqttClientMessageProperties properties;
  properties.qos = qos;
  properties.dup = dup;
  properties.retain = retain;

  for (const auto& callback : _onMessageUserCallbacks)
    callback(topic, payload, properties, len, index, total);
}

HOT_PATH void AsyncMqttClient::_onPublish(uint16_t packetId, uint8_t qos) {
  if (LIKELY(qos == 1U)) {
    _queueAck(AsyncMqttClientInternals::PacketType.PUBACK, AsyncMqttClientInternals::HeaderFlag.PUBACK_RESERVED,
              packetId);
  } else if (qos == 2U) {
    _queueAck(AsyncMqttClientInternals::PacketType.PUBREC, AsyncMqttClientInternals::HeaderFlag.PUBREC_RESERVED,
              packetId);

    const size_t n = _pendingPubRels.size();
    if (uniuno::asyncmqtt_asm::asm_find_u16(_pendingPubRels.data(), n, packetId) == n) {
      _pendingPubRels.push_back(packetId);
    }
  }
}

void AsyncMqttClient::_onPubRel(uint16_t packetId) {
  _queueAck(AsyncMqttClientInternals::PacketType.PUBCOMP, AsyncMqttClientInternals::HeaderFlag.PUBCOMP_RESERVED,
            packetId);

  const size_t n = _pendingPubRels.size();
  const size_t idx = uniuno::asyncmqtt_asm::asm_find_u16(_pendingPubRels.data(), n, packetId);
  if (LIKELY(idx < n)) {
    _pendingPubRels.erase_unordered(idx);
  }
}

void AsyncMqttClient::_onPubAck(uint16_t packetId) {
  for (const auto& callback : _onPublishUserCallbacks)
    callback(packetId);
}

void AsyncMqttClient::_onPubRec(uint16_t packetId) {
  _queueAck(AsyncMqttClientInternals::PacketType.PUBREL, AsyncMqttClientInternals::HeaderFlag.PUBREL_RESERVED,
            packetId);
}

void AsyncMqttClient::_onPubComp(uint16_t packetId) {
  for (const auto& callback : _onPublishUserCallbacks)
    callback(packetId);
}

bool AsyncMqttClient::_sendPing() {
  static constexpr char kPingReqFrame[2] = {
      static_cast<char>((AsyncMqttClientInternals::PacketType.PINGREQ << 4) |
                        AsyncMqttClientInternals::HeaderFlag.PINGREQ_RESERVED),
      0};

  SEMAPHORE_TAKE(false);
  if (UNLIKELY(_client.space() < 2U)) {
    SEMAPHORE_GIVE();
    return false;
  }

  _client.write(kPingReqFrame, 2U);
  const uint32_t now = uniuno::asyncmqtt_asm::fast_millis();
  _lastClientActivity.store(now, std::memory_order_relaxed);
  _lastPingRequestTime = now;
  _pingInFlight.store(true, std::memory_order_relaxed);

  SEMAPHORE_GIVE();
  return true;
}

HOT_PATH ASYNCMQTT_S3_IRAM void AsyncMqttClient::_sendAcks() {
  if (LIKELY(_toSendAcks.empty())) return;

  SEMAPHORE_TAKE();
  const size_t totalAcks = _toSendAcks.size();
  const size_t maxBySpace = _client.space() >> 2;
  const size_t sendCount = uniuno::asyncmqtt_asm::asm_min(totalAcks, maxBySpace);

  if (LIKELY(sendCount > 0U)) {
    // Zero-copy direct transmission of pre-encoded 32-bit wire-order ACK words
    const size_t writtenBytes =
        _client.write(reinterpret_cast<const char*>(_toSendAcks.data()), sendCount << 2);
    const size_t sentAcks = writtenBytes >> 2;

    if (LIKELY(sentAcks == totalAcks)) {
      _toSendAcks.clear();
    } else if (sentAcks > 0U) {
      // Single O(N) hardware loopnez word shift instead of O(N^2) erase(0) loop
      _toSendAcks.erase(_toSendAcks.begin(), _toSendAcks.begin() + sentAcks);
    }
    if (LIKELY(sentAcks > 0U)) {
      _lastClientActivity.store(uniuno::asyncmqtt_asm::fast_millis(), std::memory_order_relaxed);
    }
  }
  SEMAPHORE_GIVE();
}

bool AsyncMqttClient::_sendDisconnect() {
  if (!_connected.load(std::memory_order_acquire)) return true;

  static constexpr char kDisconnectFrame[2] = {
      static_cast<char>((AsyncMqttClientInternals::PacketType.DISCONNECT << 4) |
                        AsyncMqttClientInternals::HeaderFlag.DISCONNECT_RESERVED),
      0};

  SEMAPHORE_TAKE(false);
  if (UNLIKELY(_client.space() < 2U)) {
    SEMAPHORE_GIVE();
    return false;
  }

  _client.write(kDisconnectFrame, 2U);
  _disconnectOnPoll.store(false, std::memory_order_release);
  SEMAPHORE_GIVE();

  _client.close(true);
  return true;
}

FORCE_INLINE uint16_t AsyncMqttClient::_getNextPacketId() {
  return uniuno::asyncmqtt_asm::asm_next_packet_id(_nextPacketId);
}

bool AsyncMqttClient::connected() const {
  return _connected.load(std::memory_order_acquire);
}

void AsyncMqttClient::connect() {
  if (_connected.load(std::memory_order_acquire)) return;

#if ASYNC_TCP_SSL_ENABLED
  if (_useIp) {
    _client.connect(_ip, _port, _secure);
  } else if (_host != nullptr) {
    _client.connect(_host, _port, _secure);
  }
#else
  if (_useIp) {
    _client.connect(_ip, _port);
  } else if (_host != nullptr) {
    _client.connect(_host, _port);
  }
#endif
}

void AsyncMqttClient::disconnect(bool force) {
  if (!_connected.load(std::memory_order_acquire)) return;

  if (force) {
    _disconnectOnPoll.store(false, std::memory_order_release);
    _client.close(true);
  } else {
    if (!_sendDisconnect()) {
      _disconnectOnPoll.store(true, std::memory_order_release);
    }
  }
}

uint16_t AsyncMqttClient::subscribe(const char* topic, uint8_t qos) {
  if (UNLIKELY(!_connected.load(std::memory_order_acquire) || topic == nullptr)) return 0U;

  const uint16_t topicLength = static_cast<uint16_t>(uniuno::asyncmqtt_asm::asm_strlen(topic));
  const uint32_t remainingLength = 2U + 2U + static_cast<uint32_t>(topicLength) + 1U;

  alignas(4) char txBuf[256];
  txBuf[0] = static_cast<char>((AsyncMqttClientInternals::PacketType.SUBSCRIBE << 4) |
                               AsyncMqttClientInternals::HeaderFlag.SUBSCRIBE_RESERVED);
  const uint8_t remLenBytes = AsyncMqttClientInternals::Helpers::encodeRemainingLength(remainingLength, txBuf + 1);
  const size_t headerBase = static_cast<size_t>(1U + remLenBytes);
  const size_t subHLen = headerBase + 4U;
  const size_t neededSpace = subHLen + topicLength + 1U;

  SEMAPHORE_TAKE(0U);
  if (UNLIKELY(_client.space() < neededSpace)) {
    SEMAPHORE_GIVE();
    return 0U;
  }

  const uint16_t packetId = _getNextPacketId();
  uniuno::asyncmqtt_asm::asm_store_be16(txBuf + headerBase, packetId);
  uniuno::asyncmqtt_asm::asm_store_be16(txBuf + headerBase + 2U, topicLength);

  if (LIKELY(neededSpace <= sizeof(txBuf))) {
    std::memcpy(txBuf + subHLen, topic, topicLength);
    txBuf[subHLen + topicLength] = static_cast<char>(qos);
    _client.write(txBuf, neededSpace);
  } else {
    const char qosByte = static_cast<char>(qos);
    _client.add(txBuf, subHLen);
    _client.add(topic, topicLength);
    _client.write(&qosByte, 1U);
  }
  _lastClientActivity.store(uniuno::asyncmqtt_asm::fast_millis(), std::memory_order_relaxed);

  SEMAPHORE_GIVE();
  return packetId;
}

uint16_t AsyncMqttClient::unsubscribe(const char* topic) {
  if (UNLIKELY(!_connected.load(std::memory_order_acquire) || topic == nullptr)) return 0U;

  const uint16_t topicLength = static_cast<uint16_t>(uniuno::asyncmqtt_asm::asm_strlen(topic));
  const uint32_t remainingLength = 2U + 2U + static_cast<uint32_t>(topicLength);

  alignas(4) char txBuf[256];
  txBuf[0] = static_cast<char>((AsyncMqttClientInternals::PacketType.UNSUBSCRIBE << 4) |
                               AsyncMqttClientInternals::HeaderFlag.UNSUBSCRIBE_RESERVED);
  const uint8_t remLenBytes = AsyncMqttClientInternals::Helpers::encodeRemainingLength(remainingLength, txBuf + 1);
  const size_t headerBase = static_cast<size_t>(1U + remLenBytes);
  const size_t unsubHLen = headerBase + 4U;
  const size_t neededSpace = unsubHLen + topicLength;

  SEMAPHORE_TAKE(0U);
  if (UNLIKELY(_client.space() < neededSpace)) {
    SEMAPHORE_GIVE();
    return 0U;
  }

  const uint16_t packetId = _getNextPacketId();
  uniuno::asyncmqtt_asm::asm_store_be16(txBuf + headerBase, packetId);
  uniuno::asyncmqtt_asm::asm_store_be16(txBuf + headerBase + 2U, topicLength);

  if (LIKELY(neededSpace <= sizeof(txBuf))) {
    std::memcpy(txBuf + unsubHLen, topic, topicLength);
    _client.write(txBuf, neededSpace);
  } else {
    _client.add(txBuf, unsubHLen);
    _client.write(topic, topicLength);
  }
  _lastClientActivity.store(uniuno::asyncmqtt_asm::fast_millis(), std::memory_order_relaxed);

  SEMAPHORE_GIVE();
  return packetId;
}

HOT_PATH ASYNCMQTT_S3_IRAM uint16_t AsyncMqttClient::publish(const char* topic, uint8_t qos, bool retain,
                                                             const char* payload, size_t length, bool dup,
                                                             uint16_t message_id) {
  if (UNLIKELY(!_connected.load(std::memory_order_acquire) || topic == nullptr)) return 0U;

  const uint16_t topicLength = static_cast<uint16_t>(uniuno::asyncmqtt_asm::asm_strlen(topic));

  uint32_t payloadLength = static_cast<uint32_t>(length);
  if (payload != nullptr && payloadLength == 0U) {
    payloadLength = static_cast<uint32_t>(uniuno::asyncmqtt_asm::asm_strlen(payload));
  }
  const uint32_t effectivePayloadLen = (payload != nullptr) ? payloadLength : 0U;
  const uint32_t remainingLength =
      2U + static_cast<uint32_t>(topicLength) + ((qos != 0U) ? 2U : 0U) + effectivePayloadLen;

  // Encode fixed header + remaining length + topic length directly into aligned TX buffer
  alignas(4) char txBuf[512];
  txBuf[0] = static_cast<char>(0x30U | ((dup & 1U) << 3) | ((qos & 0x03U) << 1) | (retain & 1U));
  const uint8_t remLenBytes = AsyncMqttClientInternals::Helpers::encodeRemainingLength(remainingLength, txBuf + 1);

  const size_t headerLen = static_cast<size_t>(1U + remLenBytes);
  const size_t prefixLen = headerLen + 2U;
  const size_t neededSpace = headerLen + remainingLength;
  uniuno::asyncmqtt_asm::asm_store_be16(txBuf + headerLen, topicLength);

  SEMAPHORE_TAKE(0U);
  if (UNLIKELY(_client.space() < neededSpace)) {
    SEMAPHORE_GIVE();
    return 0U;
  }

  uint16_t packetId = 0U;
  if (qos != 0U) {
    packetId = (dup && message_id > 0U) ? message_id : _getNextPacketId();
  }

  // Coalesce up to 512B publishes into one single atomic tcp_write+tcp_output IPC
  if (LIKELY(neededSpace <= sizeof(txBuf))) {
    size_t pos = prefixLen;
    std::memcpy(txBuf + pos, topic, topicLength);
    pos += topicLength;
    if (qos != 0U) {
      uniuno::asyncmqtt_asm::asm_store_be16(txBuf + pos, packetId);
      pos += 2U;
    }
    if (effectivePayloadLen > 0U) {
      std::memcpy(txBuf + pos, payload, effectivePayloadLen);
    }
    _client.write(txBuf, neededSpace);
  } else {
    _client.add(txBuf, prefixLen);
    _client.add(topic, topicLength);
    if (qos != 0U) {
      char packetIdBytes[2];
      uniuno::asyncmqtt_asm::asm_store_be16(packetIdBytes, packetId);
      _client.add(packetIdBytes, 2U);
    }
    if (effectivePayloadLen > 0U) {
      _client.write(payload, effectivePayloadLen);
    } else {
      _client.send();
    }
  }
  _lastClientActivity.store(uniuno::asyncmqtt_asm::fast_millis(), std::memory_order_relaxed);

  SEMAPHORE_GIVE();
  return (qos != 0U) ? packetId : 1U;
}

const char* AsyncMqttClient::getClientId() {
  return _clientId;
}
