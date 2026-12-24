#include <Arduino.h>
#include <EEPROM.h>
#include <ESP8266WiFi.h>
#include <cstring>

extern "C" {
#include <espnow.h>
#include <user_interface.h>
}

#include <AchaemenidEspNowProtocol.h>
#include <Utilities/modern_format.h>

namespace {

using namespace uniuno::espnow_proto;

static constexpr uint8_t FW_MAJOR = 1;
static constexpr uint8_t FW_MINOR = 0;
static constexpr uint8_t MAX_WIFI_CHANNEL = 13;
static constexpr uint32_t SCAN_DWELL_MS = 130;
static constexpr uint32_t DISCOVERY_RETRY_GAP_MS = 800;
static constexpr uint32_t HEARTBEAT_INTERVAL_MS = 5000;
static constexpr uint8_t MAX_MISSED_HEARTBEATS = 3;

static constexpr uint16_t EEPROM_MAGIC = 0x4148U;
static constexpr size_t EEPROM_SIZE = 16;

struct PersistedChannel {
  uint16_t magic;
  uint8_t channel;
  uint8_t checksum;
};

static uint8_t BROADCAST_MAC[6] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};

static constexpr uint8_t RX_QUEUE_SIZE = 8;
struct RxItem {
  uint8_t srcMac[6];
  uint8_t len;
  uint8_t data[MAX_WIRE_PACKET_SIZE];
};

volatile uint8_t s_rxHead = 0;
volatile uint8_t s_rxTail = 0;
RxItem s_rxQueue[RX_QUEUE_SIZE];

volatile bool s_sendDone = false;
volatile uint8_t s_lastSendStatus = 1;

enum class LinkState : uint8_t {
  ScanningCached = 0,
  ScanningSweep = 1,
  Paired = 2,
};

LinkState s_linkState = LinkState::ScanningSweep;
bool s_serialEnabled = true;
bool s_scanCooldown = false;
uint8_t s_nodeId = 0;
uint8_t s_hubMac[6] = {};
uint8_t s_activeChannel = 1;
uint8_t s_scanChannel = 1;
uint8_t s_cachedChannel = 0;
uint16_t s_bootId = 1;
uint8_t s_seq = 1;
uint8_t s_missedHeartbeats = 0;
uint32_t s_lastScanStepMs = 0;
uint32_t s_lastHeartbeatMs = 0;
uint32_t s_activePinMask = 0;
uint32_t s_highPinMask = 0;

bool isValidEsp01Pin(uint8_t pin) {
  return pin == 0 || pin == 2 || pin == 1 || pin == 3;
}

void logLine(const char* msg) {
  if (s_serialEnabled) {
    Serial.println(msg);
  }
}

uint8_t loadSavedChannel() {
  EEPROM.begin(EEPROM_SIZE);
  PersistedChannel stored{};
  EEPROM.get(0, stored);
  if (stored.magic == EEPROM_MAGIC && stored.channel >= 1 && stored.channel <= MAX_WIFI_CHANNEL &&
      stored.checksum == static_cast<uint8_t>(stored.channel ^ 0xA5U)) {
    return stored.channel;
  }
  return 0;
}

void saveChannelIfChanged(uint8_t channel) {
  if (channel < 1 || channel > MAX_WIFI_CHANNEL || channel == s_cachedChannel) {
    return;
  }
  PersistedChannel stored{EEPROM_MAGIC, channel, static_cast<uint8_t>(channel ^ 0xA5U)};
  EEPROM.put(0, stored);
  if (EEPROM.commit()) {
    s_cachedChannel = channel;
  }
}

void setRadioChannel(uint8_t channel) {
  if (channel < 1 || channel > MAX_WIFI_CHANNEL) {
    channel = 1;
  }
  s_activeChannel = channel;
  wifi_set_channel(channel);
  if (esp_now_is_peer_exist(BROADCAST_MAC)) {
    esp_now_del_peer(BROADCAST_MAC);
  }
  esp_now_add_peer(BROADCAST_MAC, ESP_NOW_ROLE_COMBO, channel, nullptr, 0);
}

void sendDiscoverReq() {
  DiscoverReqPacket req{};
  fillHeader(req.header, MSG_DISCOVER_REQ, s_nodeId, ++s_seq);
  req.chipCode = CHIP_ESP8266_01;
  req.fwMajor = FW_MAJOR;
  req.fwMinor = FW_MINOR;
  req.currentChannel = s_activeChannel;
  req.bootId = s_bootId;
  esp_now_send(BROADCAST_MAC, reinterpret_cast<uint8_t*>(&req), sizeof(req));
}

void bindHubPeer(const uint8_t mac[6], uint8_t channel) {
  std::memcpy(s_hubMac, mac, 6);
  setRadioChannel(channel);
  if (esp_now_is_peer_exist(s_hubMac)) {
    esp_now_del_peer(s_hubMac);
  }
  esp_now_add_peer(s_hubMac, ESP_NOW_ROLE_COMBO, s_activeChannel, nullptr, 0);
  saveChannelIfChanged(s_activeChannel);
  s_linkState = LinkState::Paired;
  s_missedHeartbeats = 0;
  s_sendDone = false;
  s_lastHeartbeatMs = millis();
}

