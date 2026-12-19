#include <utility>
#include "SubAckPacket.hpp"
#include "../../AsyncMqttAsm.h"

using AsyncMqttClientInternals::SubAckPacket;

SubAckPacket::SubAckPacket(ParsingInformation* parsingInformation, OnSubAckInternalCallback callback)
    : _parsingInformation(parsingInformation), _callback(std::move(callback)), _bytePosition(0U), _packetIdMsb(0U),
      _packetId(0U) {}

SubAckPacket::~SubAckPacket() {}

void SubAckPacket::parseVariableHeader(uint8_t* data, size_t len, size_t* currentBytePosition) {
  if (_bytePosition == 0U && LIKELY((len - *currentBytePosition) >= 2U)) {
    _packetId = uniuno::asyncmqtt_asm::asm_load_be16(data + (*currentBytePosition));
    (*currentBytePosition) += 2U;
    _bytePosition = 2U;
    _parsingInformation->bufferState = BufferState::PAYLOAD;
    return;
  }

  const uint8_t currentByte = data[(*currentBytePosition)++];
  if (_bytePosition++ == 0U) {
    _packetIdMsb = currentByte;
  } else {
    _packetId = uniuno::asyncmqtt_asm::asm_make_uint16(_packetIdMsb, currentByte);
    _parsingInformation->bufferState = BufferState::PAYLOAD;
  }
}

void SubAckPacket::parsePayload(uint8_t* data, size_t len, size_t* currentBytePosition) {
  (void)len;
  const uint8_t status = data[(*currentBytePosition)++];
  _parsingInformation->bufferState = BufferState::NONE;
  _callback(_packetId, static_cast<char>(status));
}
