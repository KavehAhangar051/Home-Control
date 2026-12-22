#ifndef SYSTEM_SETUP_H
#define SYSTEM_SETUP_H

#include <ProjectConfig.h>
#include <cstdint>

void setupErrorHandler();
void setupWatchdog(uint32_t timeoutSec = 15);
void pollWatchdogAndOtaHealth();
void setupNetworkAndTime();
void setupTimer();
void setupMqtt();
void setupWebSocket();
#if defined(ESP32) && ACHAEMENID_ENABLE_BLE
void setupBle();
#endif
#if defined(ESP32) && ACHAEMENID_ENABLE_ESP_NOW
void setupEspNow();
#endif
void setupRuleEngine();
void setupBusEngine();

#endif // SYSTEM_SETUP_H