AckStatus applyRemoteOutputPin(uint8_t pin, uint8_t pinModeCode, uint8_t state, uint16_t analogVal) {
  if (!isValidEsp01Pin(pin)) {
    return ACK_INVALID_PIN;
  }
  if (pinModeCode != PIN_MODE_OUTPUT && pinModeCode != PIN_MODE_ANALOG_OUTPUT) {
    return ACK_UNSUPPORTED_MODE;
  }

  // Release UART0 TX/RX pins cleanly only when a segment explicitly uses GPIO1 or GPIO3.
  if ((pin == 1 || pin == 3) && s_serialEnabled) {
    Serial.flush();
    Serial.end();
    s_serialEnabled = false;
  }

  const uint32_t bit = (1UL << pin);
  if ((s_activePinMask & bit) == 0U) {
    pinMode(pin, OUTPUT);
    s_activePinMask |= bit;
  }

  bool isHigh = (state != 0U);
  if (pinModeCode == PIN_MODE_ANALOG_OUTPUT && analogVal > 0 && state == 0U) {
    isHigh = true;
  }
  digitalWrite(pin, isHigh ? HIGH : LOW);

  if (isHigh) {
    s_highPinMask |= bit;
  } else {
    s_highPinMask &= ~bit;
  }
  return ACK_OK;
}

void sendPinAck(uint8_t seq, uint8_t pin, bool state, int16_t analogVal, AckStatus status) {
  if (s_linkState != LinkState::Paired) return;
  PinAckPacket ack{};
  fillHeader(ack.header, MSG_PIN_ACK, s_nodeId, seq);
  ack.remotePin = pin;
  ack.appliedState = state ? 1U : 0U;
  ack.status = static_cast<uint8_t>(status);
  ack.analogValue = analogVal;
  esp_now_send(s_hubMac, reinterpret_cast<uint8_t*>(&ack), sizeof(ack));
}

void sendHeartbeat() {
  if (s_linkState != LinkState::Paired) return;
  HeartbeatPacket hb{};
  fillHeader(hb.header, MSG_HEARTBEAT, s_nodeId, ++s_seq);
  hb.chipCode = CHIP_ESP8266_01;
  hb.channel = s_activeChannel;
  hb.bootId = s_bootId;
  hb.uptimeSec = millis() / 1000UL;
  hb.activePinMask = s_activePinMask;
  hb.highPinMask = s_highPinMask;
  s_sendDone = false;
  esp_now_send(s_hubMac, reinterpret_cast<uint8_t*>(&hb), sizeof(hb));
}

void onEspNowRecv(uint8_t* macAddr, uint8_t* data, uint8_t len) {
  if (macAddr == nullptr || data == nullptr) return;
  if (len < sizeof(Header) || len > MAX_WIRE_PACKET_SIZE || !isValidHeader(data, len)) return;

  const uint8_t nextTail = static_cast<uint8_t>((s_rxTail + 1U) % RX_QUEUE_SIZE);
  if (nextTail == s_rxHead) return;

  RxItem& slot = s_rxQueue[s_rxTail];
  std::memcpy(slot.srcMac, macAddr, 6);
  slot.len = len;
  std::memcpy(slot.data, data, len);
  s_rxTail = nextTail;
}

void onEspNowSend(uint8_t*, uint8_t sendStatus) {
  s_lastSendStatus = sendStatus;
  s_sendDone = true;
}

void handlePacket(const RxItem& item) {
  const auto* hdr = reinterpret_cast<const Header*>(item.data);

  if (hdr->msgType == MSG_HUB_BEACON && item.len >= sizeof(HubBeaconPacket)) {
    const auto* beacon = reinterpret_cast<const HubBeaconPacket*>(item.data);
    s_nodeId = beacon->header.nodeId;
    const uint8_t targetCh = (beacon->channel >= 1 && beacon->channel <= MAX_WIFI_CHANNEL) ? beacon->channel : s_activeChannel;
    bindHubPeer(item.srcMac, targetCh);
    sendHeartbeat();
    if (s_serialEnabled) {
      Serial.print(::fmt::format(FMT_STRING("[ESP8266-01] Paired with Hub (node#{:d}, ch={:d})\n"),
                                 s_nodeId, s_activeChannel)
                       .c_str());
    }
    return;
  }

  if (hdr->msgType == MSG_STATE_SYNC && item.len >= offsetof(StateSyncPacket, items)) {
    const auto* sync = reinterpret_cast<const StateSyncPacket*>(item.data);
    if (s_nodeId == 0 || sync->header.nodeId == s_nodeId) {
      s_nodeId = sync->header.nodeId;
      if (s_linkState != LinkState::Paired) {
        const uint8_t ch = (sync->channel >= 1 && sync->channel <= MAX_WIFI_CHANNEL) ? sync->channel : s_activeChannel;
        bindHubPeer(item.srcMac, ch);
      }
      const uint8_t count = sync->itemCount <= MAX_SYNC_ITEMS ? sync->itemCount : static_cast<uint8_t>(MAX_SYNC_ITEMS);
      for (uint8_t i = 0; i < count; ++i) {
        const SyncPinItem& pinItem = sync->items[i];
        applyRemoteOutputPin(pinItem.remotePin, pinItem.pinMode, pinItem.state,
                             static_cast<uint16_t>(pinItem.analogValue));
      }
      s_missedHeartbeats = 0;
    }
    return;
  }

  if (hdr->msgType == MSG_PIN_CMD && item.len >= sizeof(PinCommandPacket)) {
    const auto* cmd = reinterpret_cast<const PinCommandPacket*>(item.data);
    if (s_linkState == LinkState::Paired && std::memcmp(item.srcMac, s_hubMac, 6) != 0) {
      return;
    }
    const AckStatus status = applyRemoteOutputPin(cmd->remotePin, cmd->pinMode, cmd->state,
                                                  static_cast<uint16_t>(cmd->analogValue));
    const bool actualState = (cmd->remotePin < 32 && ((s_highPinMask & (1UL << cmd->remotePin)) != 0U));
    sendPinAck(cmd->header.seq, cmd->remotePin, actualState, cmd->analogValue, status);
    s_missedHeartbeats = 0;
  }
}

