#pragma once

#include "Arduino.h"
#include "Packet.hpp"
#include "../Flags.hpp"
#include "../ParsingInformation.hpp"
#include "../Callbacks.hpp"

namespace AsyncMqttClientInternals {
class PublishPacket : public Packet {
public:
  explicit PublishPacket(ParsingInformation* parsingInformation, OnMessageInternalCallback dataCallback,
                         OnPublishInternalCallback completeCallback);
  ~PublishPacket() override;

  void parseVariableHeader(uint8_t* data, size_t len, size_t* currentBytePosition) override;
  void parsePayload(uint8_t* data, size_t len, size_t* currentBytePosition) override;

private:
  ParsingInformation* _parsingInformation;
  OnMessageInternalCallback _dataCallback;
  OnPublishInternalCallback _completeCallback;

  void _preparePayloadHandling(uint32_t payloadLength);

  uint32_t _payloadLength;
  uint32_t _payloadBytesRead;
  uint32_t _bytePosition;
  uint16_t _topicLength;
  uint16_t _packetId;
  uint8_t _qos;
  uint8_t _topicLengthMsb;
  uint8_t _packetIdMsb;
  bool _dup;
  bool _retain;
  bool _ignore;
};
} // namespace AsyncMqttClientInternals
