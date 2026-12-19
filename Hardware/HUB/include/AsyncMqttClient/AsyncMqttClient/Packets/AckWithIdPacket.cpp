#include <utility>
#include "AckWithIdPacket.hpp"
#include "../../AsyncMqttAsm.h"

using AsyncMqttClientInternals::AckWithIdPacket;

AckWithIdPacket::AckWithIdPacket(ParsingInformation* parsingInformation,
                                 uniuno::FastFunction<void(uint16_t packetId), ACHAEMENID_CALLBACK_SBO_BYTES> callback)
    : _parsingInformation(parsingInformation), _callback(std::move(callback)), _bytePosition(0U), _packetIdMsb(0U),
      _packetId(0U) {}

AckWithIdPacket::~AckWithIdPacket() {}

void AckWithIdPacket::parseVariableHeader(uint8_t* data, size_t len, size_t* currentBytePosition) {
  if (_bytePosition == 0U && LIKELY((len - *currentBytePosition) >= 2U)) {
    _packetId = uniuno::asyncmqtt_asm::asm_load_be16(data + (*currentBytePosition));
    (*currentBytePosition) += 2U;
    _bytePosition = 2U;
    _parsingInformation->bufferState = BufferState::NONE;
    _callback(_packetId);
    return;
  }

  const uint8_t currentByte = data[(*currentBytePosition)++];
  if (_bytePosition++ == 0U) {
    _packetIdMsb = currentByte;
  } else {
    _packetId = uniuno::asyncmqtt_asm::asm_make_uint16(_packetIdMsb, currentByte);
    _parsingInformation->bufferState = BufferState::NONE;
    _callback(_packetId);
  }
}

void AckWithIdPacket::parsePayload(uint8_t* data, size_t len, size_t* currentBytePosition) {
  (void)data;
  (void)len;
  (void)currentBytePosition;
}
