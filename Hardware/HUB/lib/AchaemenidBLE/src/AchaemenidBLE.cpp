#include "AchaemenidBLE.h"

#if defined(ESP32) && ACHAEMENID_ENABLE_BLE

#include <Arduino.h>
#include <Utilities/logging.h>
#include <WiFi.h>
#include <esp_coexist.h>
#include <esp_err.h>
#include <cstdio>
#include <cstring>

namespace uniuno {
namespace {
constexpr char kDeviceNamePrefix[] = "Achaemenid";
constexpr char kServiceUuid[] = "6f7d0001-7a2b-4f5a-9c31-4a434841454d";
constexpr char kCommandCharacteristicUuid[] = "6f7d0002-7a2b-4f5a-9c31-4a434841454d";
constexpr char kDataCharacteristicUuid[] = "6f7d0003-7a2b-4f5a-9c31-4a434841454d";
constexpr size_t kMinAttPayloadBytes = 20U;
constexpr size_t kMaxTxMessageBytes = ACHAEMENID_STATE_SYNC_BUF_SIZE;
constexpr size_t kMaxNotifyRetries = 3U;

void buildAdvertisedName(char* outBuf, size_t outBufSize) {
  const uint64_t chipMac = ESP.getEfuseMac();
  const unsigned int b4 = static_cast<unsigned int>((chipMac >> 32U) & 0xFFU);
  const unsigned int b5 = static_cast<unsigned int>((chipMac >> 40U) & 0xFFU);
  std::snprintf(outBuf, outBufSize, "%s-%02X%02X", kDeviceNamePrefix, b4, b5);
}

void preferWifiForRadioCoexistence() {
  const esp_err_t result = esp_coex_preference_set(ESP_COEX_PREFER_WIFI);
  if (result == ESP_OK) {
    INFO("[BLE] RF coexistence preference set to Wi-Fi.");
  } else {
    WARNINGF("[BLE] Could not set Wi-Fi coexistence preference (err=%d).", static_cast<int>(result));
  }
}

} // namespace

AchaemenidBLE::AchaemenidBLE() : serverCallbacks_(*this), commandCallbacks_(commandQueue_, rxTaskHandle_) {}

AchaemenidBLE::~AchaemenidBLE() {
  rxTaskHandle_.cancel();
}

void AchaemenidBLE::attachExecutor(Executor* executor, CommandHandler handler) {
  rxTaskHandle_.cancel();
  commandHandler_ = handler;
  if (executor == nullptr || commandHandler_ == nullptr) return;
  rxTaskHandle_ = executor->executeRawEventDriven(&AchaemenidBLE::rxTaskThunk, this);
  if (commandQueue_.hasPending()) {
    rxTaskHandle_.wake();
  }
}

AsyncState AchaemenidBLE::rxTaskThunk(void* ctx) {
  auto* self = static_cast<AchaemenidBLE*>(ctx);
  if (LIKELY(self != nullptr && self->commandHandler_ != nullptr)) {
    self->commandQueue_.drain(self->commandHandler_, 2U);
    if (UNLIKELY(self->commandQueue_.hasPending())) {
      self->rxTaskHandle_.wake();
    }
  }
  return AsyncState::Pending;
}

bool AchaemenidBLE::begin() {
  if (started_) return true;

  char deviceName[24];
  buildAdvertisedName(deviceName, sizeof(deviceName));

  if (!NimBLEDevice::init(deviceName)) {
    ERROR("[BLE] NimBLE initialization failed.");
    return false;
  }

  // Keep BLE packets compact and radio power conservative. Apply Wi-Fi priority
  // when the Wi-Fi driver starts (STA or SoftAP), not before its coexistence module exists.
  NimBLEDevice::setMTU(247);
  NimBLEDevice::setPower(0);
  // Open GATT access (no mandatory bonding/encryption) so Android/iOS Capacitor apps connect reliably.
  NimBLEDevice::setSecurityAuth(false, false, false);

  static bool wifiCoexEventsRegistered = false;
  if (!wifiCoexEventsRegistered) {
    WiFi.onEvent([](WiFiEvent_t, WiFiEventInfo_t) { preferWifiForRadioCoexistence(); }, ARDUINO_EVENT_WIFI_STA_START);
    WiFi.onEvent([](WiFiEvent_t, WiFiEventInfo_t) { preferWifiForRadioCoexistence(); }, ARDUINO_EVENT_WIFI_AP_START);
    wifiCoexEventsRegistered = true;
  }
  if (WiFi.getMode() != WIFI_OFF) {
    preferWifiForRadioCoexistence();
  }

  server_ = NimBLEDevice::createServer();
  if (server_ == nullptr) {
    ERROR("[BLE] Failed to create GATT server.");
    return false;
  }
  server_->setCallbacks(&serverCallbacks_, false);

  NimBLEService* service = server_->createService(kServiceUuid);
  if (service == nullptr) {
    ERROR("[BLE] Failed to create GATT service.");
    return false;
  }

  NimBLECharacteristic* commandCharacteristic =
      service->createCharacteristic(kCommandCharacteristicUuid, NIMBLE_PROPERTY::WRITE | NIMBLE_PROPERTY::WRITE_NR);
  responseCharacteristic_ =
      service->createCharacteristic(kDataCharacteristicUuid, NIMBLE_PROPERTY::READ | NIMBLE_PROPERTY::NOTIFY);
  if (commandCharacteristic == nullptr || responseCharacteristic_ == nullptr) {
    ERROR("[BLE] Failed to create GATT characteristics.");
    return false;
  }

  commandCharacteristic->setCallbacks(&commandCallbacks_);
  responseCharacteristic_->setValue("{\"type\":\"ble_ready\"}");
  service->start();

  NimBLEAdvertising* advertising = NimBLEDevice::getAdvertising();
  if (advertising == nullptr) {
    ERROR("[BLE] Advertising interface unavailable.");
    return false;
  }
  advertising->setName(deviceName);
  advertising->addServiceUUID(service->getUUID());
  advertising->setMinInterval(ACHAEMENID_BLE_ADV_MIN_INTERVAL);
  advertising->setMaxInterval(ACHAEMENID_BLE_ADV_MAX_INTERVAL);
  advertising->enableScanResponse(true);

  if (!advertising->start()) {
    ERROR("[BLE] Failed to start advertising.");
    return false;
  }

  started_ = true;
  INFOF("[BLE] GATT transport ready; advertising as %s.", deviceName);
  return true;
}

bool AchaemenidBLE::isConnected() const {
  return server_ != nullptr && server_->getConnectedCount() > 0U;
}

void AchaemenidBLE::updatePeerPayloadMax(uint16_t mtu) {
  size_t payloadMax = (mtu > 3U) ? static_cast<size_t>(mtu - 3U) : kMinAttPayloadBytes;
  if (payloadMax < kMinAttPayloadBytes) payloadMax = kMinAttPayloadBytes;
  if (payloadMax > ACHAEMENID_BLE_MAX_COMMAND_BYTES) payloadMax = ACHAEMENID_BLE_MAX_COMMAND_BYTES;
  peerPayloadMax_.store(payloadMax, std::memory_order_release);
}

void AchaemenidBLE::sendResponse(const char* payload) {
  if (payload == nullptr) return;
  sendResponse(reinterpret_cast<const uint8_t*>(payload), std::strlen(payload));
}

void AchaemenidBLE::sendResponse(const uint8_t* payload, size_t length) {
  if (responseCharacteristic_ == nullptr || payload == nullptr || length == 0U || length > kMaxTxMessageBytes) {
    return;
  }

  if (length <= 512U) {
    responseCharacteristic_->setValue(payload, length);
  }
  if (!isConnected()) return;

  const size_t maxSingle = peerPayloadMax_.load(std::memory_order_acquire);
  if (length <= maxSingle && payload[0] != kChunkMagic0) {
    responseCharacteristic_->notify(payload, length);
    return;
  }

  // Chunk payloads exceeding negotiated ATT payload so full state_sync JSON arrives intact.
  const size_t maxChunkData = (maxSingle > kChunkHeaderSize) ? (maxSingle - kChunkHeaderSize) : 17U;
  uint8_t chunkBuf[ACHAEMENID_BLE_MAX_COMMAND_BYTES];
  size_t offset = 0U;
  uint8_t chunkIdx = 0U;

  while (offset < length) {
    const size_t remaining = length - offset;
    const size_t chunkLen = (remaining > maxChunkData) ? maxChunkData : remaining;
    const bool isFirst = (offset == 0U);
    const bool isLast = (offset + chunkLen >= length);

    chunkBuf[0] = kChunkMagic0;
    chunkBuf[1] = kChunkVersion;
    chunkBuf[2] = static_cast<uint8_t>((chunkIdx & kChunkSeqMask) | (isFirst ? kChunkFlagStart : 0U) |
                                       (isLast ? kChunkFlagEnd : 0U));
    std::memcpy(chunkBuf + kChunkHeaderSize, payload + offset, chunkLen);

    bool sent = responseCharacteristic_->notify(chunkBuf, kChunkHeaderSize + chunkLen);
    for (size_t retry = 0U; !sent && retry < kMaxNotifyRetries; ++retry) {
      delay(2);
      sent = responseCharacteristic_->notify(chunkBuf, kChunkHeaderSize + chunkLen);
    }
    if (!sent) break;

    offset += chunkLen;
    chunkIdx = static_cast<uint8_t>((chunkIdx + 1U) & kChunkSeqMask);
  }
}

void AchaemenidBLE::broadcastState(const char* stateJson) {
  sendResponse(stateJson);
}

void AchaemenidBLE::ServerCallbacks::onConnect(NimBLEServer* server, NimBLEConnInfo& connInfo) {
  owner_.updatePeerPayloadMax(connInfo.getMTU());
  if (server != nullptr) {
    server->updateConnParams(connInfo.getConnHandle(), ACHAEMENID_BLE_CONN_MIN_INTERVAL,
                             ACHAEMENID_BLE_CONN_MAX_INTERVAL, 0, 180);
  }
}

void AchaemenidBLE::ServerCallbacks::onDisconnect(NimBLEServer*, NimBLEConnInfo&, int) {
  owner_.peerPayloadMax_.store(kMinAttPayloadBytes, std::memory_order_release);
  owner_.commandCallbacks_.resetReassembly();
  NimBLEDevice::startAdvertising();
}

void AchaemenidBLE::ServerCallbacks::onMTUChange(uint16_t mtu, NimBLEConnInfo&) {
  owner_.updatePeerPayloadMax(mtu);
}

void AchaemenidBLE::CommandCallbacks::resetReassembly() {
  reasmLen_ = 0U;
  reasmNextSeq_ = 0U;
  reasmActive_ = false;
}

void AchaemenidBLE::CommandCallbacks::onWrite(NimBLECharacteristic* characteristic, NimBLEConnInfo&) {
  if (characteristic == nullptr) return;
  const NimBLEAttValue& value = characteristic->getValue();
  const size_t length = value.length();
  const uint8_t* data = value.data();
  if (data == nullptr || length == 0U) return;

  // No parsing, logging, heap allocation or GPIO access in the BLE host task.
  if (length >= (kChunkHeaderSize + 1U) && data[0] == kChunkMagic0 && data[1] == kChunkVersion) {
    const uint8_t flags = data[2];
    const uint8_t seq = static_cast<uint8_t>(flags & kChunkSeqMask);
    const size_t sliceLen = length - kChunkHeaderSize;

    if ((flags & kChunkFlagStart) != 0U) {
      reasmLen_ = 0U;
      reasmNextSeq_ = 0U;
      reasmActive_ = true;
    }
    if (!reasmActive_ || seq != reasmNextSeq_ || (reasmLen_ + sliceLen) > kMaxRxMessageBytes) {
      resetReassembly();
      return;
    }

    std::memcpy(reasmBuf_ + reasmLen_, data + kChunkHeaderSize, sliceLen);
    reasmLen_ += sliceLen;
    reasmNextSeq_ = static_cast<uint8_t>((reasmNextSeq_ + 1U) & kChunkSeqMask);

    if ((flags & kChunkFlagEnd) != 0U) {
      const size_t assembledLen = reasmLen_;
      reasmActive_ = false;
      reasmLen_ = 0U;
      if (assembledLen > 0U && LIKELY(queue_.push(reasmBuf_, assembledLen))) {
        rxTaskHandle_.wake();
      }
    }
    return;
  }

  if (length > ACHAEMENID_BLE_MAX_COMMAND_BYTES) return;
  if (LIKELY(queue_.push(data, length))) {
    rxTaskHandle_.wake();
  }
}

} // namespace uniuno

#endif // defined(ESP32) && ACHAEMENID_ENABLE_BLE
