#include <utility>
#include "ConnAckPacket.hpp"

using AsyncMqttClientInternals::ConnAckPacket;

ConnAckPacket::ConnAckPacket(ParsingInformation* parsingInformation, OnConnAckInternalCallback callback)
    : _parsingInformation(parsingInformation), _callback(std::move(callback)), _bytePosition(0U),
      _sessionPresent(false), _connectReturnCode(0U) {}

ConnAckPacket::~ConnAckPacket() {}

void ConnAckPacket::parseVariableHeader(uint8_t* data, size_t len, size_t* currentBytePosition) {
  if (_bytePosition == 0U && LIKELY((len - *currentBytePosition) >= 2U)) {
    _sessionPresent = (data[*currentBytePosition] & 0x01U) != 0U;
    _connectReturnCode = data[*currentBytePosition + 1U];
    (*currentBytePosition) += 2U;
    _bytePosition = 2U;
    _parsingInformation->bufferState = BufferState::NONE;
    _callback(_sessionPresent, _connectReturnCode);
    return;
  }

  const uint8_t currentByte = data[(*currentBytePosition)++];
  if (_bytePosition++ == 0U) {
    _sessionPresent = (currentByte & 0x01U) != 0U;
  } else {
    _connectReturnCode = currentByte;
    _parsingInformation->bufferState = BufferState::NONE;
    _callback(_sessionPresent, _connectReturnCode);
  }
}

void ConnAckPacket::parsePayload(uint8_t* data, size_t len, size_t* currentBytePosition) {
  (void)data;
  (void)len;
  (void)currentBytePosition;
}
