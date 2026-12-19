#include <cstring>
#include <utility>
#include "PublishPacket.hpp"
#include "../../AsyncMqttAsm.h"

using AsyncMqttClientInternals::PublishPacket;

PublishPacket::PublishPacket(ParsingInformation* parsingInformation, OnMessageInternalCallback dataCallback,
                             OnPublishInternalCallback completeCallback)
    : _parsingInformation(parsingInformation), _dataCallback(std::move(dataCallback)),
      _completeCallback(std::move(completeCallback)), _payloadLength(0U), _payloadBytesRead(0U), _bytePosition(0U),
      _topicLength(0U), _packetId(0U), _qos(0U), _topicLengthMsb(0U), _packetIdMsb(0U), _dup(false), _retain(false),
      _ignore(false) {
  uniuno::asyncmqtt_asm::asm_extract_publish_flags(_parsingInformation->packetFlags, _dup, _qos, _retain);
}

PublishPacket::~PublishPacket() {}

void PublishPacket::parseVariableHeader(uint8_t* data, size_t len, size_t* currentBytePosition) {
  const uint32_t topicEnd = static_cast<uint32_t>(2U) + _topicLength;
  if (LIKELY(_bytePosition >= 2U && _bytePosition < topicEnd)) {
    const size_t availTopic = topicEnd - _bytePosition;
    const size_t availChunk = len - (*currentBytePosition);
    const size_t copyLen = uniuno::asyncmqtt_asm::asm_min(availTopic, availChunk);
    if (LIKELY(!_ignore && copyLen > 0U)) {
      std::memcpy(_parsingInformation->topicBuffer + (_bytePosition - 2U), data + (*currentBytePosition), copyLen);
    }
    _bytePosition += static_cast<uint32_t>(copyLen);
    (*currentBytePosition) += copyLen;
    if (_bytePosition == topicEnd && _qos == 0U) {
      const uint32_t payloadLen =
          (_parsingInformation->remainingLength >= topicEnd) ? (_parsingInformation->remainingLength - topicEnd) : 0U;
      _preparePayloadHandling(payloadLen);
    }
    return;
  }

  const uint8_t currentByte = data[(*currentBytePosition)++];
  if (_bytePosition == 0U) {
    _topicLengthMsb = currentByte;
    _bytePosition = 1U;
  } else if (_bytePosition == 1U) {
    _topicLength = uniuno::asyncmqtt_asm::asm_make_uint16(_topicLengthMsb, currentByte);
    _bytePosition = 2U;
    if (UNLIKELY(_topicLength > _parsingInformation->maxTopicLength)) {
      _ignore = true;
    } else {
      _parsingInformation->topicBuffer[_topicLength] = '\0';
    }
    if (UNLIKELY(_topicLength == 0U && _qos == 0U)) {
      const uint32_t payloadLen =
          (_parsingInformation->remainingLength >= 2U) ? (_parsingInformation->remainingLength - 2U) : 0U;
      _preparePayloadHandling(payloadLen);
    }
  } else if (_bytePosition == topicEnd) {
    _packetIdMsb = currentByte;
    ++_bytePosition;
  } else {
    _packetId = uniuno::asyncmqtt_asm::asm_make_uint16(_packetIdMsb, currentByte);
    const uint32_t varHeaderLen = _bytePosition + 1U;
    _bytePosition = varHeaderLen;
    const uint32_t payloadLen = (_parsingInformation->remainingLength >= varHeaderLen)
                                    ? (_parsingInformation->remainingLength - varHeaderLen)
                                    : 0U;
    _preparePayloadHandling(payloadLen);
  }
}

void PublishPacket::_preparePayloadHandling(uint32_t payloadLength) {
  _payloadLength = payloadLength;
  if (payloadLength == 0U) {
    _parsingInformation->bufferState = BufferState::NONE;
    if (LIKELY(!_ignore)) {
      _dataCallback(_parsingInformation->topicBuffer, nullptr, _qos, _dup, _retain, 0U, 0U, 0U, _packetId);
      _completeCallback(_packetId, _qos);
    }
  } else {
    _parsingInformation->bufferState = BufferState::PAYLOAD;
  }
}

void PublishPacket::parsePayload(uint8_t* data, size_t len, size_t* currentBytePosition) {
  const size_t availableInPayload = _payloadLength - _payloadBytesRead;
  const size_t availableInChunk = len - (*currentBytePosition);
  const size_t remainToRead = uniuno::asyncmqtt_asm::asm_min(availableInChunk, availableInPayload);

  if (LIKELY(!_ignore)) {
    _dataCallback(_parsingInformation->topicBuffer, reinterpret_cast<char*>(data + (*currentBytePosition)), _qos, _dup,
                  _retain, remainToRead, _payloadBytesRead, _payloadLength, _packetId);
  }
  _payloadBytesRead += static_cast<uint32_t>(remainToRead);
  (*currentBytePosition) += remainToRead;

  if (_payloadBytesRead == _payloadLength) {
    _parsingInformation->bufferState = BufferState::NONE;
    if (LIKELY(!_ignore)) _completeCallback(_packetId, _qos);
  }
}
