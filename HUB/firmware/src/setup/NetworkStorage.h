#ifndef NETWORK_STORAGE_H
#define NETWORK_STORAGE_H

#include <Arduino.h>
#include <AchaemenidConfigProtocol.h>
#include <AppEvents.h>

bool saveNetworkConfig(const ConfigLoadedEvent& config, bool* outHasSavedWifi = nullptr);
void loadNetworkConfig(String ssid[5], String pass[5], int& count, MqttConfig& mqttConfig);

#endif // NETWORK_STORAGE_H
