#pragma once

#include <stdint.h>

namespace AsyncMqttClientInternals {
enum class BufferState : uint8_t {
  NONE = 0,
  REMAINING_LENGTH = 2,
  VARIABLE_HEADER = 3,
  PAYLOAD = 4,
  SKIP_PAYLOAD = 5
};

struct ParsingInformation {
  char* topicBuffer;
  uint32_t remainingLength;
  uint16_t maxTopicLength;
  uint8_t packetType;
  uint8_t packetFlags;
  BufferState bufferState;
};
} // namespace AsyncMqttClientInternals
