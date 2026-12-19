#include "AchaemenidEspNow.h"

#if defined(ESP32) && ACHAEMENID_ENABLE_ESP_NOW

#include <Utilities/logging.h>
#include <cstring>
#include <esp_system.h>

namespace uniuno {

AchaemenidEspNow* AchaemenidEspNow::s_instance_ = nullptr;

namespace {

static constexpr uint8_t BROADCAST_MAC[6] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};

bool isZeroMac(const uint8_t mac[6]) {
  return (mac[0] | mac[1] | mac[2] | mac[3] | mac[4] | mac[5]) == 0;
}

espnow_proto::RemotePinMode toWirePinMode(uint8_t segmentType) {
  return segmentType == static_cast<uint8_t>(SegmentType::AnalogOutput)
             ? espnow_proto::PIN_MODE_ANALOG_OUTPUT
             : espnow_proto::PIN_MODE_OUTPUT;
}

} // namespace

AchaemenidEspNow::AchaemenidEspNow()
    : auxNodes_(nullptr),
      pins_(nullptr),
      executor_(nullptr),
      eventBus_(nullptr),
      rxMux_(portMUX_INITIALIZER_UNLOCKED),
      rxHead_(0),
      rxTail_(0),
      pendingCmds_{},
      knownMacs_{},
      knownValid_{},
      lastSeenMs_{},
      lastBootId_{},
      hasBootId_{},
      hubBootId_(static_cast<uint16_t>(esp_random() & 0xFFFFU)),
      txSeq_(1),
      initialized_(false),
      started_(false) {
  if (hubBootId_ == 0U) {
    hubBootId_ = 1U;
  }
}

void AchaemenidEspNow::begin(AuxNodeManager* auxNodes, PinManager* pins, Executor* executor, EventDispatcher* eventBus) {
  auxNodes_ = auxNodes;
  pins_ = pins;
  executor_ = executor;
  eventBus_ = eventBus;
  initialized_ = true;
  s_instance_ = this;

  if (executor_ != nullptr) {
    rxTaskHandle_.cancel();
    maintTaskHandle_.cancel();
    rxTaskHandle_ = executor_->executeRawEventDriven(&rxTaskThunk, this, TaskPriority::Normal);
    maintTaskHandle_ = executor_->executeRawInterval(&maintTaskThunk, this, 1000U, TaskPriority::Background);
  }
  ensureStarted();
}

AsyncState AchaemenidEspNow::rxTaskThunk(void* ctx) {
  auto* self = static_cast<AchaemenidEspNow*>(ctx);
  if (LIKELY(self != nullptr)) {
    self->processRxQueue();
  }
  return AsyncState::Pending;
}

AsyncState AchaemenidEspNow::maintTaskThunk(void* ctx) {
  auto* self = static_cast<AchaemenidEspNow*>(ctx);
  if (LIKELY(self != nullptr)) {
    self->processMaintenance();
  }
  return AsyncState::Pending;
}

