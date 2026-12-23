#ifndef ACHAEMENID_ESP_NOW_PROTOCOL_H
#define ACHAEMENID_ESP_NOW_PROTOCOL_H

#include <stddef.h>
#include <stdint.h>

namespace uniuno {
namespace espnow_proto {

static constexpr uint16_t MAGIC = 0x4148U; // 'AH' (Achaemenid Home)
static constexpr uint8_t PROTOCOL_VERSION = 1U;
static constexpr size_t MAX_SYNC_ITEMS = 12U;

// Matches ConfigTypes.h AuxChipType numeric wire codes (0..4)
enum ChipCode : uint8_t {
  CHIP_UNKNOWN = 0,
  CHIP_ESP8266_01 = 1,
  CHIP_ESP8266_12 = 2,
  CHIP_ESP32 = 3,
  CHIP_ESP32_C3 = 4,
  CHIP_ESP32_S3 = 5,
};

// Matches SegmentType wire semantics for remote pin execution
enum RemotePinMode : uint8_t {
  PIN_MODE_OUTPUT = 0,
  PIN_MODE_ANALOG_OUTPUT = 1,
  PIN_MODE_INPUT = 2,
  PIN_MODE_ANALOG_INPUT = 3,
};

enum MsgType : uint8_t {
  MSG_DISCOVER_REQ = 0x01,  // AuxNode -> Broadcast during channel scan
  MSG_HUB_BEACON = 0x02,    // Hub -> AuxNode unicast reply (or announce) with channel + nodeId
  MSG_PIN_CMD = 0x03,       // Hub -> AuxNode unicast output/PWM command
  MSG_PIN_ACK = 0x04,       // AuxNode -> Hub unicast command acknowledgement
  MSG_HEARTBEAT = 0x05,     // AuxNode -> Hub periodic keepalive + live GPIO bitmask
  MSG_STATE_SYNC = 0x06,    // Hub -> AuxNode full remote output state snapshot on join/boot
  MSG_INPUT_REPORT = 0x07,  // AuxNode -> Hub physical digital/analog input change report
};

enum AckStatus : uint8_t {
  ACK_OK = 0,
  ACK_INVALID_PIN = 1,
  ACK_UNSUPPORTED_MODE = 2,
};

// ESP8266 + ESP32 both use little-endian Xtensa/RISC-V.
// Every packet stays well below ESP8266 ESP-NOW v1 250-byte limit.
#pragma pack(push, 1)

struct Header {
  uint16_t magic;
  uint8_t version;
  uint8_t msgType;
  uint8_t nodeId;
  uint8_t seq;
};

struct DiscoverReqPacket {
  Header header;
  uint8_t chipCode;
  uint8_t fwMajor;
  uint8_t fwMinor;
  uint8_t currentChannel;
  uint16_t bootId;
};

struct HubBeaconPacket {
  Header header;       // header.nodeId carries assigned nodeId (1..MAX_AUX_NODES)
  uint8_t channel;     // Hub's active Wi-Fi primary channel (1..13)
  uint8_t hubFlags;    // reserved
  uint16_t hubBootId;
};

struct PinCommandPacket {
  Header header;
  uint8_t remotePin;
  uint8_t pinMode;     // RemotePinMode
  uint8_t state;       // 0 or 1
  uint8_t resolution;  // PWM bits when pinMode == PIN_MODE_ANALOG_OUTPUT
  int16_t analogValue;
};

struct PinAckPacket {
  Header header;
  uint8_t remotePin;
  uint8_t appliedState;
  uint8_t status;      // AckStatus
  uint8_t reserved;
  int16_t analogValue;
};

struct HeartbeatPacket {
  Header header;
  uint8_t chipCode;
  uint8_t channel;
  uint16_t bootId;
  uint32_t uptimeSec;
  uint32_t activePinMask; // Bit N = GPIO N currently configured/driven
  uint32_t highPinMask;   // Bit N = GPIO N logical output state HIGH
};

struct SyncPinItem {
  uint8_t remotePin;
  uint8_t pinMode;     // RemotePinMode
  uint8_t state;       // 0 or 1
  uint8_t resolution;
  int16_t analogValue;
};

struct StateSyncPacket {
  Header header;
  uint8_t channel;
  uint8_t itemCount;   // 0..MAX_SYNC_ITEMS
  SyncPinItem items[MAX_SYNC_ITEMS];
};

struct InputReportPacket {
  Header header;
  uint8_t remotePin;
  uint8_t isAnalog;
  uint8_t digitalState;
  uint8_t reserved;
  uint16_t analogValue;
};

#pragma pack(pop)

static constexpr size_t MAX_WIRE_PACKET_SIZE = sizeof(StateSyncPacket);
// Largest packet handled by the Hub RX dispatcher (StateSyncPacket is Hub -> Node TX-only).
static constexpr size_t MAX_HUB_RX_PACKET_SIZE = sizeof(HeartbeatPacket);

static_assert(sizeof(Header) == 6, "Header size mismatch");
static_assert(sizeof(DiscoverReqPacket) == 12, "DiscoverReqPacket size mismatch");
static_assert(sizeof(HubBeaconPacket) == 10, "HubBeaconPacket size mismatch");
static_assert(sizeof(PinCommandPacket) == 12, "PinCommandPacket size mismatch");
static_assert(sizeof(PinAckPacket) == 12, "PinAckPacket size mismatch");
static_assert(sizeof(HeartbeatPacket) == 22, "HeartbeatPacket size mismatch");
static_assert(sizeof(InputReportPacket) == 12, "InputReportPacket size mismatch");
static_assert(sizeof(DiscoverReqPacket) <= MAX_HUB_RX_PACKET_SIZE, "DiscoverReqPacket exceeds MAX_HUB_RX_PACKET_SIZE");
static_assert(sizeof(PinAckPacket) <= MAX_HUB_RX_PACKET_SIZE, "PinAckPacket exceeds MAX_HUB_RX_PACKET_SIZE");
static_assert(sizeof(InputReportPacket) <= MAX_HUB_RX_PACKET_SIZE, "InputReportPacket exceeds MAX_HUB_RX_PACKET_SIZE");
static_assert(MAX_WIRE_PACKET_SIZE <= 250, "ESP-NOW v1 packet size exceeds 250 bytes");

inline void fillHeader(Header& hdr, MsgType type, uint8_t nodeId, uint8_t seq) {
  hdr.magic = MAGIC;
  hdr.version = PROTOCOL_VERSION;
  hdr.msgType = static_cast<uint8_t>(type);
  hdr.nodeId = nodeId;
  hdr.seq = seq;
}

inline bool isValidHeader(const uint8_t* data, size_t len) {
  if (data == nullptr || len < sizeof(Header)) {
    return false;
  }
  const auto* hdr = reinterpret_cast<const Header*>(data);
  return hdr->magic == MAGIC && hdr->version == PROTOCOL_VERSION;
}

} // namespace espnow_proto
} // namespace uniuno

#endif // ACHAEMENID_ESP_NOW_PROTOCOL_H

