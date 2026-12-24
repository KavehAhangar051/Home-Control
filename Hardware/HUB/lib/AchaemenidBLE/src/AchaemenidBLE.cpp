#include "AchaemenidBLE.h"

#if defined(ESP32) && ACHAEMENID_ENABLE_BLE

#include <Arduino.h>
#include <Optimization/PsramAlloc.h>
#include <Utilities/logging.h>
#include <Utilities/modern_format.h>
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
constexpr uint8_t kMaxNotifyRetries = 6U;
constexpr uint32_t kTxChunkPaceMs = 2U;
constexpr uint32_t kTxRetryDelayMs = 4U;

void buildAdvertisedName(char* outBuf, size_t outBufSize) {
  const uint64_t chipMac = ESP.getEfuseMac();
  const unsigned int b4 = static_cast<unsigned int>((chipMac >> 32U) & 0xFFU);
  const unsigned int b5 = static_cast<unsigned int>((chipMac >> 40U) & 0xFFU);
  uniuno::fmt_util::format_bounded(outBuf, outBufSize, FMT_COMPILE("{}-{:02X}{:02X}"), kDeviceNamePrefix, b4, b5);
}

} // namespace

AchaemenidBLE::AchaemenidBLE() : serverCallbacks_(*this), commandCallbacks_(commandQueue_, rxTaskHandle_) {}

AchaemenidBLE::~AchaemenidBLE() {
  rxTaskHandle_.cancel();
  txTaskHandle_.cancel();
  psramFree(txBuf_);
  txBuf_ = nullptr;
}