#if ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(5, 0, 0)
void AchaemenidEspNow::onRecvStatic(const esp_now_recv_info_t* info, const uint8_t* data, int len) {
  if (info == nullptr) return;
  const uint8_t* srcMac = info->src_addr;
#else
void AchaemenidEspNow::onRecvStatic(const uint8_t* srcMac, const uint8_t* data, int len) {
#endif
  AchaemenidEspNow* inst = s_instance_;
  if (inst == nullptr || srcMac == nullptr || data == nullptr) return;
  if (len < static_cast<int>(sizeof(espnow_proto::Header)) ||
      len > static_cast<int>(espnow_proto::MAX_WIRE_PACKET_SIZE)) {
    return;
  }
  if (!espnow_proto::isValidHeader(data, static_cast<size_t>(len))) {
    return;
  }

  portENTER_CRITICAL(&inst->rxMux_);
  const uint8_t nextTail = static_cast<uint8_t>((inst->rxTail_ + 1U) % RX_QUEUE_CAPACITY);
  if (nextTail != inst->rxHead_) {
    RxSlot& slot = inst->rxQueue_[inst->rxTail_];
    std::memcpy(slot.srcMac, srcMac, 6);
    slot.len = static_cast<uint8_t>(len);
    std::memcpy(slot.data, data, static_cast<size_t>(len));
    inst->rxTail_ = nextTail;
  }
  portEXIT_CRITICAL(&inst->rxMux_);

  inst->rxTaskHandle_.wake();
}

wifi_interface_t AchaemenidEspNow::resolveActiveInterface() const {
  wifi_mode_t mode = WIFI_MODE_NULL;
  if (esp_wifi_get_mode(&mode) != ESP_OK) {
    return WIFI_IF_STA;
  }
  return (mode == WIFI_MODE_AP) ? WIFI_IF_AP : WIFI_IF_STA;
}

uint8_t AchaemenidEspNow::currentRadioChannel() const {
  uint8_t primary = 0;
  wifi_second_chan_t second = WIFI_SECOND_CHAN_NONE;
  if (esp_wifi_get_channel(&primary, &second) == ESP_OK && primary >= 1 && primary <= 14) {
    return primary;
  }
  return 1U;
}

bool AchaemenidEspNow::ensureStarted() {
  if (!initialized_) return false;
  if (started_) return true;

  wifi_mode_t mode = WIFI_MODE_NULL;
  if (esp_wifi_get_mode(&mode) != ESP_OK || mode == WIFI_MODE_NULL) {
    return false;
  }

  const esp_err_t initErr = esp_now_init();
  if (initErr != ESP_OK) {
    WARNINGF("[ESP-NOW] esp_now_init failed: %s (0x%x)", esp_err_to_name(initErr), static_cast<unsigned>(initErr));
    return false;
  }

  esp_now_register_recv_cb(&AchaemenidEspNow::onRecvStatic);
  started_ = true;
  ensurePeerAdded(BROADCAST_MAC);
  syncAllPeers();
  INFOF("[ESP-NOW] Hub wireless bridge active (ch=%u, iface=%s)", currentRadioChannel(),
        resolveActiveInterface() == WIFI_IF_AP ? "AP" : "STA");
  return true;
}

bool AchaemenidEspNow::ensurePeerAdded(const uint8_t mac[6]) {
  if (!started_ || mac == nullptr || isZeroMac(mac)) return false;

  const wifi_interface_t ifidx = resolveActiveInterface();
  if (esp_now_is_peer_exist(mac)) {
    esp_now_peer_info_t existing{};
    if (esp_now_get_peer(mac, &existing) == ESP_OK && existing.ifidx == ifidx && existing.channel == 0) {
      return true;
    }
    existing.channel = 0;
    existing.ifidx = ifidx;
    if (esp_now_mod_peer(&existing) == ESP_OK) {
      return true;
    }
    esp_now_del_peer(mac);
  }

  esp_now_peer_info_t peer{};
  std::memcpy(peer.peer_addr, mac, 6);
  peer.channel = 0;
  peer.ifidx = ifidx;
  peer.encrypt = false;
  const esp_err_t err = esp_now_add_peer(&peer);
  if (err != ESP_OK && err != ESP_ERR_ESPNOW_EXIST) {
    WARNINGF("[ESP-NOW] Failed adding peer %02X:%02X:%02X:%02X:%02X:%02X (err=0x%x)", mac[0], mac[1], mac[2], mac[3],
             mac[4], mac[5], static_cast<unsigned>(err));
    return false;
  }
  return true;
}

bool AchaemenidEspNow::syncAllPeers() {
  if (!ensureStarted() || auxNodes_ == nullptr) return false;

  for (int slot = 0; slot < MAX_AUX_NODES; ++slot) {
    const AuxNodeConfig* node = auxNodes_->getNodeBySlot(slot);
    if (knownValid_[slot]) {
      const bool unchanged = (node != nullptr && node->valid && std::memcmp(knownMacs_[slot], node->mac, 6) == 0);
      if (!unchanged) {
        if (esp_now_is_peer_exist(knownMacs_[slot])) {
          esp_now_del_peer(knownMacs_[slot]);
        }
        knownValid_[slot] = false;
        hasBootId_[slot] = false;
        lastSeenMs_[slot] = 0;
      }
    }
    if (node != nullptr && node->valid && !isZeroMac(node->mac)) {
      if (ensurePeerAdded(node->mac)) {
        std::memcpy(knownMacs_[slot], node->mac, 6);
        knownValid_[slot] = true;
      }
    }
  }
  return true;
}

bool AchaemenidEspNow::sendHubBeacon(const uint8_t mac[6], uint8_t nodeId) {
  if (!ensureStarted() || !ensurePeerAdded(mac)) return false;

  espnow_proto::HubBeaconPacket beacon{};
  espnow_proto::fillHeader(beacon.header, espnow_proto::MSG_HUB_BEACON, nodeId, ++txSeq_);
  beacon.channel = currentRadioChannel();
  beacon.hubFlags = 0;
  beacon.hubBootId = hubBootId_;

  const esp_err_t err = esp_now_send(mac, reinterpret_cast<const uint8_t*>(&beacon), sizeof(beacon));
  return err == ESP_OK;
}

bool AchaemenidEspNow::sendStateSync(uint8_t nodeId) {
  if (!ensureStarted() || auxNodes_ == nullptr || pins_ == nullptr || !isValidAuxNodeId(nodeId)) return false;
  const AuxNodeConfig* node = auxNodes_->getNodeById(nodeId);
  if (node == nullptr || !node->valid || !ensurePeerAdded(node->mac)) return false;

  espnow_proto::StateSyncPacket sync{};
  espnow_proto::fillHeader(sync.header, espnow_proto::MSG_STATE_SYNC, nodeId, ++txSeq_);
  sync.channel = currentRadioChannel();
  sync.itemCount = 0;

  uint64_t mask = pins_->getActiveSlotMask();
  while (mask != 0ULL) {
    const int idx = __builtin_ctzll(mask);
    mask &= (mask - 1ULL);

    SegmentConfig seg;
    if (!pins_->exportConfigSegmentAt(idx, seg) || !seg.isVirtual || seg.nodeId != nodeId) continue;
    const SegmentType segType = pins_->getSegmentTypeByPin(seg.pin);
    if (segType != SegmentType::Output && segType != SegmentType::AnalogOutput) continue;

    espnow_proto::SyncPinItem& item = sync.items[sync.itemCount++];
    item.remotePin = seg.remotePin;
    item.pinMode = static_cast<uint8_t>(toWirePinMode(static_cast<uint8_t>(segType)));
    item.state = pins_->getPinState(seg.pin) ? 1U : 0U;
    item.resolution = pins_->getPinAnalogResolution(seg.pin);
    item.analogValue = pins_->getPinAnalogValue(seg.pin);

    if (sync.itemCount >= espnow_proto::MAX_SYNC_ITEMS) {
      esp_now_send(node->mac, reinterpret_cast<const uint8_t*>(&sync), sizeof(sync));
      sync.itemCount = 0;
      espnow_proto::fillHeader(sync.header, espnow_proto::MSG_STATE_SYNC, nodeId, ++txSeq_);
    }
  }

  const size_t bytes =
      offsetof(espnow_proto::StateSyncPacket, items) + (sync.itemCount * sizeof(espnow_proto::SyncPinItem));
  return esp_now_send(node->mac, reinterpret_cast<const uint8_t*>(&sync), bytes) == ESP_OK;
}

bool AchaemenidEspNow::sendPinCommand(const VirtualPinCommandEvent& cmd) {
  if (!ensureStarted() || !isValidAuxNodeId(cmd.nodeId) || isZeroMac(cmd.mac)) return false;
  if (!ensurePeerAdded(cmd.mac)) return false;

  espnow_proto::PinCommandPacket pkt{};
  espnow_proto::fillHeader(pkt.header, espnow_proto::MSG_PIN_CMD, cmd.nodeId, ++txSeq_);
  pkt.remotePin = cmd.remotePin;
  pkt.pinMode = static_cast<uint8_t>(toWirePinMode(cmd.segmentType));
  pkt.state = cmd.state ? 1U : 0U;
  pkt.resolution = cmd.resolution;
  pkt.analogValue = cmd.analogValue;

  const esp_err_t err = esp_now_send(cmd.mac, reinterpret_cast<const uint8_t*>(&pkt), sizeof(pkt));
  enqueueCommandRetry(cmd.nodeId, cmd.mac, pkt);
  if (err != ESP_OK) {
    WARNINGF("[ESP-NOW] TX failed -> node#%u rpin=%u (err=0x%x)", cmd.nodeId, cmd.remotePin, static_cast<unsigned>(err));
    return false;
  }
  return true;
}

void AchaemenidEspNow::processRxQueue() {
  for (;;) {
    RxSlot slot{};
    bool hasItem = false;

    portENTER_CRITICAL(&rxMux_);
    if (rxHead_ != rxTail_) {
      slot = rxQueue_[rxHead_];
      rxHead_ = static_cast<uint8_t>((rxHead_ + 1U) % RX_QUEUE_CAPACITY);
      hasItem = true;
    }
    portEXIT_CRITICAL(&rxMux_);

    if (!hasItem) break;
    handlePacket(slot);
  }
}

void AchaemenidEspNow::handlePacket(const RxSlot& slot) {
  const auto* hdr = reinterpret_cast<const espnow_proto::Header*>(slot.data);
  switch (hdr->msgType) {
  case espnow_proto::MSG_DISCOVER_REQ:
    if (slot.len >= sizeof(espnow_proto::DiscoverReqPacket)) {
      handleDiscoverReq(slot, *reinterpret_cast<const espnow_proto::DiscoverReqPacket*>(slot.data));
    }
    break;
  case espnow_proto::MSG_HEARTBEAT:
    if (slot.len >= sizeof(espnow_proto::HeartbeatPacket)) {
      handleHeartbeat(slot, *reinterpret_cast<const espnow_proto::HeartbeatPacket*>(slot.data));
    }
    break;
  case espnow_proto::MSG_PIN_ACK:
    if (slot.len >= sizeof(espnow_proto::PinAckPacket)) {
      handlePinAck(slot, *reinterpret_cast<const espnow_proto::PinAckPacket*>(slot.data));
    }
    break;
  case espnow_proto::MSG_INPUT_REPORT:
    if (slot.len >= sizeof(espnow_proto::InputReportPacket)) {
      handleInputReport(slot, *reinterpret_cast<const espnow_proto::InputReportPacket*>(slot.data));
    }
    break;
  default:
    break;
  }
}

void AchaemenidEspNow::handleDiscoverReq(const RxSlot& slot, const espnow_proto::DiscoverReqPacket& req) {
  if (auxNodes_ == nullptr) return;
  const AuxNodeConfig* node = auxNodes_->findNodeByMac(slot.srcMac);
  if (node == nullptr) return;

  recordNodeActivity(node->nodeId, req.bootId, true);
  sendHubBeacon(node->mac, node->nodeId);
  sendStateSync(node->nodeId);
  INFOF("[ESP-NOW] Paired discover from node#%u (%s) ch=%u", node->nodeId, node->name, currentRadioChannel());
}

void AchaemenidEspNow::handleHeartbeat(const RxSlot& slot, const espnow_proto::HeartbeatPacket& hb) {
  if (auxNodes_ == nullptr) return;
  const AuxNodeConfig* node = auxNodes_->findNodeByMac(slot.srcMac);
  if (node == nullptr) return;

  const bool needsSync = recordNodeActivity(node->nodeId, hb.bootId, false);
  if (needsSync) {
    sendHubBeacon(node->mac, node->nodeId);
    sendStateSync(node->nodeId);
  }
}

void AchaemenidEspNow::handlePinAck(const RxSlot& slot, const espnow_proto::PinAckPacket& ack) {
  if (auxNodes_ == nullptr) return;
  const AuxNodeConfig* node = auxNodes_->findNodeByMac(slot.srcMac);
  if (node == nullptr) return;

  recordNodeActivity(node->nodeId, 0, false);
  clearPendingCommand(node->nodeId, ack.header.seq);
}

void AchaemenidEspNow::handleInputReport(const RxSlot& slot, const espnow_proto::InputReportPacket& rep) {
  if (auxNodes_ == nullptr || pins_ == nullptr || eventBus_ == nullptr) return;
  const AuxNodeConfig* node = auxNodes_->findNodeByMac(slot.srcMac);
  if (node == nullptr) return;

  recordNodeActivity(node->nodeId, 0, false);
  const int vpin = findVirtualPin(node->nodeId, rep.remotePin);
  if (vpin < 0) return;

  if (rep.isAnalog != 0U) {
    AnalogInputChange change{};
    RuleConfig rule;
    if (pins_->injectVirtualAnalogInput(vpin, rep.analogValue, change, rule) &&
        (change.valueChanged || change.thresholdChanged)) {
      eventBus_->post(PinStateChangedEvent{vpin, change.thresholdState, false, PinStateChangeOrigin::PhysicalInput,
                                           static_cast<int16_t>(change.value), change.resolution});
    }
  } else {
    unsigned long dur = 0;
    RuleConfig rule;
    const bool newState = (rep.digitalState != 0U);
    if (pins_->injectVirtualInputState(vpin, newState, dur, rule)) {
      eventBus_->post(PinStateChangedEvent{vpin, newState, false, PinStateChangeOrigin::PhysicalInput});
    }
  }
}

bool AchaemenidEspNow::recordNodeActivity(uint8_t nodeId, uint16_t bootId, bool forceBootSync) {
  if (!isValidAuxNodeId(nodeId) || auxNodes_ == nullptr) return false;
  const int idx = static_cast<int>(nodeId - 1U);
  lastSeenMs_[idx] = millis();

  bool needsSync = forceBootSync;
  const AuxNodeConfig* node = auxNodes_->getNodeById(nodeId);
  if (node != nullptr && !node->online) {
    setNodeOnlineAndNotify(nodeId, true);
    needsSync = true;
  }

  if (bootId != 0U) {
    if (!hasBootId_[idx] || lastBootId_[idx] != bootId) {
      lastBootId_[idx] = bootId;
      hasBootId_[idx] = true;
      needsSync = true;
    }
  }
  return needsSync;
}

void AchaemenidEspNow::setNodeOnlineAndNotify(uint8_t nodeId, bool online) {
  if (auxNodes_ == nullptr) return;
  if (auxNodes_->setNodeOnline(nodeId, online) && eventBus_ != nullptr) {
    INFOF("[ESP-NOW] Aux Node #%u is now %s", nodeId, online ? "ONLINE" : "OFFLINE");
    eventBus_->post(StateSyncRequestEvent{});
  }
}

void AchaemenidEspNow::enqueueCommandRetry(uint8_t nodeId, const uint8_t mac[6],
                                           const espnow_proto::PinCommandPacket& pkt) {
  int freeSlot = -1;
  for (size_t i = 0; i < MAX_PENDING_CMDS; ++i) {
    PendingCmd& slot = pendingCmds_[i];
    if (slot.active && slot.nodeId == nodeId && slot.pkt.remotePin == pkt.remotePin) {
      freeSlot = static_cast<int>(i);
      break;
    }
    if (!slot.active && freeSlot < 0) {
      freeSlot = static_cast<int>(i);
    }
  }
  if (freeSlot < 0) freeSlot = 0;

  PendingCmd& target = pendingCmds_[freeSlot];
  target.active = true;
  target.nodeId = nodeId;
  target.seq = pkt.header.seq;
  target.retriesLeft = CMD_MAX_RETRIES;
  std::memcpy(target.mac, mac, 6);
  target.lastSentMs = millis();
  target.pkt = pkt;
}

void AchaemenidEspNow::clearPendingCommand(uint8_t nodeId, uint8_t seq) {
  for (size_t i = 0; i < MAX_PENDING_CMDS; ++i) {
    if (pendingCmds_[i].active && pendingCmds_[i].nodeId == nodeId && pendingCmds_[i].seq == seq) {
      pendingCmds_[i].active = false;
    }
  }
}

int AchaemenidEspNow::findVirtualPin(uint8_t nodeId, uint8_t remotePin) const {
  if (pins_ == nullptr) return -1;
  uint64_t mask = pins_->getActiveSlotMask();
  while (mask != 0ULL) {
    const int idx = __builtin_ctzll(mask);
    mask &= (mask - 1ULL);
    SegmentConfig seg;
    if (pins_->exportConfigSegmentAt(idx, seg) && seg.isVirtual && seg.nodeId == nodeId &&
        seg.remotePin == remotePin) {
      return seg.pin;
    }
  }
  return -1;
}

void AchaemenidEspNow::processMaintenance() {
  if (!ensureStarted()) return;

  const uint32_t now = millis();
  for (size_t i = 0; i < MAX_PENDING_CMDS; ++i) {
    PendingCmd& cmd = pendingCmds_[i];
    if (!cmd.active) continue;
    if (static_cast<uint32_t>(now - cmd.lastSentMs) < CMD_RETRY_INTERVAL_MS) continue;

    if (cmd.retriesLeft == 0U) {
      cmd.active = false;
      continue;
    }
    --cmd.retriesLeft;
    cmd.lastSentMs = now;
    ensurePeerAdded(cmd.mac);
    esp_now_send(cmd.mac, reinterpret_cast<const uint8_t*>(&cmd.pkt), sizeof(cmd.pkt));
  }

  if (auxNodes_ == nullptr) return;
  for (int slot = 0; slot < MAX_AUX_NODES; ++slot) {
    const AuxNodeConfig* node = auxNodes_->getNodeBySlot(slot);
    if (node == nullptr || !node->valid || !node->online || !isValidAuxNodeId(node->nodeId)) continue;
    const uint32_t lastSeen = lastSeenMs_[node->nodeId - 1U];
    if (static_cast<uint32_t>(now - lastSeen) >= NODE_OFFLINE_TIMEOUT_MS) {
      setNodeOnlineAndNotify(node->nodeId, false);
    }
  }
}

} // namespace uniuno

#endif // defined(ESP32) && ACHAEMENID_ENABLE_ESP_NOW
