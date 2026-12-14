#include "AchaemenidBLE.h"

#if defined(ESP32) && ACHAEMENID_ENABLE_BLE

#include <Utilities/logging.h>
#include <WiFi.h>
#include <esp_coexist.h>
#include <esp_err.h>
#include <cstring>

namespace uniuno {
namespace {
constexpr char kDeviceName[] = "Achaemenid";
constexpr char kServiceUuid[] = "6f7d0001-7a2b-4f5a-9c31-4a434841454d";
constexpr char kCommandCharacteristicUuid[] = "6f7d0002-7a2b-4f5a-9c31-4a434841454d";
constexpr char kDataCharacteristicUuid[] = "6f7d0003-7a2b-4f5a-9c31-4a434841454d";
constexpr size_t kMaxResponseBytes = 512U;
constexpr size_t kMaxNotificationBytes = ACHAEMENID_BLE_MAX_COMMAND_BYTES;

void preferWifiForRadioCoexistence() {
  const esp_err_t result = esp_coex_preference_set(ESP_COEX_PREFER_WIFI);
  if (result == ESP_OK) {
    INFO("[BLE] RF coexistence preference set to Wi-Fi.");
  } else {
    WARNINGF("[BLE] Could not set Wi-Fi coexistence preference (err=%d).", static_cast<int>(result));
  }
}

} // namespace

AchaemenidBLE::AchaemenidBLE() : commandCallbacks_(commandQueue_, rxTaskHandle_) {}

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
  if (!NimBLEDevice::init(kDeviceName)) {
    ERROR("[BLE] NimBLE initialization failed.");
    return false;
  }

  // Keep BLE packets compact and radio power conservative. Apply Wi-Fi priority
  // when the Wi-Fi driver starts (STA or SoftAP), not before its coexistence module exists.
  NimBLEDevice::setMTU(247);
  NimBLEDevice::setPower(0);
  NimBLEDevice::setSecurityAuth(true, false, true);
  NimBLEDevice::setSecurityIOCap(BLE_HS_IO_NO_INPUT_OUTPUT);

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

  NimBLECharacteristic* commandCharacteristic = service->createCharacteristic(
      kCommandCharacteristicUuid, NIMBLE_PROPERTY::WRITE | NIMBLE_PROPERTY::WRITE_NR | NIMBLE_PROPERTY::WRITE_ENC);
  responseCharacteristic_ = service->createCharacteristic(
      kDataCharacteristicUuid, NIMBLE_PROPERTY::READ | NIMBLE_PROPERTY::NOTIFY | NIMBLE_PROPERTY::READ_ENC);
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
  advertising->setName(kDeviceName);
  advertising->addServiceUUID(service->getUUID());
  advertising->setMinInterval(ACHAEMENID_BLE_ADV_MIN_INTERVAL);
  advertising->setMaxInterval(ACHAEMENID_BLE_ADV_MAX_INTERVAL);
  advertising->enableScanResponse(true);

  if (!advertising->start()) {
    ERROR("[BLE] Failed to start advertising.");
    return false;
  }

  started_ = true;
  INFO("[BLE] GATT transport ready; advertising as Achaemenid.");
  return true;
}

bool AchaemenidBLE::isConnected() const {
  return server_ != nullptr && server_->getConnectedCount() > 0U;
}

void AchaemenidBLE::sendResponse(const char* payload) {
  if (responseCharacteristic_ == nullptr || payload == nullptr) return;
  const size_t length = std::strlen(payload);
  if (length == 0U || length > kMaxResponseBytes) return;

  responseCharacteristic_->setValue(payload);
  if (isConnected() && length <= kMaxNotificationBytes) {
    responseCharacteristic_->notify();
  }
}

void AchaemenidBLE::broadcastState(const char* stateJson) {
  sendResponse(stateJson);
}

void AchaemenidBLE::ServerCallbacks::onConnect(NimBLEServer* server, NimBLEConnInfo& connInfo) {
  if (server != nullptr) {
    server->updateConnParams(connInfo.getConnHandle(), ACHAEMENID_BLE_CONN_MIN_INTERVAL,
                             ACHAEMENID_BLE_CONN_MAX_INTERVAL, 0, 180);
  }
}

void AchaemenidBLE::ServerCallbacks::onDisconnect(NimBLEServer*, NimBLEConnInfo&, int) {
  NimBLEDevice::startAdvertising();
}

void AchaemenidBLE::ServerCallbacks::onAuthenticationComplete(NimBLEConnInfo& connInfo) {
  NimBLEServer* server = NimBLEDevice::getServer();
  if (!connInfo.isEncrypted() && server != nullptr) {
    server->disconnect(connInfo.getConnHandle());
  }
}

void AchaemenidBLE::CommandCallbacks::onWrite(NimBLECharacteristic* characteristic, NimBLEConnInfo&) {
  if (characteristic == nullptr) return;
  const NimBLEAttValue& value = characteristic->getValue();
  const size_t length = value.length();
  if (length == 0U || length > ACHAEMENID_BLE_MAX_COMMAND_BYTES) return;

  // No parsing, logging, heap allocation or GPIO access in the BLE host task.
  if (LIKELY(queue_.push(value.data(), length))) {
    rxTaskHandle_.wake();
  }
}

} // namespace uniuno

#endif // defined(ESP32) && ACHAEMENID_ENABLE_BLE