void drainRxQueue() {
  while (s_rxHead != s_rxTail) {
    RxItem item{};
    noInterrupts();
    const uint8_t head = s_rxHead;
    item = s_rxQueue[head];
    s_rxHead = static_cast<uint8_t>((head + 1U) % RX_QUEUE_SIZE);
    interrupts();
    handlePacket(item);
  }
}

void startChannelScan() {
  s_linkState = (s_cachedChannel >= 1 && s_cachedChannel <= MAX_WIFI_CHANNEL) ? LinkState::ScanningCached
                                                                              : LinkState::ScanningSweep;
  s_scanChannel = (s_linkState == LinkState::ScanningCached) ? s_cachedChannel : 1;
  s_scanCooldown = false;
  setRadioChannel(s_scanChannel);
  sendDiscoverReq();
  s_lastScanStepMs = millis();
}

} // namespace

void setup() {
  Serial.begin(115200);
  delay(80);

  WiFi.persistent(false);
  WiFi.mode(WIFI_STA);
  WiFi.disconnect(false);
  WiFi.setSleepMode(WIFI_NONE_SLEEP);

  s_bootId = static_cast<uint16_t>((ESP.getCycleCount() ^ ESP.getChipId()) & 0xFFFFU);
  if (s_bootId == 0U) s_bootId = 1U;

  s_cachedChannel = loadSavedChannel();

  if (esp_now_init() != 0) {
    logLine("[ESP8266-01] esp_now_init failed, restarting...");
    delay(1500);
    ESP.restart();
  }
  esp_now_set_self_role(ESP_NOW_ROLE_COMBO);
  esp_now_register_recv_cb(onEspNowRecv);
  esp_now_register_send_cb(onEspNowSend);

  if (s_serialEnabled) {
    Serial.print(::fmt::format(FMT_STRING("\n[ESP8266-01] Ready | MAC={} | cachedCh={:d}\n"),
                               WiFi.macAddress().c_str(), s_cachedChannel)
                     .c_str());
  }
  startChannelScan();
}

void loop() {
  drainRxQueue();
  const uint32_t now = millis();

  if (s_linkState != LinkState::Paired) {
    const uint32_t waitMs = s_scanCooldown ? DISCOVERY_RETRY_GAP_MS : SCAN_DWELL_MS;
    if (now - s_lastScanStepMs >= waitMs) {
      if (s_scanCooldown) {
        s_scanCooldown = false;
        s_scanChannel = 1;
      } else if (s_linkState == LinkState::ScanningCached) {
        s_linkState = LinkState::ScanningSweep;
        s_scanChannel = 1;
      } else {
        ++s_scanChannel;
        if (s_scanChannel > MAX_WIFI_CHANNEL) {
          s_scanChannel = 1;
          s_scanCooldown = true;
          s_lastScanStepMs = now;
          setRadioChannel(1);
          return;
        }
      }
      setRadioChannel(s_scanChannel);
      sendDiscoverReq();
      s_lastScanStepMs = now;
    }
    return;
  }

  if (s_sendDone) {
    s_sendDone = false;
    if (s_lastSendStatus == 0U) {
      s_missedHeartbeats = 0;
    } else {
      ++s_missedHeartbeats;
      if (s_missedHeartbeats >= MAX_MISSED_HEARTBEATS) {
        logLine("[ESP8266-01] Hub unreachable on current channel; rescanning...");
        startChannelScan();
        return;
      }
    }
  }

  if (now - s_lastHeartbeatMs >= HEARTBEAT_INTERVAL_MS) {
    s_lastHeartbeatMs = now;
    sendHeartbeat();
  }
}
