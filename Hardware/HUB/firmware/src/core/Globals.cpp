#include "Globals.h"

// =============================================
// Configuration
// =============================================
const char* WIFI_SSID = "-";
const char* WIFI_PASSWORD = "85208520";

// =============================================
// Global Objects
// =============================================
uniuno::INetworkManager* network = nullptr;
String rawConfigPayload = "";
PinManager pinManager;
AuxNodeManager auxNodeManager;
HwModuleManager hwModuleManager;
uniuno::AchaemenidMQTT mqttClient;
uniuno::Timer* appTimer = nullptr;
uniuno::EventDispatcher eventBus;
uniuno::Executor executor;
uniuno::AchaemenidWebSocketClient* wsClient = nullptr;
uniuno::AchaemenidWebSocketServer* wsServer = nullptr;
#if defined(ESP32) && ACHAEMENID_ENABLE_BLE
uniuno::AchaemenidBLE* bleServer = nullptr;
#endif
#if defined(ESP32) && ACHAEMENID_ENABLE_ESP_NOW
uniuno::AchaemenidEspNow* espNow = nullptr;
#endif
uniuno::MqttCommandDispatcher* mqttDispatcher = nullptr;
RuleEngine* ruleEngine = nullptr;
BootManager* bootManager = nullptr;
uniuno::LightingEffectManager lightingEffects;
uniuno::ISegmentStorage* segmentStorage = nullptr;
uniuno::IAuxNodeStorage* auxNodeStorage = nullptr;
uniuno::IHwModuleStorage* hwModuleStorage = nullptr;
uniuno::bus::BusEngine* busEngine = nullptr;
uniuno::NvsBusStorage* busStorage = nullptr;

// =============================================
// State Variables
// =============================================
bool configLoaded = false;
bool configFetchStarted = false;
bool ntpSynced = false;
bool isDashboardOnline = true;
uniuno::TimerHandle dashboardTimeoutTimer;
