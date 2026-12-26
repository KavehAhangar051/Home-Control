#ifndef GLOBALS_H
#define GLOBALS_H

#include <ProjectConfig.h>
#include <INetworkManager.h>
#include <PinManager.h>
#include <AuxNodeManager.h>
#include <HwModuleManager.h>
#include <AchaemenidMQTT.h>
#include <Timer/Timer.h>
#include <Events/EventDispatcher.h>
#include <Core/Async/Executor.h>
#include "LightingEffectManager.h"
// Forward declarations
namespace uniuno {
class AchaemenidWebSocketClient;
class AchaemenidWebSocketServer;
#if defined(ESP32) && ACHAEMENID_ENABLE_BLE
class AchaemenidBLE;
#endif
#if defined(ESP32) && ACHAEMENID_ENABLE_ESP_NOW
class AchaemenidEspNow;
#endif
namespace bus {
class BusEngine;
}
class MqttCommandDispatcher;
class ISegmentStorage;
class IAuxNodeStorage;
class IHwModuleStorage;
class NvsBusStorage;
} // namespace uniuno
class BootManager;
class RuleEngine;

// =============================================
// Configuration
// =============================================
extern const char* WIFI_SSID;
extern const char* WIFI_PASSWORD;

// =============================================
// Global Objects
// =============================================
extern uniuno::INetworkManager* network;
extern String rawConfigPayload;
extern PinManager pinManager;
extern AuxNodeManager auxNodeManager;
extern HwModuleManager hwModuleManager;
extern uniuno::AchaemenidMQTT mqttClient;
extern uniuno::Timer* appTimer;
extern uniuno::EventDispatcher eventBus;
extern uniuno::Executor executor;
extern uniuno::AchaemenidWebSocketClient* wsClient;
extern uniuno::AchaemenidWebSocketServer* wsServer;
#if defined(ESP32) && ACHAEMENID_ENABLE_BLE
extern uniuno::AchaemenidBLE* bleServer;
#endif
#if defined(ESP32) && ACHAEMENID_ENABLE_ESP_NOW
extern uniuno::AchaemenidEspNow* espNow;
#endif
extern uniuno::MqttCommandDispatcher* mqttDispatcher;
extern RuleEngine* ruleEngine;
extern BootManager* bootManager;
extern uniuno::LightingEffectManager lightingEffects;
extern uniuno::ISegmentStorage* segmentStorage;
extern uniuno::IAuxNodeStorage* auxNodeStorage;
extern uniuno::IHwModuleStorage* hwModuleStorage;
extern uniuno::bus::BusEngine* busEngine;
extern uniuno::NvsBusStorage* busStorage;

// =============================================
// State Variables
// =============================================
extern bool configLoaded;
extern bool configFetchStarted;
extern bool ntpSynced;
extern bool isDashboardOnline;
extern uniuno::TimerHandle dashboardTimeoutTimer;

#endif // GLOBALS_H