void AchaemenidBLE::attachExecutor(Executor* executor, CommandHandler handler) {
  rxTaskHandle_.cancel();
  txTaskHandle_.cancel();
  commandHandler_ = handler;
  if (executor == nullptr || commandHandler_ == nullptr) return;
  rxTaskHandle_ = executor->executeRawEventDriven(&AchaemenidBLE::rxTaskThunk, this);
  txTaskHandle_ = executor->executeRawEventDriven(&AchaemenidBLE::txTaskThunk, this, TaskPriority::Background);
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

AsyncState AchaemenidBLE::txTaskThunk(void* ctx) {
  auto* self = static_cast<AchaemenidBLE*>(ctx);
  if (LIKELY(self != nullptr)) {
    self->stepTxPump();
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
  INFOF(FMT_COMPILE("[BLE] GATT transport ready; advertising as {}."), deviceName);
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

void AchaemenidBLE::finishTxTransfer() {
  txActive_.store(false, std::memory_order_release);
  txLen_ = 0U;
  txOffset_ = 0U;
  txChunkIdx_ = 0U;
  txRetriesLeft_ = 0U;
  txSingleFrame_ = false;
  if (transferStateCb_ != nullptr) {
    transferStateCb_(false);
  }
}

void AchaemenidBLE::stepTxPump() {
  if (txCancelRequested_.exchange(false, std::memory_order_acq_rel) && txActive_.load(std::memory_order_acquire)) {
    finishTxTransfer();
    return;
  }
  if (!txActive_.load(std::memory_order_acquire)) return;
  if (responseCharacteristic_ == nullptr || !isConnected() || txBuf_ == nullptr || txOffset_ >= txLen_) {
    finishTxTransfer();
    return;
  }

  bool sent = false;
  if (txSingleFrame_) {
    sent = responseCharacteristic_->notify(txBuf_, txLen_);
    if (sent) {
      finishTxTransfer();
      return;
    }
  } else {
    const size_t maxSingle = peerPayloadMax_.load(std::memory_order_acquire);
    const size_t maxChunkData = (maxSingle > kChunkHeaderSize) ? (maxSingle - kChunkHeaderSize) : 17U;
    const size_t remaining = txLen_ - txOffset_;
    const size_t chunkLen = (remaining > maxChunkData) ? maxChunkData : remaining;
    const bool isFirst = (txOffset_ == 0U);
    const bool isLast = (txOffset_ + chunkLen >= txLen_);

    uint8_t chunkBuf[ACHAEMENID_BLE_MAX_COMMAND_BYTES];
    chunkBuf[0] = kChunkMagic0;
    chunkBuf[1] = kChunkVersion;
    chunkBuf[2] = static_cast<uint8_t>((txChunkIdx_ & kChunkSeqMask) | (isFirst ? kChunkFlagStart : 0U) |
                                       (isLast ? kChunkFlagEnd : 0U));
    std::memcpy(chunkBuf + kChunkHeaderSize, txBuf_ + txOffset_, chunkLen);

    sent = responseCharacteristic_->notify(chunkBuf, kChunkHeaderSize + chunkLen);
    if (sent) {
      txOffset_ += chunkLen;
      txChunkIdx_ = static_cast<uint8_t>((txChunkIdx_ + 1U) & kChunkSeqMask);
      txRetriesLeft_ = kMaxNotifyRetries;
      if (txOffset_ >= txLen_) {
        finishTxTransfer();
        return;
      }
      if (txTaskHandle_.isValid()) {
        txTaskHandle_.scheduleAfter(kTxChunkPaceMs);
      }
      return;
    }
  }

  if (txRetriesLeft_ == 0U) {
    droppedTxCount_.fetch_add(1U, std::memory_order_relaxed);
    finishTxTransfer();
    return;
  }
  --txRetriesLeft_;
  if (txTaskHandle_.isValid()) {
    txTaskHandle_.scheduleAfter(kTxRetryDelayMs);
  }
}

void AchaemenidBLE::sendResponse(const uint8_t* payload, size_t length) {
  if (responseCharacteristic_ == nullptr || payload == nullptr || length == 0U || length > kMaxTxMessageBytes) {
    return;
  }

  if (length <= 512U) {
    responseCharacteristic_->setValue(payload, length);
  }
  if (!isConnected()) return;

  if (txCancelRequested_.exchange(false, std::memory_order_acq_rel) && txActive_.load(std::memory_order_acquire)) {
    finishTxTransfer();
  }

  const size_t maxSingle = peerPayloadMax_.load(std::memory_order_acquire);
  const bool singleFrame = (length <= maxSingle && payload[0] != kChunkMagic0);

  // Fast path: send single-frame notification immediately with zero copy and zero delay().
  if (singleFrame && !txActive_.load(std::memory_order_acquire)) {
    if (LIKELY(responseCharacteristic_->notify(payload, length))) {
      return;
    }
  }

  // Lazy-allocate TX staging buffer in PSRAM on ESP32-S3 (0 B Internal SRAM cost).
  if (txBuf_ == nullptr) {
    txBuf_ = static_cast<uint8_t*>(psramPreferMalloc(kMaxTxMessageBytes));
    if (txBuf_ == nullptr) {
      droppedTxCount_.fetch_add(1U, std::memory_order_relaxed);
      return;
    }
  }

  // Non-blocking async TX: avoid stalling Core 1 while a multi-chunk transfer is active.
  if (txActive_.load(std::memory_order_acquire)) {
    droppedTxCount_.fetch_add(1U, std::memory_order_relaxed);
    return;
  }

  std::memcpy(txBuf_, payload, length);
  txLen_ = length;
  txOffset_ = 0U;
  txChunkIdx_ = 0U;
  txRetriesLeft_ = kMaxNotifyRetries;
  txSingleFrame_ = singleFrame;
  txActive_.store(true, std::memory_order_release);
  if (transferStateCb_ != nullptr) {
    transferStateCb_(true);
  }
  if (txTaskHandle_.isValid()) {
    txTaskHandle_.wake();
  } else {
    stepTxPump();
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
  if (owner_.txActive_.load(std::memory_order_acquire)) {
    owner_.txCancelRequested_.store(true, std::memory_order_release);
    owner_.txTaskHandle_.wake();
  }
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
